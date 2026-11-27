<?php
declare(strict_types=1);

require_once __DIR__ . '/common.php';

if (!is_https_request()) {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    api_fail(426, 'Admin access requires HTTPS. Enable SSL for this domain and open the dashboard over HTTPS.');
}

api_start();

try {
    $method = $_SERVER['REQUEST_METHOD'] ?? '';
    $action = $_GET['action'] ?? '';

    if ($method === 'GET' && $action === 'status') {
        $account = read_json_file(private_file('admin-account.json'));
        api_reply(200, [
            'ok' => true,
            'setupRequired' => $account === null,
            'authenticated' => !empty($_SESSION['is_admin']),
            'csrfToken' => $_SESSION['csrf_token'] ?? null,
        ]);
    }

    if ($method !== 'POST') {
        header('Allow: GET, POST');
        api_fail(405, 'This request method is not allowed.');
    }

    $payload = request_json();

    if ($action === 'setup') {
        private_directory();
        $lock = fopen(private_file('setup.lock'), 'c');
        if ($lock === false || !flock($lock, LOCK_EX)) {
            throw new RuntimeException('Admin setup could not be locked.');
        }

        try {
            if (read_json_file(private_file('admin-account.json')) !== null) {
                api_fail(409, 'Admin setup has already been completed.');
            }

            $tokenPath = private_file('setup-token.txt');
            $setupToken = is_file($tokenPath) ? trim((string) file_get_contents($tokenPath)) : '';
            $username = $payload['username'] ?? '';
            $password = $payload['password'] ?? '';
            $providedToken = $payload['setupToken'] ?? '';

            if ($setupToken === '' || !is_string($providedToken) ||
                !hash_equals($setupToken, $providedToken)) {
                api_fail(403, 'The setup code is missing or incorrect.');
            }
            if (!is_string($username) || !preg_match('/^[A-Za-z0-9._-]{3,48}$/', $username)) {
                api_fail(400, 'Use a username with 3–48 letters, numbers, dots, underscores or hyphens.');
            }
            if (!is_string($password) || strlen($password) < 12 || strlen($password) > 1024) {
                api_fail(400, 'Choose a password with at least 12 characters.');
            }

            $contentPath = private_file('site-content.json');
            if (!is_file($contentPath)) {
                write_json_file($contentPath, seed_content());
            }
            record_seed_baseline();
            write_json_file(private_file('admin-account.json'), [
                'username' => $username,
                'passwordHash' => password_hash($password, PASSWORD_DEFAULT),
            ]);

            if (is_file($tokenPath) && !unlink($tokenPath)) {
                error_log('Admin setup token could not be removed after setup.');
            }
        } finally {
            flock($lock, LOCK_UN);
            fclose($lock);
        }

        api_reply(201, ['ok' => true, 'csrfToken' => create_admin_session()]);
    }

    if ($action === 'login') {
        if (update_login_attempts(false) >= 5) {
            api_fail(429, 'Too many sign-in attempts. Try again in 15 minutes.');
        }

        $account = read_json_file(private_file('admin-account.json'));
        $username = $payload['username'] ?? '';
        $password = $payload['password'] ?? '';
        if ($account === null || !is_string($username) || !is_string($password) ||
            !hash_equals((string) $account['username'], $username) ||
            !password_verify($password, (string) $account['passwordHash'])) {
            update_login_attempts(true);
            api_fail(401, 'The username or password is incorrect.');
        }

        update_login_attempts(false);
        api_reply(200, ['ok' => true, 'csrfToken' => create_admin_session()]);
    }

    require_admin();
    require_csrf();

    if ($action === 'logout') {
        $_SESSION = [];
        session_destroy();
        api_reply(200, ['ok' => true]);
    }

    if ($action === 'save') {
        $content = $payload['data'] ?? null;
        if (!is_array($content) || !valid_site_content($content)) {
            api_fail(422, 'The content has missing or invalid required fields. Review IDs, names, and publication entries.');
        }

        write_json_file(private_file('site-content.json'), $content, true);
        record_seed_baseline();
        api_reply(200, ['ok' => true]);
    }

    api_fail(400, 'Unknown admin action.');
} catch (Throwable $exception) {
    error_log('Admin API error: ' . $exception->getMessage());
    api_fail(500, 'The request could not be completed. Check PHP storage permissions and server logs.');
}

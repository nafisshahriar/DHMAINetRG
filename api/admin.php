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
        $authenticated = !empty($_SESSION['is_admin']);
        api_reply(200, [
            'ok' => true,
            'setupRequired' => $account === null,
            'authenticated' => $authenticated,
            'username' => $authenticated && is_array($account) ? ($account['username'] ?? null) : null,
            'hasBackup' => $authenticated && is_file(private_file('site-content.json.previous.json')),
            'csrfToken' => $_SESSION['csrf_token'] ?? null,
        ]);
    }

    if ($method !== 'POST') {
        header('Allow: GET, POST');
        api_fail(405, 'This request method is not allowed.');
    }

    if ($action === 'setup') {
        $payload = request_json();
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
        $payload = request_json();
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
        api_reply(200, [
            'ok' => true,
            'username' => $account['username'],
            'hasBackup' => is_file(private_file('site-content.json.previous.json')),
            'csrfToken' => create_admin_session(),
        ]);
    }

    require_admin();
    require_csrf();

    if ($action === 'upload') {
        if (!isset($_FILES['image']) || !is_array($_FILES['image'])) {
            api_fail(400, 'Select an image file to upload.');
        }

        $file = $_FILES['image'];
        $errorCode = (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE);
        if ($errorCode === UPLOAD_ERR_INI_SIZE || $errorCode === UPLOAD_ERR_FORM_SIZE) {
            api_fail(413, 'The image exceeds the server upload limit (max 2 MiB).');
        }
        if ($errorCode !== UPLOAD_ERR_OK) {
            api_fail(400, 'The image upload did not complete. Please try again.');
        }

        $size = (int) ($file['size'] ?? 0);
        if ($size <= 0 || $size > 2 * 1024 * 1024) {
            api_fail(413, 'Keep uploaded images at or under 2 MiB for fast page loads.');
        }

        $tmpName = (string) ($file['tmp_name'] ?? '');
        if ($tmpName === '' || !is_uploaded_file($tmpName)) {
            api_fail(400, 'Invalid uploaded image.');
        }

        $imageInfo = @getimagesize($tmpName);
        $webpType = defined('IMAGETYPE_WEBP') ? IMAGETYPE_WEBP : 18;
        $allowedTypes = [
            $webpType => 'webp',
            IMAGETYPE_PNG => 'png',
            IMAGETYPE_JPEG => 'jpg',
            IMAGETYPE_GIF => 'gif',
        ];
        $imageType = is_array($imageInfo) ? ($imageInfo[2] ?? 0) : 0;
        if (!isset($allowedTypes[$imageType])) {
            api_fail(415, 'Only WebP, PNG, JPG, and GIF images are supported.');
        }
        $extension = $allowedTypes[$imageType];

        $originalBase = pathinfo((string) ($file['name'] ?? ''), PATHINFO_FILENAME);
        $safeBase = strtolower(trim((string) preg_replace('/[^A-Za-z0-9_-]+/', '-', $originalBase), '-_'));
        if ($safeBase === '') {
            $safeBase = 'upload-' . date('Ymd-His');
        }
        $safeBase = substr($safeBase, 0, 64);

        $imagesDir = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'images';
        if (!is_dir($imagesDir) && !mkdir($imagesDir, 0755, true) && !is_dir($imagesDir)) {
            throw new RuntimeException('The images directory could not be accessed.');
        }

        $finalName = $safeBase . '.' . $extension;
        $counter = 2;
        while (file_exists($imagesDir . DIRECTORY_SEPARATOR . $finalName)) {
            $finalName = $safeBase . '-' . $counter . '.' . $extension;
            $counter += 1;
        }

        $destination = $imagesDir . DIRECTORY_SEPARATOR . $finalName;
        if (!move_uploaded_file($tmpName, $destination)) {
            throw new RuntimeException('Uploaded image could not be saved to images/.');
        }
        @chmod($destination, 0644);

        api_reply(201, [
            'ok' => true,
            'path' => 'images/' . $finalName,
        ]);
    }

    $payload = request_json();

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
        api_reply(200, [
            'ok' => true,
            'hasBackup' => is_file(private_file('site-content.json.previous.json')),
        ]);
    }

    if ($action === 'restore') {
        $backupPath = private_file('site-content.json.previous.json');
        $previous = read_json_file($backupPath);
        if ($previous === null || !valid_site_content($previous)) {
            api_fail(404, 'No valid previous backup is available to restore.');
        }

        write_json_file(private_file('site-content.json'), $previous, true);
        record_seed_baseline();
        api_reply(200, [
            'ok' => true,
            'data' => $previous,
            'hasBackup' => true,
        ]);
    }

    if ($action === 'password') {
        $accountPath = private_file('admin-account.json');
        $account = read_json_file($accountPath);
        if ($account === null) {
            api_fail(404, 'Admin account is not configured.');
        }

        $currentPassword = $payload['currentPassword'] ?? '';
        $newPassword = $payload['newPassword'] ?? '';
        if (!is_string($currentPassword) || !password_verify($currentPassword, (string) $account['passwordHash'])) {
            api_fail(401, 'Your current password is incorrect.');
        }
        if (!is_string($newPassword) || strlen($newPassword) < 12 || strlen($newPassword) > 1024) {
            api_fail(400, 'Choose a new password with at least 12 characters.');
        }

        $account['passwordHash'] = password_hash($newPassword, PASSWORD_DEFAULT);
        write_json_file($accountPath, $account);
        api_reply(200, [
            'ok' => true,
            'csrfToken' => create_admin_session(),
        ]);
    }

    api_fail(400, 'Unknown admin action.');
} catch (Throwable $exception) {
    error_log('Admin API error: ' . $exception->getMessage());
    api_fail(500, 'The request could not be completed. Check PHP storage permissions and server logs.');
}

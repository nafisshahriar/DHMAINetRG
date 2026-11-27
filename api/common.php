<?php
declare(strict_types=1);

function is_https_request(): bool
{
    if (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') {
        return true;
    }

    if ((int) ($_SERVER['SERVER_PORT'] ?? 0) === 443) {
        return true;
    }

    $forwardedProto = strtolower(trim(explode(',', (string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''))[0]));
    if ($forwardedProto === 'https') {
        return true;
    }

    return strtolower((string) ($_SERVER['HTTP_X_FORWARDED_SSL'] ?? '')) === 'on';
}

function api_start(): void
{
    ini_set('session.use_strict_mode', '1');
    ini_set('session.cookie_httponly', '1');
    ini_set('session.cookie_samesite', 'Strict');

    $https = is_https_request();
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => $https,
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    session_start();

    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, private');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: same-origin');
}

function api_reply(int $status, array $payload): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function api_fail(int $status, string $message): void
{
    api_reply($status, ['ok' => false, 'error' => $message]);
}

function private_directory(): string
{
    $directory = dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'site-private';
    if (!is_dir($directory) && !mkdir($directory, 0700, true) && !is_dir($directory)) {
        throw new RuntimeException('Private storage could not be created.');
    }

    return $directory;
}

function private_file(string $name): string
{
    return private_directory() . DIRECTORY_SEPARATOR . $name;
}

function read_json_file(string $path): ?array
{
    if (!is_file($path)) {
        return null;
    }

    $contents = file_get_contents($path);
    if ($contents === false) {
        throw new RuntimeException('A site data file could not be read.');
    }

    $value = json_decode($contents, true, 512, JSON_THROW_ON_ERROR);
    if (!is_array($value)) {
        throw new RuntimeException('A site data file has an invalid format.');
    }

    return $value;
}

function write_json_file(string $path, array $value, bool $keepBackup = false): void
{
    $contents = json_encode(
        $value,
        JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR
    ) . PHP_EOL;
    $temporary = $path . '.' . bin2hex(random_bytes(8)) . '.tmp';

    if ($keepBackup && is_file($path) && !copy($path, $path . '.previous.json')) {
        throw new RuntimeException('The previous site data could not be backed up; no changes were saved.');
    }

    $written = file_put_contents($temporary, $contents, LOCK_EX);
    if ($written !== strlen($contents)) {
        if (is_file($temporary) && !unlink($temporary)) {
            error_log('Unable to remove incomplete temporary site data file.');
        }
        throw new RuntimeException('Site data could not be written to private storage.');
    }
    chmod($temporary, 0600);

    if (!rename($temporary, $path)) {
        if (is_file($temporary) && !unlink($temporary)) {
            error_log('Unable to remove temporary site data file after a failed save.');
        }
        throw new RuntimeException('Site data could not be saved.');
    }
}

function request_json(): array
{
    $length = isset($_SERVER['CONTENT_LENGTH']) ? (int) $_SERVER['CONTENT_LENGTH'] : 0;
    if ($length > 2 * 1024 * 1024) {
        api_fail(413, 'The request is too large.');
    }

    $raw = file_get_contents('php://input');
    if ($raw === false) {
        api_fail(400, 'The request body could not be read.');
    }

    try {
        $payload = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException $exception) {
        api_fail(400, 'The request body is not valid JSON.');
    }

    if (!is_array($payload)) {
        api_fail(400, 'The request body must be a JSON object.');
    }

    return $payload;
}

function require_admin(): void
{
    if (empty($_SESSION['is_admin'])) {
        api_fail(401, 'Please sign in to continue.');
    }
}

function require_csrf(): void
{
    $provided = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    $expected = $_SESSION['csrf_token'] ?? '';
    if (!is_string($provided) || !is_string($expected) || $expected === '' ||
        !hash_equals($expected, $provided)) {
        api_fail(403, 'Your session expired. Refresh the page and try again.');
    }
}

function create_admin_session(): string
{
    session_regenerate_id(true);
    $_SESSION['is_admin'] = true;
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));

    return $_SESSION['csrf_token'];
}

function seed_content_path(): string
{
    return dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . 'site-content.json';
}

function write_private_text_file(string $path, string $contents): void
{
    $temporary = $path . '.' . bin2hex(random_bytes(8)) . '.tmp';
    $written = file_put_contents($temporary, $contents, LOCK_EX);
    if ($written !== strlen($contents)) {
        if (is_file($temporary) && !unlink($temporary)) {
            error_log('Unable to remove incomplete temporary private file.');
        }
        throw new RuntimeException('Private metadata could not be written.');
    }
    chmod($temporary, 0600);

    if (!rename($temporary, $path)) {
        if (is_file($temporary) && !unlink($temporary)) {
            error_log('Unable to remove temporary private file after a failed save.');
        }
        throw new RuntimeException('Private metadata could not be saved.');
    }
}

function seed_content(?string $seedPath = null): array
{
    $resolvedSeedPath = $seedPath ?? seed_content_path();
    $seed = read_json_file($resolvedSeedPath);
    if ($seed === null || !valid_site_content($seed)) {
        throw new RuntimeException('The initial site content is missing or invalid.');
    }

    return $seed;
}

function record_seed_baseline(?string $privateDir = null, ?string $seedPath = null): void
{
    $resolvedSeedPath = $seedPath ?? seed_content_path();
    $seedHash = is_file($resolvedSeedPath) ? hash_file('sha256', $resolvedSeedPath) : false;
    if ($seedHash === false) {
        throw new RuntimeException('The initial site content hash could not be computed.');
    }

    $dir = $privateDir ?? private_directory();
    if (!is_dir($dir) && !mkdir($dir, 0700, true) && !is_dir($dir)) {
        throw new RuntimeException('Private storage could not be created.');
    }

    write_private_text_file($dir . DIRECTORY_SEPARATOR . 'seed-content.sha256', $seedHash . PHP_EOL);
}

function load_site_content(?string $privateDir = null, ?string $seedPath = null): array
{
    $resolvedSeedPath = $seedPath ?? seed_content_path();
    $seed = seed_content($resolvedSeedPath);
    $seedHash = hash_file('sha256', $resolvedSeedPath);
    if ($seedHash === false) {
        throw new RuntimeException('The initial site content hash could not be computed.');
    }

    if ($privateDir === null) {
        try {
            $dir = private_directory();
        } catch (Throwable $exception) {
            error_log('Private storage unavailable; falling back to seed content: ' . $exception->getMessage());
            return $seed;
        }
    } else {
        $dir = $privateDir;
        if (!is_dir($dir) && !mkdir($dir, 0700, true) && !is_dir($dir)) {
            throw new RuntimeException('Private storage could not be created.');
        }
    }

    $contentPath = $dir . DIRECTORY_SEPARATOR . 'site-content.json';
    $hashPath = $dir . DIRECTORY_SEPARATOR . 'seed-content.sha256';
    $lock = fopen($dir . DIRECTORY_SEPARATOR . 'site-content.lock', 'c');
    if ($lock === false || !flock($lock, LOCK_EX)) {
        throw new RuntimeException('Site content storage could not be locked.');
    }

    try {
        $privateContent = read_json_file($contentPath);
        if ($privateContent === null) {
            write_json_file($contentPath, $seed);
            write_private_text_file($hashPath, $seedHash . PHP_EOL);
            return $seed;
        }

        $recordedHash = is_file($hashPath) ? trim((string) file_get_contents($hashPath)) : '';
        if ($recordedHash === '') {
            write_private_text_file($hashPath, $seedHash . PHP_EOL);
            return $privateContent;
        }

        if (!hash_equals($recordedHash, $seedHash)) {
            write_json_file($contentPath, $seed, true);
            write_private_text_file($hashPath, $seedHash . PHP_EOL);
            return $seed;
        }

        return $privateContent;
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

function valid_site_content(array $data): bool
{
    if (!isset(
        $data['team']['principalInvestigator'],
        $data['team']['externalAdvisors'],
        $data['team']['coDirectors'],
        $data['team']['researchers'],
        $data['projects'],
        $data['upcomingProjects'],
        $data['publications']['years'],
        $data['submittedPublications']['years'],
        $data['certificates'],
        $data['about'],
        $data['contact']
    )) {
        return false;
    }

    $members = [$data['team']['principalInvestigator']];
    foreach (['externalAdvisors', 'coDirectors', 'researchers'] as $group) {
        if (!is_array($data['team'][$group])) {
            return false;
        }
        $members = array_merge($members, $data['team'][$group]);
    }

    $memberIds = [];
    foreach ($members as $member) {
        if (!is_array($member) || empty($member['id']) || empty($member['name']) ||
            !is_string($member['id']) || !is_string($member['name']) ||
            !preg_match('/^[A-Za-z0-9_-]+$/', $member['id']) ||
            isset($memberIds[$member['id']])) {
            return false;
        }
        $memberIds[$member['id']] = true;
    }

    $pageIds = $memberIds;
    foreach (['projects', 'upcomingProjects'] as $collection) {
        if (!is_array($data[$collection])) {
            return false;
        }
        foreach ($data[$collection] as $record) {
            if (!is_array($record) || empty($record['id']) || empty($record['name']) ||
                !is_string($record['id']) || !is_string($record['name']) ||
                !preg_match('/^[A-Za-z0-9_-]+$/', $record['id']) ||
                isset($pageIds[$record['id']])) {
                return false;
            }
            $pageIds[$record['id']] = true;

            if ($collection === 'projects') {
                if (!isset($record['team']) || !is_array($record['team'])) {
                    return false;
                }
                foreach (['principalInvestigator', 'externalAdvisors', 'teamLeads', 'teamMembers'] as $role) {
                    if (!isset($record['team'][$role]) || !is_array($record['team'][$role])) {
                        return false;
                    }
                    foreach ($record['team'][$role] as $memberId) {
                        if (!is_string($memberId) || !isset($memberIds[$memberId])) {
                            return false;
                        }
                    }
                }
            }
        }
    }

    foreach (['publications', 'submittedPublications'] as $collection) {
        if (!is_array($data[$collection]['years'])) {
            return false;
        }
        $yearIds = [];
        foreach ($data[$collection]['years'] as $year) {
            if (!is_array($year) || empty($year['year']) || !isset($year['items']) ||
                !is_array($year['items']) || isset($yearIds[(string) $year['year']])) {
                return false;
            }
            $yearIds[(string) $year['year']] = true;
            foreach ($year['items'] as $paper) {
                if (!is_array($paper) || empty($paper['type']) || !isset($paper['text']) ||
                    !is_string($paper['text']) ||
                    !in_array($paper['type'], ['journal', 'conference'], true) ||
                    !isset($paper['memberIds']) || !is_array($paper['memberIds'])) {
                    return false;
                }
                foreach ($paper['memberIds'] as $memberId) {
                    if (!is_string($memberId) || !isset($memberIds[$memberId])) {
                        return false;
                    }
                }
                if (isset($paper['highlightForMember']) && !is_array($paper['highlightForMember'])) {
                    return false;
                }
            }
        }
    }

    if (!is_array($data['certificates'])) {
        return false;
    }
    foreach ($data['certificates'] as $certificate) {
        if (!is_array($certificate) || empty($certificate['title']) ||
            !isset($certificate['category'], $certificate['event'], $certificate['recipient'], $certificate['date']) ||
            !is_string($certificate['title']) || !is_string($certificate['event']) ||
            !is_string($certificate['recipient']) || !is_string($certificate['date']) ||
            !in_array($certificate['category'], ['appreciation', 'best_paper', 'presentation', 'participation', 'other'], true)) {
            return false;
        }
    }

    return is_array($data['about']) && is_array($data['contact']);
}

function update_login_attempts(bool $failed): int
{
    $path = private_file('login-attempts.json');
    $handle = fopen($path . '.lock', 'c');
    if ($handle === false || !flock($handle, LOCK_EX)) {
        throw new RuntimeException('Login protection could not be accessed.');
    }

    try {
        $attempts = read_json_file($path) ?? [];
        $key = hash('sha256', (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown'));
        $now = time();
        $recent = array_values(array_filter(
            $attempts[$key] ?? [],
            static function ($time) use ($now) {
                return is_int($time) && $time > $now - 900;
            }
        ));

        if ($failed) {
            $recent[] = $now;
            $attempts[$key] = $recent;
        } elseif (isset($attempts[$key])) {
            unset($attempts[$key]);
        }

        if (count($attempts) > 500) {
            $attempts = array_slice($attempts, -500, null, true);
        }
        write_json_file($path, $attempts);

        return count($recent);
    } finally {
        flock($handle, LOCK_UN);
        fclose($handle);
    }
}

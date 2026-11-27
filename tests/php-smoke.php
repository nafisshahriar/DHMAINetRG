<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/common.php';

if (($argv[1] ?? '') === 'unauthenticated') {
    $_SESSION = [];
    require_admin();
}

if (($argv[1] ?? '') === 'invalid-csrf') {
    $_SESSION = ['is_admin' => true, 'csrf_token' => 'expected-token'];
    $_SERVER['HTTP_X_CSRF_TOKEN'] = 'incorrect-token';
    require_csrf();
}

if (($argv[1] ?? '') === 'valid-csrf') {
    $_SESSION = ['is_admin' => true, 'csrf_token' => 'expected-token'];
    $_SERVER['HTTP_X_CSRF_TOKEN'] = 'expected-token';
    require_admin();
    require_csrf();
    echo "Valid admin session checks passed." . PHP_EOL;
    exit(0);
}

function check(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

$content = seed_content();
check(valid_site_content($content), 'Seed content should satisfy the content validator.');

$duplicateMember = $content;
$duplicateMember['team']['researchers'][0]['id'] = $content['team']['principalInvestigator']['id'];
check(!valid_site_content($duplicateMember), 'Duplicate member IDs should be rejected.');

$missingProjectMember = $content;
$missingProjectMember['projects'][0]['team']['teamMembers'][] = 'MISSING';
check(!valid_site_content($missingProjectMember), 'Unknown project team members should be rejected.');

$duplicatePage = $content;
$duplicatePage['upcomingProjects'][0]['id'] = $content['projects'][0]['id'];
check(!valid_site_content($duplicatePage), 'Duplicate project page IDs should be rejected.');

$missingPaperMember = $content;
$missingPaperMember['publications']['years'][0]['items'][0]['memberIds'][] = 'MISSING';
check(!valid_site_content($missingPaperMember), 'Unknown paper authors should be rejected.');

$invalidCertificate = $content;
$invalidCertificate['certificates'][0]['category'] = 'unknown';
check(!valid_site_content($invalidCertificate), 'Unknown certificate categories should be rejected.');

$duplicateYear = $content;
$duplicateYear['publications']['years'][1]['year'] = $duplicateYear['publications']['years'][0]['year'];
check(!valid_site_content($duplicateYear), 'Duplicate publication years should be rejected.');

$directory = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'dhmai-site-tests-' . bin2hex(random_bytes(8));
check(mkdir($directory, 0700), 'Temporary test directory could not be created.');
$path = $directory . DIRECTORY_SEPARATOR . 'site-content.json';
$backup = $path . '.previous.json';

try {
    write_json_file($path, $content);
    check(read_json_file($path) === $content, 'Written content should round-trip through JSON.');

    $updated = $content;
    $updated['about']['title'] = 'Test-only title';
    write_json_file($path, $updated, true);
    check(read_json_file($path) === $updated, 'Updated content should be saved.');
    check(read_json_file($backup) === $content, 'The previous content should be preserved as a backup.');

    $syncSeedPath = $directory . DIRECTORY_SEPARATOR . 'seed-content.json';
    $syncPrivateDir = $directory . DIRECTORY_SEPARATOR . 'site-private';
    $syncLivePath = $syncPrivateDir . DIRECTORY_SEPARATOR . 'site-content.json';
    $syncBackupPath = $syncLivePath . '.previous.json';
    $syncHashPath = $syncPrivateDir . DIRECTORY_SEPARATOR . 'seed-content.sha256';
    $syncLockPath = $syncPrivateDir . DIRECTORY_SEPARATOR . 'site-content.lock';

    write_json_file($syncSeedPath, $content);
    check(load_site_content($syncPrivateDir, $syncSeedPath) === $content, 'Initial load should seed private storage.');

    $adminEdited = $content;
    $adminEdited['about']['title'] = 'Admin edited title';
    write_json_file($syncLivePath, $adminEdited, true);
    check(load_site_content($syncPrivateDir, $syncSeedPath) === $adminEdited, 'Unchanged Git seed should preserve admin edits.');

    $gitUpdated = $content;
    $gitUpdated['about']['title'] = 'Git updated title';
    write_json_file($syncSeedPath, $gitUpdated);
    check(load_site_content($syncPrivateDir, $syncSeedPath) === $gitUpdated, 'Changed Git seed should sync into private storage.');
    check(read_json_file($syncBackupPath) === $adminEdited, 'Git sync should back up prior admin edits.');
} finally {
    foreach ([
        $path,
        $backup,
        $directory . DIRECTORY_SEPARATOR . 'seed-content.json',
        $directory . DIRECTORY_SEPARATOR . 'site-private' . DIRECTORY_SEPARATOR . 'site-content.json',
        $directory . DIRECTORY_SEPARATOR . 'site-private' . DIRECTORY_SEPARATOR . 'site-content.json.previous.json',
        $directory . DIRECTORY_SEPARATOR . 'site-private' . DIRECTORY_SEPARATOR . 'seed-content.sha256',
        $directory . DIRECTORY_SEPARATOR . 'site-private' . DIRECTORY_SEPARATOR . 'site-content.lock',
    ] as $file) {
        if (is_file($file) && !unlink($file)) {
            throw new RuntimeException('Temporary test data could not be removed.');
        }
    }
    $syncPrivateDir = $directory . DIRECTORY_SEPARATOR . 'site-private';
    if (is_dir($syncPrivateDir) && !rmdir($syncPrivateDir)) {
        throw new RuntimeException('Temporary private test directory could not be removed.');
    }
    if (!rmdir($directory)) {
        throw new RuntimeException('Temporary test directory could not be removed.');
    }
}

echo "PHP content validation and storage smoke tests passed." . PHP_EOL;

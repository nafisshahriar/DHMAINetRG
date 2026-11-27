<?php
declare(strict_types=1);

require_once __DIR__ . '/common.php';
api_start();

try {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
        header('Allow: GET');
        api_fail(405, 'Only GET requests are allowed.');
    }

    $content = load_site_content();
    if (!valid_site_content($content)) {
        throw new RuntimeException('The saved site content is invalid.');
    }

    api_reply(200, ['ok' => true, 'data' => $content]);
} catch (Throwable $exception) {
    error_log('Site content API error: ' . $exception->getMessage());
    api_fail(500, 'Site content is temporarily unavailable. Please contact the site administrator.');
}

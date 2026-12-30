<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
@ini_set('display_errors', '0');

require_once __DIR__ . '/bibi-common.php';

function manageFail(int $status, string $error): void {
    http_response_code($status);
    echo json_encode(['ok' => false, 'error' => $error], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    manageFail(405, 'Method not allowed');
}

// 1. Server-side token authentication (disabled when no token is configured; shares rate limit with sanitize-epub.php)
$expectedToken = getConfiguredUploadToken();
if ($expectedToken === '') {
    manageFail(403, 'Server management is disabled (configure BIBI_UPLOAD_TOKEN or .bibi-secret.php)');
}

if (count(recentAuthFailures()) >= BIBI_MAX_AUTH_FAILURES) {
    header('Retry-After: ' . BIBI_AUTH_FAILURE_WINDOW);
    manageFail(429, 'Too many failed attempts, try again later');
}

$clientIp = (string) ($_SERVER['REMOTE_ADDR'] ?? '?');
$providedToken = $_SERVER['HTTP_X_BIBI_TOKEN'] ?? '';
if (!is_string($providedToken) || !hash_equals($expectedToken, trim($providedToken))) {
    recordAuthFailure();
    bibiAppendAuditLog('REFUSÉ   gestion bibliothèque : jeton invalide (adresse ' . $clientIp . ')');
    manageFail(401, 'Unauthorized');
}

// 2. CSRF verification against PHP session
bibiStartSession();
$expectedCsrf = $_SESSION['bibi_csrf_token'] ?? '';
$providedCsrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
if (!is_string($expectedCsrf) || $expectedCsrf === '' || !is_string($providedCsrf) || !hash_equals($expectedCsrf, $providedCsrf)) {
    // Not counted as a failed attempt: only a holder of the right token gets this far (expired session).
    bibiAppendAuditLog('REFUSÉ   gestion bibliothèque : jeton CSRF invalide (adresse ' . $clientIp . ')');
    manageFail(403, 'Invalid CSRF token');
}
session_write_close();
clearAuthFailures();

// 3. Parse JSON request body (bounded to 16 KiB)
$rawBody = @file_get_contents('php://input', false, null, 0, 16385);
if (!is_string($rawBody) || $rawBody === '' || strlen($rawBody) > 16384) {
    manageFail(400, 'Invalid request payload');
}
$payload = @json_decode($rawBody, true);
if (!is_array($payload)) {
    manageFail(400, 'Invalid JSON body');
}

$action = (string) ($payload['action'] ?? '');
$book = (string) ($payload['book'] ?? '');

// Strict single-segment EPUB filename validation (never traversal, dotfiles, directories, or __samples)
if ($book === '' || $book[0] === '.' || $book === '__samples'
    || basename($book) !== $book
    || strpos($book, '/') !== false || strpos($book, '\\') !== false
    || preg_match('/[\x00-\x1F\x7F]/', $book)
    || !preg_match('/\.epub$/i', $book)) {
    manageFail(400, 'Invalid book name');
}

$bookshelfDir = realpath(__DIR__ . '/../bibi-bookshelf');
if ($bookshelfDir === false || !is_dir($bookshelfDir)) {
    manageFail(500, 'Bookshelf directory unavailable');
}
$target = realpath($bookshelfDir . DIRECTORY_SEPARATOR . $book);
if ($target === false || strpos($target, $bookshelfDir . DIRECTORY_SEPARATOR) !== 0 || !is_file($target)) {
    manageFail(404, 'Book not found');
}

/** Updates bibi/covers/overrides.json atomically under an exclusive lock. */
function updateOverridesLocked(callable $mutator): bool {
    $coversDir = bibiEnsureCoversDir();
    $lockPath = $coversDir . '/.overrides.lock';
    $fh = @fopen($lockPath, 'c+');
    if (!$fh) return false;
    $ok = false;
    if (@flock($fh, LOCK_EX)) {
        $overrides = bibiLoadOverrides();
        $overrides = $mutator($overrides);
        $encoded = json_encode($overrides, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
        if (is_string($encoded)) {
            $ok = atomicWriteFile(BIBI_OVERRIDES_FILE, $encoded . "\n");
        }
        @flock($fh, LOCK_UN);
    }
    fclose($fh);
    return $ok;
}

if ($action === 'update_meta') {
    $cleanField = static function ($val, int $maxLen): string {
        $s = trim((string) preg_replace('/[\x00-\x1F\x7F]+/', ' ', (string) $val));
        if (function_exists('mb_substr')) return mb_substr($s, 0, $maxLen, 'UTF-8');
        return substr($s, 0, $maxLen);
    };
    $title = $cleanField($payload['title'] ?? '', 300);
    $author = $cleanField($payload['author'] ?? '', 200);

    $saved = updateOverridesLocked(static function (array $overrides) use ($book, $title, $author): array {
        if ($title === '' && $author === '') {
            unset($overrides[$book]);
        } else {
            $overrides[$book] = ['title' => $title, 'author' => $author];
        }
        return $overrides;
    });
    if (!$saved) {
        manageFail(500, 'Unable to save book metadata');
    }
    bibiAppendAuditLog('MODIFIÉ  ' . $book . ' (titre/auteur mis à jour)');
    echo json_encode(['ok' => true, 'book' => $book, 'title' => $title, 'author' => $author], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if ($action === 'kobo_add' || $action === 'kobo_remove') {
    if (getConfiguredKoboToken() === '') {
        manageFail(403, 'Kobo sync is disabled (configure BIBI_KOBO_TOKEN or kobo_token in .bibi-secret.php)');
    }
    $uuid = bibiBookUuid($book);
    $now = time();
    $saved = bibiUpdateKoboShelfLocked(static function (array $shelf) use ($action, $book, $uuid, $now): array {
        if ($action === 'kobo_add') {
            $shelf['books'][$book] = ['uuid' => $uuid, 'added_at' => $now];
            unset($shelf['deleted'][$book]);
        } else {
            if (isset($shelf['books'][$book])) {
                $existingUuid = (string) ($shelf['books'][$book]['uuid'] ?? $uuid);
                unset($shelf['books'][$book]);
                $shelf['deleted'][$book] = ['uuid' => $existingUuid, 'deleted_at' => $now];
            }
        }
        return $shelf;
    });
    if (!$saved) {
        manageFail(500, 'Unable to update Kobo shelf');
    }
    if ($action === 'kobo_remove') {
        bibiPurgeKoboCacheForUuid($uuid);
        bibiAppendAuditLog('KOBO -   ' . $book);
        echo json_encode(['ok' => true, 'book' => $book, 'kobo' => false, 'uuid' => $uuid], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    } else {
        bibiAppendAuditLog('KOBO +   ' . $book);
        echo json_encode(['ok' => true, 'book' => $book, 'kobo' => true, 'uuid' => $uuid], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
    exit;
}

if ($action === 'delete') {
    if (!@unlink($target)) {
        manageFail(500, 'Unable to delete book file');
    }
    updateOverridesLocked(static function (array $overrides) use ($book): array {
        unset($overrides[$book]);
        return $overrides;
    });
    $uuid = bibiBookUuid($book);
    bibiUpdateKoboShelfLocked(static function (array $shelf) use ($book, $uuid): array {
        if (isset($shelf['books'][$book])) {
            $existingUuid = (string) ($shelf['books'][$book]['uuid'] ?? $uuid);
            unset($shelf['books'][$book]);
            $shelf['deleted'][$book] = ['uuid' => $existingUuid, 'deleted_at' => time()];
        }
        return $shelf;
    });
    bibiPurgeKoboCacheForUuid($uuid);
    bibiAppendAuditLog('SUPPRIMÉ ' . $book);
    echo json_encode(['ok' => true, 'book' => $book, 'deleted' => true], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

manageFail(400, 'Unknown action');

<?php
declare(strict_types=1);

@ini_set('display_errors', '0');

require_once __DIR__ . '/bibi-common.php';

header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');

function koboJson(int $status, $payload, array $extraHeaders = []): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    foreach ($extraHeaders as $name => $value) {
        header($name . ': ' . $value);
    }
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function koboRequestIsHttps(): bool {
    if (bibiIsHttps()) return true;
    $xfp = strtolower(trim((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')));
    if ($xfp === 'https' || strpos($xfp, 'https,') === 0) return true;
    if (strtolower(trim((string) ($_SERVER['HTTP_X_FORWARDED_SSL'] ?? ''))) === 'on') return true;
    return false;
}

function koboIsoTime(int $ts): string {
    return gmdate('Y-m-d\TH:i:s\Z', max(0, $ts));
}

function koboParseSyncToken(): int {
    $raw = (string) ($_SERVER['HTTP_X_KOBO_SYNCTOKEN'] ?? '');
    if ($raw === '' || strlen($raw) > 8192) return 0;
    $decoded = base64_decode($raw, true);
    if (!is_string($decoded) || $decoded === '') return 0;
    $data = @json_decode($decoded, true);
    if (!is_array($data)) return 0;
    $ts = 0;
    foreach (['books_last_created', 'books_last_modified', 'deleted_last_modified', 'ts'] as $k) {
        if (isset($data[$k]) && is_numeric($data[$k])) {
            $ts = max($ts, (int) $data[$k]);
        }
    }
    return $ts;
}

function koboBuildSyncToken(int $ts): string {
    $payload = [
        'books_last_created' => $ts,
        'books_last_modified' => $ts,
        'deleted_last_modified' => $ts,
    ];
    return base64_encode((string) json_encode($payload, JSON_UNESCAPED_SLASHES));
}

function koboResolveBookFile(string $bookName): ?string {
    if ($bookName === '' || $bookName[0] === '.' || $bookName === '__samples'
        || basename($bookName) !== $bookName
        || strpos($bookName, '/') !== false || strpos($bookName, '\\') !== false
        || !preg_match('/\.epub$/i', $bookName)) {
        return null;
    }
    $bookshelfDir = realpath(__DIR__ . '/../bibi-bookshelf');
    if ($bookshelfDir === false || !is_dir($bookshelfDir)) return null;
    $target = realpath($bookshelfDir . DIRECTORY_SEPARATOR . $bookName);
    if ($target === false || strpos($target, $bookshelfDir . DIRECTORY_SEPARATOR) !== 0 || !is_file($target)) {
        return null;
    }
    return $target;
}

function koboFindBookByUuid(array $shelf, string $uuid): ?array {
    $uuidLower = strtolower($uuid);
    foreach ($shelf['books'] as $bookName => $entry) {
        if (!is_string($bookName) || !is_array($entry)) continue;
        $entryUuid = strtolower((string) ($entry['uuid'] ?? bibiBookUuid($bookName)));
        if ($entryUuid === $uuidLower) {
            $path = koboResolveBookFile($bookName);
            if ($path === null) return null;
            return [
                'name' => $bookName,
                'path' => $path,
                'uuid' => $entryUuid,
                'added_at' => (int) ($entry['added_at'] ?? filemtime($path) ?: time()),
            ];
        }
    }
    return null;
}

function koboBuildBookMetadata(array $book, string $baseUrl, array $overrides, bool $hasKepubify): array {
    $name = $book['name'];
    $path = $book['path'];
    $uuid = $book['uuid'];
    $size = (int) @filesize($path);
    $mtime = (int) @filemtime($path);
    $meta = bibiExtractEpubForKobo($path, false);

    $ov = (isset($overrides[$name]) && is_array($overrides[$name])) ? $overrides[$name] : null;
    $title = ($ov && isset($ov['title']) && is_string($ov['title']) && trim($ov['title']) !== '')
        ? trim($ov['title'])
        : (string) $meta['title'];
    $author = ($ov && isset($ov['author']) && is_string($ov['author']))
        ? trim($ov['author'])
        : (string) $meta['author'];

    $format = $hasKepubify ? 'KEPUB' : 'EPUB3';
    $formatSlug = $hasKepubify ? 'kepub' : 'epub';

    $pubDate = koboIsoTime($mtime ?: time());
    if ($meta['date'] !== '') {
        $parsed = @strtotime($meta['date']);
        if ($parsed !== false && $parsed > 0) {
            $pubDate = koboIsoTime($parsed);
        }
    }

    $contributors = $author !== '' ? [$author] : [];
    $contributorRoles = $author !== '' ? [['Name' => $author]] : [];

    return [
        'Categories' => ['00000000-0000-0000-0000-000000000001'],
        'ContributorRoles' => $contributorRoles,
        'Contributors' => $contributors,
        'CoverImageId' => $uuid,
        'CrossRevisionId' => $uuid,
        'CurrentDisplayPrice' => ['CurrencyCode' => 'EUR', 'TotalAmount' => 0],
        'CurrentLoveDisplayPrice' => ['TotalAmount' => 0],
        'Description' => (string) $meta['description'],
        'DownloadUrls' => [[
            'DrmType' => 'None',
            'Format' => $format,
            'Platform' => 'Generic',
            'Size' => $size,
            'Url' => $baseUrl . '/download/' . $uuid . '/' . $formatSlug,
        ]],
        'EntitlementId' => $uuid,
        'ExternalIds' => [],
        'Genre' => '00000000-0000-0000-0000-000000000001',
        'IsEligibleForKoboLove' => false,
        'IsInternetArchive' => false,
        'IsPreOrder' => false,
        'IsSocialEnabled' => true,
        'Language' => (string) ($meta['language'] !== '' ? $meta['language'] : 'fr'),
        'PhoneticPronunciations' => (object) [],
        'PublicationDate' => $pubDate,
        'Publisher' => [
            'Imprint' => '',
            'Name' => (string) $meta['publisher'],
        ],
        'RevisionId' => $uuid,
        'Title' => $title,
        'WorkId' => $uuid,
    ];
}

function koboBuildEntitlement(string $uuid, int $createdTs, int $modifiedTs, bool $isRemoved): array {
    return [
        'Accessibility' => 'Full',
        'ActivePeriod' => ['From' => koboIsoTime($createdTs)],
        'Created' => koboIsoTime($createdTs),
        'CrossRevisionId' => $uuid,
        'Id' => $uuid,
        'IsHiddenFromArchive' => false,
        'IsLocked' => false,
        'IsRemoved' => $isRemoved,
        'LastModified' => koboIsoTime($modifiedTs),
        'OriginCategory' => 'Imported',
        'RevisionId' => $uuid,
        'Status' => 'Active',
    ];
}

function koboGetOrBuildKepub(array $book, string $kepubifyBin): ?string {
    $cacheDir = bibiEnsureKoboCacheDir();
    if (!is_dir($cacheDir) || !is_writable($cacheDir)) return null;
    $mtime = (int) @filemtime($book['path']);
    $dest = $cacheDir . DIRECTORY_SEPARATOR . $book['uuid'] . '-' . $mtime . '.kepub.epub';
    if (is_file($dest) && filesize($dest) > 0) {
        return $dest;
    }
    $lockPath = privateDir() . DIRECTORY_SEPARATOR . '.kepub-' . $book['uuid'] . '.lock';
    $lockFh = @fopen($lockPath, 'c+');
    if ($lockFh) @flock($lockFh, LOCK_EX);
    try {
        if (is_file($dest) && filesize($dest) > 0) {
            return $dest;
        }
        // Purge older mtime KEPUB versions for this UUID before generating a new one
        $entries = @scandir($cacheDir);
        if (is_array($entries)) {
            $prefix = $book['uuid'] . '-';
            foreach ($entries as $f) {
                if (strpos($f, $prefix) === 0 && substr($f, -11) === '.kepub.epub') {
                    @unlink($cacheDir . DIRECTORY_SEPARATOR . $f);
                }
            }
        }
        $tmp = $cacheDir . DIRECTORY_SEPARATOR . '.tmp_' . $book['uuid'] . '_' . bin2hex(random_bytes(4)) . '.kepub.epub';
        $cmd = escapeshellarg($kepubifyBin) . ' -o ' . escapeshellarg($tmp) . ' ' . escapeshellarg($book['path']) . ' 2>&1';
        $out = [];
        $rc = 1;
        @exec($cmd, $out, $rc);
        if ($rc !== 0 || !is_file($tmp) || filesize($tmp) === 0) {
            if (is_file($tmp)) @unlink($tmp);
            return null;
        }
        @chmod($tmp, 0644);
        if (!@rename($tmp, $dest)) {
            @unlink($tmp);
            return null;
        }
        return $dest;
    } finally {
        if ($lockFh) {
            @flock($lockFh, LOCK_UN);
            fclose($lockFh);
        }
    }
}

function koboProxyStoreApi(string $subpath, string $query): void {
    $cleanPath = ltrim($subpath, '/');
    if (!function_exists('curl_init')
        || strpos($cleanPath, '..') !== false
        || !preg_match('#^v1/[A-Za-z0-9._/\-]+$#', $cleanPath)) {
        koboJson(200, (object) []);
    }
    $url = 'https://storeapi.kobo.com/' . $cleanPath;
    if ($query !== '') $url .= '?' . $query;
    $method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    $ch = curl_init($url);
    if ($ch === false) koboJson(200, (object) []);

    $fwdHeaders = [];
    foreach (['HTTP_AUTHORIZATION' => 'Authorization', 'HTTP_X_KOBO_SYNCTOKEN' => 'x-kobo-synctoken', 'HTTP_USER_AGENT' => 'User-Agent', 'CONTENT_TYPE' => 'Content-Type'] as $srv => $hdr) {
        if (!empty($_SERVER[$srv]) && is_string($_SERVER[$srv])) {
            $val = trim((string) preg_replace('/[\r\n\x00]+/', '', $_SERVER[$srv]));
            if ($val !== '') $fwdHeaders[] = $hdr . ': ' . $val;
        }
    }
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $fwdHeaders,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 15,
    ]);
    if (in_array($method, ['POST', 'PUT', 'PATCH'], true)) {
        $body = @file_get_contents('php://input', false, null, 0, 1048576);
        if (is_string($body)) curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
    }
    $resp = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $ctype = strtolower(trim(explode(';', (string) curl_getinfo($ch, CURLINFO_CONTENT_TYPE))[0]));
    curl_close($ch);
    if (!is_string($resp) || $status <= 0) {
        koboJson(200, (object) []);
    }
    $safeType = in_array($ctype, ['application/json', 'text/plain'], true) ? ($ctype . '; charset=utf-8') : 'application/octet-stream';
    http_response_code($status);
    header('Content-Type: ' . $safeType);
    echo $resp;
    exit;
}

// --- 1. Authenticate via URL token (/kobo/<token>/... or /bibi/kobo/<token>/...) ---
$expectedToken = getConfiguredKoboToken();
if ($expectedToken === '') {
    koboJson(403, ['error' => 'Kobo sync is disabled (configure BIBI_KOBO_TOKEN or kobo_token in .bibi-secret.php)']);
}

$rawUriPath = (string) (parse_url((string) ($_SERVER['REQUEST_URI'] ?? ''), PHP_URL_PATH) ?: '');
$koboPath = '';
$mountPrefix = '/kobo';

if (isset($_GET['kobo_path']) && is_string($_GET['kobo_path']) && $_GET['kobo_path'] !== '') {
    $koboPath = ltrim($_GET['kobo_path'], '/');
    if (preg_match('#^(.*?/kobo)/#', $rawUriPath, $pm)) {
        $mountPrefix = $pm[1];
    }
} elseif (preg_match('#^(.*?/kobo)/(.+)$#', $rawUriPath, $pm)) {
    $mountPrefix = $pm[1];
    $koboPath = $pm[2];
} elseif (!empty($_SERVER['PATH_INFO']) && is_string($_SERVER['PATH_INFO'])) {
    $koboPath = ltrim($_SERVER['PATH_INFO'], '/');
    $mountPrefix = rtrim((string) ($_SERVER['SCRIPT_NAME'] ?? '/bibi/kobo.php'), '/');
}

$slashPos = strpos($koboPath, '/');
$providedToken = $slashPos === false ? $koboPath : substr($koboPath, 0, $slashPos);
$subpath = $slashPos === false ? '' : ltrim(substr($koboPath, $slashPos + 1), '/');

if (count(recentAuthFailures()) >= BIBI_MAX_AUTH_FAILURES) {
    header('Retry-After: ' . BIBI_AUTH_FAILURE_WINDOW);
    koboJson(429, ['error' => 'Too many failed attempts']);
}

$clientIp = (string) ($_SERVER['REMOTE_ADDR'] ?? '?');
if ($providedToken === '' || !hash_equals($expectedToken, $providedToken)) {
    recordAuthFailure();
    bibiAppendAuditLog('REFUSÉ   synchro Kobo : jeton invalide (adresse ' . $clientIp . ')');
    koboJson(401, ['error' => 'Unauthorized']);
}
clearAuthFailures();

$scheme = koboRequestIsHttps() ? 'https' : 'http';
$host = (string) ($_SERVER['HTTP_HOST'] ?? 'localhost');
// Strip any CR/LF or invalid host characters
$host = (string) preg_replace('/[^a-zA-Z0-9.\-:\[\]]/', '', $host);
$origin = $scheme . '://' . $host;
$baseUrl = $origin . $mountPrefix . '/' . rawurlencode($expectedToken);
$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));

// --- 2. Route handling ---

// Route 1: GET /v1/initialization
if ($method === 'GET' && preg_match('#^v1/initialization/?$#i', $subpath)) {
    koboJson(200, [
        'Resources' => [
            'image_host' => $origin,
            'image_url_template' => $baseUrl . '/cover/{ImageId}/{width}/{height}/false/image.jpg',
            'image_url_quality_template' => $baseUrl . '/cover/{ImageId}/{width}/{height}/{Quality}/{IsGreyscale}/image.jpg',
            'library_sync' => $baseUrl . '/v1/library/sync',
            'library_items' => $baseUrl . '/v1/user/library',
            'user_profile' => $baseUrl . '/v1/user/profile',
            'reading_state' => $baseUrl . '/v1/library/{Ids}/state',
            'kobo_nativeborrow_enabled' => 'False',
        ],
    ]);
}

// Route 2: GET /v1/library/sync
if ($method === 'GET' && preg_match('#^v1/library/sync/?$#i', $subpath)) {
    $lastSync = koboParseSyncToken();
    $shelf = bibiLoadKoboShelf();
    $overrides = bibiLoadOverrides();
    $hasKepubify = getConfiguredKepubifyBin() !== '';

    $items = [];
    $maxTs = $lastSync;

    foreach ($shelf['books'] as $bookName => $entry) {
        if (!is_string($bookName) || !is_array($entry)) continue;
        $addedAt = (int) ($entry['added_at'] ?? 0);
        if ($addedAt <= $lastSync) continue;
        $path = koboResolveBookFile($bookName);
        if ($path === null) continue;
        $uuid = strtolower((string) ($entry['uuid'] ?? bibiBookUuid($bookName)));
        $book = ['name' => $bookName, 'path' => $path, 'uuid' => $uuid, 'added_at' => $addedAt];
        $items[] = [
            'NewEntitlement' => [
                'BookEntitlement' => koboBuildEntitlement($uuid, $addedAt, $addedAt, false),
                'BookMetadata' => koboBuildBookMetadata($book, $baseUrl, $overrides, $hasKepubify),
            ],
        ];
        if ($addedAt > $maxTs) $maxTs = $addedAt;
    }

    foreach ($shelf['deleted'] as $bookName => $entry) {
        if (!is_string($bookName) || !is_array($entry)) continue;
        $deletedAt = (int) ($entry['deleted_at'] ?? 0);
        if ($deletedAt <= $lastSync) continue;
        $uuid = strtolower((string) ($entry['uuid'] ?? bibiBookUuid($bookName)));
        $items[] = [
            'ChangedEntitlement' => [
                'BookEntitlement' => koboBuildEntitlement($uuid, $deletedAt, $deletedAt, true),
            ],
        ];
        if ($deletedAt > $maxTs) $maxTs = $deletedAt;
    }

    $nextToken = koboBuildSyncToken($maxTs);
    koboJson(200, $items, ['x-kobo-synctoken' => $nextToken]);
}

// Route 3: GET /v1/library/<uuid>/metadata
if ($method === 'GET' && preg_match('#^v1/library/([a-f0-9-]{36})/metadata/?$#i', $subpath, $m)) {
    $shelf = bibiLoadKoboShelf();
    $book = koboFindBookByUuid($shelf, $m[1]);
    if ($book === null) {
        koboJson(404, ['error' => 'Book not found']);
    }
    $overrides = bibiLoadOverrides();
    $hasKepubify = getConfiguredKepubifyBin() !== '';
    koboJson(200, [koboBuildBookMetadata($book, $baseUrl, $overrides, $hasKepubify)]);
}

// Route 4: GET /download/<uuid>/<format>
if ($method === 'GET' && preg_match('#^download/([a-f0-9-]{36})/(epub|kepub)/?$#i', $subpath, $m)) {
    $shelf = bibiLoadKoboShelf();
    $book = koboFindBookByUuid($shelf, $m[1]);
    if ($book === null) {
        koboJson(404, ['error' => 'Book not found']);
    }
    $wantKepub = strtolower($m[2]) === 'kepub';
    $servePath = $book['path'];
    $downloadName = $book['name'];

    if ($wantKepub) {
        $kepubifyBin = getConfiguredKepubifyBin();
        if ($kepubifyBin !== '') {
            $converted = koboGetOrBuildKepub($book, $kepubifyBin);
            if ($converted !== null) {
                $servePath = $converted;
                $downloadName = (string) preg_replace('/\.epub$/i', '.kepub.epub', $book['name']);
            }
        }
    }

    $safeFilename = (string) preg_replace('/[^a-zA-Z0-9._-]/', '_', $downloadName);
    $size = (int) @filesize($servePath);
    while (ob_get_level() > 0) @ob_end_clean();
    http_response_code(200);
    header('Content-Type: application/epub+zip');
    header('Content-Disposition: attachment; filename="' . $safeFilename . '"');
    header('Content-Length: ' . $size);
    readfile($servePath);
    exit;
}

// Route 5: GET /cover/<uuid>/<w>/<h>/...
if ($method === 'GET' && preg_match('#^cover/([a-f0-9-]{36})/(\d+)/(\d+)(?:/.*)?$#i', $subpath, $m)) {
    $shelf = bibiLoadKoboShelf();
    $book = koboFindBookByUuid($shelf, $m[1]);
    if ($book === null) {
        http_response_code(404);
        exit;
    }
    $reqW = max(100, min(1200, (int) $m[2]));
    $reqH = max(100, min(1600, (int) $m[3]));
    // Normalize to a crisp Kobo resolution (600-800px width) to avoid cache explosion from arbitrary sizes
    $targetW = $reqW <= 400 ? 400 : ($reqW <= 800 ? 800 : 1200);
    $targetH = $reqH <= 600 ? 600 : ($reqH <= 1200 ? 1200 : 1600);

    $mtime = (int) @filemtime($book['path']);
    $cacheDir = bibiEnsureKoboCacheDir();
    $cacheFile = $cacheDir . DIRECTORY_SEPARATOR . 'cover-' . $book['uuid'] . '-' . $mtime . '-' . $targetW . 'x' . $targetH . '.jpg';

    if (!is_file($cacheFile)) {
        // Purge older mtime covers for this UUID & size bucket before writing the new one
        $entries = @scandir($cacheDir);
        if (is_array($entries)) {
            $covPrefix = 'cover-' . $book['uuid'] . '-';
            $covSuffix = '-' . $targetW . 'x' . $targetH . '.jpg';
            foreach ($entries as $f) {
                if (strpos($f, $covPrefix) === 0 && substr($f, -strlen($covSuffix)) === $covSuffix) {
                    @unlink($cacheDir . DIRECTORY_SEPARATOR . $f);
                }
            }
        }
        $meta = bibiExtractEpubForKobo($book['path'], true);
        if (!is_string($meta['coverBytes']) || !bibiSaveResizedJpeg($meta['coverBytes'], $cacheFile, $targetW, $targetH, 86)) {
            http_response_code(404);
            exit;
        }
    }

    $size = (int) @filesize($cacheFile);
    while (ob_get_level() > 0) @ob_end_clean();
    http_response_code(200);
    header('Content-Type: image/jpeg');
    header('Cache-Control: public, max-age=86400');
    header('Content-Length: ' . $size);
    readfile($cacheFile);
    exit;
}

// Reading state endpoints (Kobo sends PUT/GET for reading progress)
if (preg_match('#^v1/library/([a-f0-9-]{36})/state/?$#i', $subpath, $m)) {
    if ($method === 'PUT') {
        koboJson(200, [
            'RequestResult' => 'Success',
            'UpdateResults' => [[
                'EntitlementId' => strtolower($m[1]),
                'CurrentBookmarkResult' => ['Result' => 'Success'],
                'StatisticsResult' => ['Result' => 'Success'],
                'StatusInfoResult' => ['Result' => 'Success'],
            ]],
        ]);
    }
    koboJson(200, []);
}

// Catch-all: optional proxy to official Kobo Store API, or isolated 200 OK {}
if (getConfiguredKoboStoreProxy()) {
    $query = (string) (parse_url((string) ($_SERVER['REQUEST_URI'] ?? ''), PHP_URL_QUERY) ?: '');
    // Strip our internal rewrite parameter if present
    parse_str($query, $qParams);
    unset($qParams['kobo_path']);
    koboProxyStoreApi($subpath, http_build_query($qParams));
}

koboJson(200, (object) []);

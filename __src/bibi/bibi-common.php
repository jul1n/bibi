<?php
declare(strict_types=1);

// Shared helpers for bookshelf.php, sanitize-epub.php, and manage-book.php (never executed directly over HTTP).
if (PHP_SAPI !== 'cli' && realpath((string) ($_SERVER['SCRIPT_FILENAME'] ?? '')) === __FILE__) {
    http_response_code(403);
    exit;
}
// "X-Powered-By: PHP/8.x" tells an attacker which flaws to try (expose_php can only be changed in php.ini).
if (!headers_sent()) header_remove('X-Powered-By');

// Pixel-flood bounds shared by thumbnail generation (bookshelf.php) and image re-encoding (sanitize-epub.php):
// decoding takes ~5 bytes/pixel, so 16 MP (~80 MB) stays safely under a 128 MB PHP memory_limit.
const BIBI_MAX_IMAGE_SIDE = 8000;
const BIBI_MAX_IMAGE_PIXELS = 16000000;
// An animated GIF costs its reader one drawing per frame, of the frame's size (400 MP: 1600 frames of 500 x 500).
const BIBI_MAX_GIF_FRAMES = 2000;
const BIBI_MAX_GIF_TOTAL_PIXELS = 400000000;

// Shared audit log & per-IP auth failure limits (bibi/logs/import.log, denied by logs/.htaccess).
const BIBI_LOG_FILE = __DIR__ . '/logs/import.log';
const BIBI_LOG_MAX_BYTES = 1048576; // then rotated to import.log.1, .2, .3 (the oldest is dropped)
const BIBI_LOG_KEEP = 3;
const BIBI_MAX_AUTH_FAILURES = 10;
const BIBI_AUTH_FAILURE_WINDOW = 900; // 15 minutes
const BIBI_OVERRIDES_FILE = __DIR__ . '/covers/overrides.json';
const BIBI_KOBO_SHELF_FILE = __DIR__ . '/kobo-shelf.json';
const BIBI_KOBO_CACHE_DIR = __DIR__ . '/kobo-cache';
const BIBI_KOBO_UUID_NS = 'b1b10000-0000-5000-8000-000000000001';

function bibiIsHttps(): bool {
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (isset($_SERVER['SERVER_PORT']) && (int) $_SERVER['SERVER_PORT'] === 443);
}

function bibiStartSession(): void {
    if (session_status() !== PHP_SESSION_NONE) return;
    @session_cache_limiter('');
    @session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => bibiIsHttps(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    @session_start();
}

function bibiLoadSecretConfig(): array {
    static $loaded = null;
    if ($loaded !== null) return $loaded;
    $secretFile = __DIR__ . '/.bibi-secret.php';
    if (is_file($secretFile) && is_readable($secretFile)) {
        $cfg = @include $secretFile;
        if (is_array($cfg)) {
            $loaded = $cfg;
            return $loaded;
        }
    }
    $loaded = [];
    return $loaded;
}

function getConfiguredUploadToken(): string {
    $envToken = getenv('BIBI_UPLOAD_TOKEN');
    if (is_string($envToken) && trim($envToken) !== '') {
        return trim($envToken);
    }
    $cfg = bibiLoadSecretConfig();
    if (isset($cfg['upload_token']) && is_string($cfg['upload_token']) && trim($cfg['upload_token']) !== '') {
        return trim($cfg['upload_token']);
    }
    return '';
}

function getConfiguredKoboToken(): string {
    $envToken = getenv('BIBI_KOBO_TOKEN');
    if (is_string($envToken) && trim($envToken) !== '') {
        return trim($envToken);
    }
    $cfg = bibiLoadSecretConfig();
    if (isset($cfg['kobo_token']) && is_string($cfg['kobo_token']) && trim($cfg['kobo_token']) !== '') {
        return trim($cfg['kobo_token']);
    }
    return '';
}

function getConfiguredKoboStoreProxy(): bool {
    $env = getenv('BIBI_KOBO_STORE_PROXY');
    if (is_string($env) && trim($env) !== '') {
        return in_array(strtolower(trim($env)), ['1', 'true', 'yes', 'on'], true);
    }
    $cfg = bibiLoadSecretConfig();
    return !empty($cfg['kobo_store_proxy']);
}

function getConfiguredKepubifyBin(): string {
    $env = getenv('BIBI_KEPUBIFY_BIN');
    if (is_string($env) && trim($env) !== '') {
        $bin = trim($env);
        return (is_file($bin) && is_executable($bin)) ? $bin : '';
    }
    $cfg = bibiLoadSecretConfig();
    if (isset($cfg['kepubify_bin']) && is_string($cfg['kepubify_bin']) && trim($cfg['kepubify_bin']) !== '') {
        $bin = trim($cfg['kepubify_bin']);
        return (is_file($bin) && is_executable($bin)) ? $bin : '';
    }
    foreach (['/usr/local/bin/kepubify', '/usr/bin/kepubify'] as $candidate) {
        if (is_file($candidate) && is_executable($candidate)) {
            return $candidate;
        }
    }
    return '';
}

/** Deterministic RFC 4122 UUIDv5 for a book filename in bibi-bookshelf/. */
function bibiBookUuid(string $bookName): string {
    $nsHex = str_replace('-', '', BIBI_KOBO_UUID_NS);
    $nsBin = hex2bin($nsHex);
    $hash = sha1($nsBin . $bookName, true);
    $bytes = array_values(unpack('C16', substr($hash, 0, 16)));
    $bytes[6] = ($bytes[6] & 0x0f) | 0x50; // version 5
    $bytes[8] = ($bytes[8] & 0x3f) | 0x80; // RFC 4122 variant
    return sprintf(
        '%02x%02x%02x%02x-%02x%02x-%02x%02x-%02x%02x-%02x%02x%02x%02x%02x%02x',
        ...$bytes
    );
}

/** bibi/kobo-cache/ (web access denied): recreates dir & .htaccess if missing. */
function bibiEnsureKoboCacheDir(): string {
    $dir = BIBI_KOBO_CACHE_DIR;
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    if (is_dir($dir) && !is_file($dir . '/.htaccess')) {
        @file_put_contents(
            $dir . '/.htaccess',
            "Options -Indexes\n<IfModule mod_authz_core.c>\n    Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n    Order allow,deny\n    Deny from all\n</IfModule>\n",
            LOCK_EX
        );
    }
    return $dir;
}

/** Reads the Kobo shelf index (bibi/kobo-shelf.json). */
function bibiLoadKoboShelf(): array {
    $empty = ['books' => [], 'deleted' => []];
    if (!is_file(BIBI_KOBO_SHELF_FILE)) return $empty;
    $raw = @file_get_contents(BIBI_KOBO_SHELF_FILE);
    if (!is_string($raw) || $raw === '') return $empty;
    $decoded = @json_decode($raw, true);
    if (!is_array($decoded)) return $empty;
    return [
        'books' => (isset($decoded['books']) && is_array($decoded['books'])) ? $decoded['books'] : [],
        'deleted' => (isset($decoded['deleted']) && is_array($decoded['deleted'])) ? $decoded['deleted'] : [],
    ];
}

/** Updates bibi/kobo-shelf.json atomically under an exclusive flock(). */
function bibiUpdateKoboShelfLocked(callable $mutator): bool {
    $lockPath = privateDir() . DIRECTORY_SEPARATOR . '.kobo-shelf.lock';
    $fh = @fopen($lockPath, 'c+');
    if (!$fh) return false;
    $ok = false;
    if (@flock($fh, LOCK_EX)) {
        $shelf = bibiLoadKoboShelf();
        $shelf = $mutator($shelf);
        $encoded = json_encode($shelf, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
        if (is_string($encoded)) {
            $ok = atomicWriteFile(BIBI_KOBO_SHELF_FILE, $encoded . "\n");
        }
        @flock($fh, LOCK_UN);
    }
    fclose($fh);
    return $ok;
}

/** Removes cached KEPUB and cover files for a given book UUID from bibi/kobo-cache/. */
function bibiPurgeKoboCacheForUuid(string $uuid): void {
    if (!preg_match('/^[a-f0-9-]{36}$/i', $uuid) || !is_dir(BIBI_KOBO_CACHE_DIR)) return;
    $entries = @scandir(BIBI_KOBO_CACHE_DIR);
    if (!is_array($entries)) return;
    foreach ($entries as $f) {
        if (strpos($f, $uuid) !== false && $f !== '.' && $f !== '..' && $f !== '.htaccess') {
            @unlink(BIBI_KOBO_CACHE_DIR . DIRECTORY_SEPARATOR . $f);
        }
    }
}

/** Resizes raw image bytes (respecting pixel-flood limits) and saves a JPEG atomically. */
function bibiSaveResizedJpeg(string $rawBytes, string $destPath, int $maxW, int $maxH = 0, int $quality = 82): bool {
    if (!function_exists('imagecreatefromstring') || !function_exists('imagejpeg') || !function_exists('getimagesizefromstring')) {
        return false;
    }
    $meta = @getimagesizefromstring($rawBytes);
    if (!is_array($meta) || empty($meta[0]) || empty($meta[1])) {
        return false;
    }
    $w = (int) $meta[0];
    $h = (int) $meta[1];
    $type = (int) ($meta[2] ?? 0);
    $allowedTypes = [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_GIF, IMAGETYPE_WEBP];
    if (!in_array($type, $allowedTypes, true)) {
        return false;
    }
    if ($w <= 0 || $h <= 0 || $w > BIBI_MAX_IMAGE_SIDE || $h > BIBI_MAX_IMAGE_SIDE || ($w * $h) > BIBI_MAX_IMAGE_PIXELS) {
        return false;
    }
    $img = @imagecreatefromstring($rawBytes);
    if ($img === false) {
        return false;
    }
    $scale = 1.0;
    if ($maxW > 0 && $w > $maxW) {
        $scale = min($scale, $maxW / $w);
    }
    if ($maxH > 0 && $h > $maxH) {
        $scale = min($scale, $maxH / $h);
    }
    if ($scale < 1.0) {
        $newW = max(1, (int) round($w * $scale));
        $newH = max(1, (int) round($h * $scale));
        $dst = imagecreatetruecolor($newW, $newH);
        $white = imagecolorallocate($dst, 255, 255, 255);
        imagefill($dst, 0, 0, $white);
        imagecopyresampled($dst, $img, 0, 0, 0, 0, $newW, $newH, $w, $h);
        freeImage($img);
        $img = $dst;
    }
    $tmp = @tempnam(dirname($destPath), '.cov_');
    if ($tmp === false) {
        freeImage($img);
        return false;
    }
    $ok = @imagejpeg($img, $tmp, $quality);
    freeImage($img);
    if (!$ok) {
        @unlink($tmp);
        return false;
    }
    @chmod($tmp, 0644);
    if (!@rename($tmp, $destPath)) {
        @unlink($tmp);
        return false;
    }
    return true;
}

/** Finds and loads the OPF SimpleXMLElement and path from an opened ZipArchive. */
function bibiOpenOpfFromZip(ZipArchive $zip): ?array {
    $opfPath = null;
    $containerXml = readZipEntryBounded($zip, 'META-INF/container.xml', 512 * 1024);
    if (is_string($containerXml)) {
        $cx = safeLoadXml($containerXml);
        if ($cx) {
            $cx->registerXPathNamespace('c', 'urn:oasis:names:tc:opendocument:xmlns:container');
            $rf = $cx->xpath('//c:rootfile/@full-path');
            if (!empty($rf)) $opfPath = (string) $rf[0];
        }
    }
    if (!$opfPath) {
        $limit = min($zip->numFiles, 5000);
        for ($i = 0; $i < $limit; $i++) {
            $n = $zip->getNameIndex($i);
            if (is_string($n) && preg_match('/\.opf$/i', $n)) { $opfPath = $n; break; }
        }
    }
    if (!$opfPath) return null;
    $opfXml = readZipEntryBounded($zip, $opfPath, 5 * 1024 * 1024);
    if (!is_string($opfXml)) return null;
    $opf = safeLoadXml($opfXml);
    return $opf ? [$opf, $opfPath] : null;
}

/** Extracts rich metadata + optional raw cover bytes from a .epub file for Kobo sync. */
function bibiExtractEpubForKobo(string $epubPath, bool $withCoverBytes = false): array {
    $fallbackTitle = str_replace(['_', '-'], ' ', pathinfo($epubPath, PATHINFO_FILENAME));
    $meta = [
        'title' => $fallbackTitle,
        'author' => '',
        'language' => 'fr',
        'description' => '',
        'publisher' => '',
        'date' => '',
        'coverBytes' => null,
    ];
    if (!class_exists('ZipArchive')) return $meta;
    $zip = new ZipArchive();
    if ($zip->open($epubPath) !== true) return $meta;

    $found = bibiOpenOpfFromZip($zip);
    if ($found) {
        [$opf, $opfPath] = $found;
        $first = static function (string $q) use ($opf): string {
            $r = $opf->xpath($q);
            return $r ? trim((string) $r[0]) : '';
        };
        $t = $first('/*[local-name()="package"]/*[local-name()="metadata"]/*[local-name()="title"]');
        if ($t !== '') $meta['title'] = $t;
        $a = $first('/*[local-name()="package"]/*[local-name()="metadata"]/*[local-name()="creator"]');
        if ($a !== '') $meta['author'] = $a;
        $l = $first('/*[local-name()="package"]/*[local-name()="metadata"]/*[local-name()="language"]');
        if ($l !== '') $meta['language'] = strtolower(substr($l, 0, 2));
        $d = $first('/*[local-name()="package"]/*[local-name()="metadata"]/*[local-name()="description"]');
        if ($d !== '') $meta['description'] = strip_tags($d);
        $p = $first('/*[local-name()="package"]/*[local-name()="metadata"]/*[local-name()="publisher"]');
        if ($p !== '') $meta['publisher'] = $p;
        $dt = $first('/*[local-name()="package"]/*[local-name()="metadata"]/*[local-name()="date"]');
        if ($dt !== '') $meta['date'] = $dt;

        if ($withCoverBytes) {
            $coverId = null;
            foreach ($opf->xpath('/*[local-name()="package"]/*[local-name()="metadata"]/*[local-name()="meta"]') ?: [] as $m) {
                if (strtolower((string) $m['name']) === 'cover') {
                    $coverId = (string) $m['content'];
                    break;
                }
            }
            $coverHref = null;
            $fallbackHref = null;
            foreach ($opf->xpath('/*[local-name()="package"]/*[local-name()="manifest"]/*[local-name()="item"]') ?: [] as $item) {
                $id = (string) $item['id'];
                $href = rawurldecode((string) $item['href']);
                $props = (string) $item['properties'];
                $mt = (string) $item['media-type'];
                if (strpos($mt, 'image/') !== 0) continue;
                if (strpos($props, 'cover-image') !== false || ($coverId && $id === $coverId)) {
                    $coverHref = $href;
                    break;
                }
                if (!$fallbackHref && (stripos($id, 'cover') !== false || stripos($href, 'cover') !== false)) {
                    $fallbackHref = $href;
                }
            }
            if (!$coverHref) $coverHref = $fallbackHref;
            if ($coverHref) {
                $readEntry = static function (string $fullCover, string $href) use ($zip) {
                    $raw = readZipEntryBounded($zip, $fullCover, 20 * 1024 * 1024);
                    if (is_string($raw)) return $raw;
                    $limit = min($zip->numFiles, 5000);
                    for ($i = 0; $i < $limit; $i++) {
                        $n = $zip->getNameIndex($i);
                        if (is_string($n) && (strcasecmp($n, $fullCover) === 0 || strcasecmp(basename($n), basename($href)) === 0)) {
                            $raw = readZipEntryBounded($zip, $i, 20 * 1024 * 1024);
                            if (is_string($raw)) return $raw;
                            break;
                        }
                    }
                    return null;
                };
                $opfDir = dirname($opfPath);
                $fullCover = ($opfDir === '.' || $opfDir === '') ? $coverHref : $opfDir . '/' . $coverHref;
                $fullCover = (string) preg_replace('#^\./#', '', $fullCover);
                $raw = $readEntry($fullCover, $coverHref);
                if (is_string($raw) && preg_match('/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--.*?-->\s*)*<svg\b/is', substr($raw, 0, 4096))) {
                    if (preg_match('/<image\b[^>]*?\b(?:xlink:)?href\s*=\s*["\']([^"\'#]+\.(?:jpe?g|png|gif|webp))["\']/i', $raw, $im)) {
                        $dir = dirname($fullCover);
                        $inner = ($dir === '.' || $dir === '') ? rawurldecode($im[1]) : $dir . '/' . rawurldecode($im[1]);
                        $raw = $readEntry(normalizeZipPath($inner), basename($im[1]));
                    } else {
                        $raw = null;
                    }
                }
                if (is_string($raw) && strlen($raw) > 100 && strlen($raw) <= 20 * 1024 * 1024) {
                    $meta['coverBytes'] = $raw;
                }
            }
        }
    }
    $zip->close();
    return $meta;
}

function freeImage($img): void {
    // imagedestroy() is a no-op since PHP 8.0 and deprecated since PHP 8.5.
    if (PHP_VERSION_ID < 80000) {
        imagedestroy($img);
    }
}

function atomicWriteFile(string $destPath, string $content): bool {
    $dir = dirname($destPath);
    $tmp = @tempnam($dir, '.tmp_');
    if ($tmp === false) {
        return @file_put_contents($destPath, $content, LOCK_EX) !== false;
    }
    if (@file_put_contents($tmp, $content, LOCK_EX) === false) {
        @unlink($tmp);
        return false;
    }
    @chmod($tmp, 0644);
    if (!@rename($tmp, $destPath)) {
        @unlink($tmp);
        return false;
    }
    return true;
}

/** bibi/logs/ (web access denied): recreates its .htaccess if it went missing. */
function privateDir(): string {
    $dir = dirname(BIBI_LOG_FILE);
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    if (is_dir($dir) && !is_file($dir . '/.htaccess')) {
        @file_put_contents($dir . '/.htaccess', "Options -Indexes\n<IfModule mod_authz_core.c>\n    Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n    Order allow,deny\n    Deny from all\n</IfModule>\n", LOCK_EX);
    }
    return (is_dir($dir) && is_writable($dir)) ? $dir : sys_get_temp_dir();
}

/** bibi/covers/ (only 32-hex .jpg allowed by covers/.htaccess): recreates dir & .htaccess if missing. */
function bibiEnsureCoversDir(): string {
    $cacheDir = __DIR__ . '/covers';
    if (!is_dir($cacheDir)) @mkdir($cacheDir, 0755, true);
    if (is_dir($cacheDir) && !is_file($cacheDir . '/.htaccess')) {
        @file_put_contents(
            $cacheDir . '/.htaccess',
            "Options -Indexes\n<Files \"*\">\n    <IfModule mod_authz_core.c>\n        Require all denied\n    </IfModule>\n    <IfModule !mod_authz_core.c>\n        Order allow,deny\n        Deny from all\n    </IfModule>\n</Files>\n<FilesMatch \"^[a-f0-9]{32}\\.jpg$\">\n    <IfModule mod_authz_core.c>\n        Require all granted\n    </IfModule>\n    <IfModule !mod_authz_core.c>\n        Order allow,deny\n        Allow from all\n    </IfModule>\n</FilesMatch>\n",
            LOCK_EX
        );
    }
    return $cacheDir;
}

/**
 * Per-IP counter of failed authentication attempts, kept in bibi/logs/ (shared by sanitize-epub.php and manage-book.php).
 * Only REMOTE_ADDR is used: forwarded headers can be forged by the client.
 * IPv6 addresses count per /64 network.
 */
function authFailureFile(): string {
    $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
    $bin = @inet_pton($ip);
    if (is_string($bin) && strlen($bin) === 16) $ip = bin2hex(substr($bin, 0, 8)) . '::/64';
    return privateDir() . DIRECTORY_SEPARATOR . 'auth-' . hash('sha256', $ip) . '.json';
}

function failuresSince(string $raw): array {
    $list = $raw !== '' ? json_decode($raw, true) : null;
    if (!is_array($list)) return [];
    $since = time() - BIBI_AUTH_FAILURE_WINDOW;
    return array_values(array_filter($list, static function ($ts) use ($since): bool {
        return is_int($ts) && $ts > $since;
    }));
}

function recentAuthFailures(): array {
    $fh = @fopen(authFailureFile(), 'r');
    if (!$fh) return [];
    @flock($fh, LOCK_SH);
    $raw = (string) stream_get_contents($fh);
    @flock($fh, LOCK_UN);
    fclose($fh);
    return failuresSince($raw);
}

/** Read, add and write under one lock: parallel requests cannot all read the same count. */
function recordAuthFailure(): void {
    $fh = @fopen(authFailureFile(), 'c+');
    if (!$fh) return;
    if (@flock($fh, LOCK_EX)) {
        $list = failuresSince((string) stream_get_contents($fh));
        $list[] = time();
        ftruncate($fh, 0);
        rewind($fh);
        fwrite($fh, (string) json_encode(array_slice($list, -50)));
        fflush($fh);
        @flock($fh, LOCK_UN);
    }
    fclose($fh);
}

function clearAuthFailures(): void {
    $file = authFailureFile();
    if (is_file($file)) @unlink($file);
}

function bibiAppendAuditLog(string $headline, array $extraLines = []): void {
    $dir = privateDir();
    if ($dir !== dirname(BIBI_LOG_FILE)) return;
    if (is_file(BIBI_LOG_FILE) && (int) @filesize(BIBI_LOG_FILE) > BIBI_LOG_MAX_BYTES) {
        // Several generations: a burst of refused attempts cannot push the history of imports out at once.
        for ($n = BIBI_LOG_KEEP; $n > 1; $n--) {
            if (is_file(BIBI_LOG_FILE . '.' . ($n - 1))) @rename(BIBI_LOG_FILE . '.' . ($n - 1), BIBI_LOG_FILE . '.' . $n);
        }
        @rename(BIBI_LOG_FILE, BIBI_LOG_FILE . '.1');
    }
    $clean = static function (string $v): string { return (string) preg_replace('/[\x00-\x1F\x7F]+/', ' ', $v); };
    $now = new DateTime('now', new DateTimeZone('Europe/Paris'));
    $lines = [$now->format('Y-m-d H:i:s') . '  ' . $clean($headline)];
    foreach ($extraLines as $line) $lines[] = '    ' . $clean($line);
    @file_put_contents(BIBI_LOG_FILE, implode("\n", $lines) . "\n\n", FILE_APPEND | LOCK_EX);
}

/** Reads server-side metadata overrides (title/author) stored in bibi/covers/overrides.json. */
function bibiLoadOverrides(): array {
    if (!is_file(BIBI_OVERRIDES_FILE)) return [];
    $raw = @file_get_contents(BIBI_OVERRIDES_FILE);
    if (!is_string($raw) || $raw === '') return [];
    $decoded = @json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

/** "./OEBPS//Text/../ch1.xhtml" -> "OEBPS/ch1.xhtml" (backslashes as slashes, "." and empty segments removed). */
function normalizeZipPath(string $path): string {
    $parts = [];
    foreach (explode('/', str_replace('\\', '/', $path)) as $seg) {
        if ($seg === '' || $seg === '.') continue;
        if ($seg === '..') array_pop($parts);
        else $parts[] = $seg;
    }
    return implode('/', $parts);
}

/**
 * Loads an XML document safely (no external entities, no network access, no internal DTD subsets).
 * Handles UTF-16 (allowed by EPUB 2) before checking DOCTYPE/ENTITY declarations.
 */
function safeLoadXml(string $xml) {
    $b2 = substr($xml, 0, 2);
    $from = ($b2 === "\xFF\xFE" || $b2 === "<\x00") ? 'UTF-16LE' : (($b2 === "\xFE\xFF" || $b2 === "\x00<") ? 'UTF-16BE' : '');
    if ($from !== '') {
        if (!function_exists('mb_convert_encoding')) return false;
        $xml = (string) @mb_convert_encoding((string) preg_replace('/^\xFF\xFE|^\xFE\xFF/', '', $xml), 'UTF-8', $from);
        $xml = (string) preg_replace('/^(\s*<\?xml[^>]*?encoding\s*=\s*["\'])[\w.:-]+/i', '${1}utf-8', $xml);
    }
    // A DOCTYPE naming only an external DTD (old EPUB 2 / OEB) is harmless: drop it.
    // Internal subsets and ENTITY declarations stay refused (XXE, billion laughs).
    $xml = (string) preg_replace('/<!DOCTYPE\s[^>\[]*>/i', '', $xml);
    if ($xml === '' || preg_match('/<!(?:DOCTYPE|ENTITY)\b/i', $xml)) {
        return false;
    }
    $prev = libxml_use_internal_errors(true);
    $doc = @simplexml_load_string($xml, 'SimpleXMLElement', LIBXML_NONET | LIBXML_NOCDATA);
    libxml_clear_errors();
    libxml_use_internal_errors($prev);
    return $doc;
}

/** Reads one zip entry, by index or name, without ever holding more than $maxBytes (the zip header can lie). */
function readZipEntryBounded(ZipArchive $zip, $entry, int $maxBytes): ?string {
    if (is_int($entry)) {
        $stream = method_exists($zip, 'getStreamIndex') ? $zip->getStreamIndex($entry) : $zip->getStream((string) $zip->getNameIndex($entry));
    } else {
        $stream = $zip->getStream($entry);
    }
    if (!is_resource($stream)) {
        return null;
    }
    $buf = '';
    $total = 0;
    while (!feof($stream)) {
        $chunk = fread($stream, 8192);
        if ($chunk === false) {
            fclose($stream);
            return null;
        }
        $total += strlen($chunk);
        if ($total > $maxBytes) {
            fclose($stream);
            return null;
        }
        $buf .= $chunk;
    }
    fclose($stream);
    return $buf;
}

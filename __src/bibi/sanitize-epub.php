<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
@ini_set('display_errors', '0'); // a PHP error page would reveal server paths and break the JSON answer
@set_time_limit(120);             // large books: allowed where the host permits it
$GLOBALS['bibiTmpOut'] = null;
register_shutdown_function(static function (): void {
    $err = error_get_last();
    if (!$err || !in_array($err['type'], [E_ERROR, E_CORE_ERROR, E_COMPILE_ERROR, E_RECOVERABLE_ERROR], true)) return;
    // The half-built archive would otherwise be written out by ZipArchive's destructor, after this function.
    $zip = $GLOBALS['outZip'] ?? null;
    if ($zip instanceof ZipArchive) { @$zip->unchangeAll(); @$zip->close(); }
    if (!empty($GLOBALS['bibiTmpOut']) && is_file($GLOBALS['bibiTmpOut'])) @unlink($GLOBALS['bibiTmpOut']);
    $what = stripos((string) $err['message'], 'memory') !== false ? 'memory' : (stripos((string) $err['message'], 'execution time') !== false ? 'time' : 'error');
    $msg = $what === 'memory' ? 'EPUB too large to clean on this server (memory limit)'
        : ($what === 'time' ? 'EPUB too long to clean on this server (time limit)' : 'Server error while cleaning the EPUB');
    if (function_exists('writeImportLog')) @writeImportLog('REFUSÉ   ' . ($GLOBALS['bibiLog']['source'] ?? '') . ' : ' . $msg . (!empty($GLOBALS['bibiLog']['entry']) ? ' (fichier ' . $GLOBALS['bibiLog']['entry'] . ')' : ''));
    if (!headers_sent()) { http_response_code(500); header('Content-Type: application/json; charset=utf-8'); }
    echo json_encode(['ok' => false, 'error' => $msg], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
});

const BIBI_MAX_UPLOAD_BYTES = 10485760;        // 10 MiB (keep in step with .user.ini / .htaccess and bibi-enhancements.js)
const BIBI_MAX_ZIP_ENTRIES = 5000;
const BIBI_MAX_ENTRY_UNCOMPRESSED = 20971520;  // 20 MiB
const BIBI_MAX_TOTAL_UNCOMPRESSED = 157286400; // 150 MiB

// ---- Import log -----------------------------------------------------------------------------
// bibi/logs/import.log (web access denied by logs/.htaccess): one readable entry per import,
// accepted or refused once authenticated, with everything the cleaning removed and why.
const BIBI_LOG_FILE = __DIR__ . '/logs/import.log';
const BIBI_LOG_MAX_BYTES = 1048576; // then rotated to import.log.1

$GLOBALS['bibiLog'] = ['active' => false, 'source' => '', 'entry' => '', 'files' => [], 'changes' => []];

/** Something removed or altered inside the file being processed (tag, attribute, comment...). */
function logChange(string $what): void {
    $e = $GLOBALS['bibiLog']['entry'] !== '' ? $GLOBALS['bibiLog']['entry'] : '?';
    $GLOBALS['bibiLog']['changes'][$e][$what] = ($GLOBALS['bibiLog']['changes'][$e][$what] ?? 0) + 1;
}

/** A whole file left out of the cleaned EPUB. */
function logDroppedFile(string $name, string $reason): void {
    $GLOBALS['bibiLog']['files'][] = [$name, $reason];
}

function writeImportLog(string $headline, array $details = [], bool $force = false): void {
    if (!$GLOBALS['bibiLog']['active'] && !$force) return;
    $dir = privateDir();
    if ($dir !== dirname(BIBI_LOG_FILE)) return;
    if (is_file(BIBI_LOG_FILE) && (int) @filesize(BIBI_LOG_FILE) > BIBI_LOG_MAX_BYTES) {
        @rename(BIBI_LOG_FILE, BIBI_LOG_FILE . '.1');
    }
    $clean = static function (string $v): string { return (string) preg_replace('/[\x00-\x1F\x7F]+/', ' ', $v); };
    $now = new DateTime('now', new DateTimeZone('Europe/Paris'));
    $lines = [$now->format('Y-m-d H:i:s') . '  ' . $clean($headline)];
    foreach ($details as $d) $lines[] = '    ' . $clean($d);
    foreach ($GLOBALS['bibiLog']['files'] as [$name, $reason]) {
        $lines[] = '    fichier retiré : ' . $clean($name) . ' (' . $reason . ')';
    }
    foreach ($GLOBALS['bibiLog']['changes'] as $entry => $counts) {
        $parts = [];
        foreach ($counts as $what => $n) $parts[] = $what . ($n > 1 ? ' ×' . $n : '');
        $lines[] = '    ' . $clean((string) $entry) . ' : ' . implode(', ', $parts);
    }
    @file_put_contents(BIBI_LOG_FILE, implode("\n", $lines) . "\n\n", FILE_APPEND | LOCK_EX);
}

function failJson(int $status, string $error): void {
    writeImportLog('REFUSÉ   ' . $GLOBALS['bibiLog']['source'] . ' : ' . $error);
    http_response_code($status);
    echo json_encode(['ok' => false, 'error' => $error], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function getConfiguredUploadToken(): string {
    $envToken = getenv('BIBI_UPLOAD_TOKEN');
    if (is_string($envToken) && trim($envToken) !== '') {
        return trim($envToken);
    }
    $secretFile = __DIR__ . '/.bibi-secret.php';
    if (is_file($secretFile) && is_readable($secretFile)) {
        $cfg = @include $secretFile;
        if (is_array($cfg) && isset($cfg['upload_token']) && is_string($cfg['upload_token']) && trim($cfg['upload_token']) !== '') {
            return trim($cfg['upload_token']);
        }
    }
    return '';
}

function safeLoadXml(string $xml) {
    // A DOCTYPE that only names an external DTD (old EPUB 2 / OEB packages) is harmless: drop it.
    // One with an internal subset or any ENTITY declaration is still refused (XXE, billion laughs).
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

const BIBI_MAX_AUTH_FAILURES = 10;
const BIBI_AUTH_FAILURE_WINDOW = 900; // 15 minutes

function freeImage($img): void {
    // imagedestroy() is a no-op since PHP 8.0 and deprecated since PHP 8.5.
    if (PHP_VERSION_ID < 80000) {
        imagedestroy($img);
    }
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

/**
 * Per-IP counter of failed authentication attempts, kept in bibi/logs/ (not in the shared /tmp of the host).
 * Only REMOTE_ADDR is used: forwarded headers can be forged by the client.
 * IPv6 addresses count per /64 network: one home connection can use billions of addresses.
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

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    failJson(405, 'Method not allowed');
}

// 1. Server-side token authentication (disabled by default when not configured)
$expectedToken = getConfiguredUploadToken();
if ($expectedToken === '') {
    failJson(403, 'Server upload is disabled (configure BIBI_UPLOAD_TOKEN or .bibi-secret.php)');
}

if (count(recentAuthFailures()) >= BIBI_MAX_AUTH_FAILURES) {
    header('Retry-After: ' . BIBI_AUTH_FAILURE_WINDOW);
    failJson(429, 'Too many failed attempts, try again later');
}

$providedToken = $_SERVER['HTTP_X_BIBI_TOKEN'] ?? ($_POST['token'] ?? '');
$clientIp = (string) ($_SERVER['REMOTE_ADDR'] ?? '?');
if (!is_string($providedToken) || !hash_equals($expectedToken, trim($providedToken))) {
    recordAuthFailure();
    // Logged even though not authenticated: repeated failures are what an attack looks like.
    writeImportLog('REFUSÉ   jeton d\'import invalide (adresse ' . $clientIp . ')', [], true);
    failJson(401, 'Unauthorized');
}

// 2. CSRF verification against PHP session
$isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (isset($_SERVER['SERVER_PORT']) && (int) $_SERVER['SERVER_PORT'] === 443);
if (session_status() === PHP_SESSION_NONE) {
    @session_cache_limiter('');
    @session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => $isHttps,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    @session_start();
}
$expectedCsrf = $_SESSION['bibi_csrf_token'] ?? '';
$providedCsrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($_POST['csrf_token'] ?? '');
if (!is_string($expectedCsrf) || $expectedCsrf === '' || !is_string($providedCsrf) || !hash_equals($expectedCsrf, $providedCsrf)) {
    recordAuthFailure();
    writeImportLog('REFUSÉ   jeton CSRF invalide (adresse ' . $clientIp . ')', [], true);
    failJson(403, 'Invalid CSRF token');
}
// The session is not needed any more: release its lock, or every other request of this
// visitor would wait for the end of the import (up to two minutes on a large book).
session_write_close();
clearAuthFailures();
$GLOBALS['bibiLog']['active'] = true; // authenticated: from here on, every outcome is logged
$GLOBALS['bibiLog']['source'] = basename((string) ($_FILES['epub']['name'] ?? '(aucun fichier)'));

// 3. Upload presence and size validation
if (empty($_FILES['epub']) && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > BIBI_MAX_UPLOAD_BYTES) {
    // PHP discards the whole request body when it exceeds post_max_size.
    failJson(413, 'File too large (max 10 MB)');
}
$uploadError = isset($_FILES['epub']['error']) ? (int) $_FILES['epub']['error'] : UPLOAD_ERR_NO_FILE;
if ($uploadError === UPLOAD_ERR_INI_SIZE || $uploadError === UPLOAD_ERR_FORM_SIZE) {
    failJson(413, 'File too large (max 10 MB)');
}
if ($uploadError !== UPLOAD_ERR_OK) {
    failJson(400, $uploadError === UPLOAD_ERR_NO_FILE ? 'No file received' : 'Upload failed (PHP upload error ' . $uploadError . ')');
}

$tmpIn = (string) ($_FILES['epub']['tmp_name'] ?? '');
if ($tmpIn === '' || !is_uploaded_file($tmpIn)) {
    failJson(400, 'Invalid upload');
}

$origSize = (int) @filesize($tmpIn);
if ($origSize <= 0) {
    failJson(400, 'Empty file');
}
if ($origSize > BIBI_MAX_UPLOAD_BYTES) {
    failJson(413, 'File too large (max 10 MB)');
}

if (!class_exists('ZipArchive')) {
    failJson(500, 'ZipArchive unavailable: enable the PHP "zip" extension on the server');
}
// Fail closed: without DOMDocument the markup cannot be sanitized.
if (!class_exists('DOMDocument')) {
    failJson(500, 'DOM extension unavailable: cannot sanitize EPUB content');
}

$bookshelfDir = realpath(__DIR__ . '/../bibi-bookshelf');
if (!$bookshelfDir || !is_dir($bookshelfDir) || !is_writable($bookshelfDir)) {
    failJson(500, 'Bookshelf directory not writable: give the web server write access to bibi-bookshelf/');
}

$origName = basename(str_replace('\\', '/', (string) ($_FILES['epub']['name'] ?? 'book.epub')));

/** ASCII file-name part: "Été à Tōkyō" -> "Ete-a-Tokyo", Chinese or Japanese -> pinyin / romaji where intl is available. */
function slugify(string $text): string {
    $text = trim($text);
    if ($text === '') return '';
    if (class_exists('Transliterator')) {
        $tr = Transliterator::create('Any-Latin; Latin-ASCII');
        if ($tr) { $out = $tr->transliterate($text); if (is_string($out)) $text = $out; }
    } else {
        // Without intl: common Latin letters by hand (iconv's transliteration differs between systems).
        $text = strtr($text, [
            'à'=>'a','â'=>'a','ä'=>'a','á'=>'a','ã'=>'a','å'=>'a','ā'=>'a','À'=>'A','Â'=>'A','Ä'=>'A','Á'=>'A','Ã'=>'A','Å'=>'A',
            'ç'=>'c','Ç'=>'C','č'=>'c','Č'=>'C','ć'=>'c','é'=>'e','è'=>'e','ê'=>'e','ë'=>'e','ē'=>'e','ę'=>'e','ě'=>'e',
            'É'=>'E','È'=>'E','Ê'=>'E','Ë'=>'E','í'=>'i','ì'=>'i','î'=>'i','ï'=>'i','ī'=>'i','Í'=>'I','Ì'=>'I','Î'=>'I','Ï'=>'I',
            'ñ'=>'n','Ñ'=>'N','ń'=>'n','ó'=>'o','ò'=>'o','ô'=>'o','ö'=>'o','õ'=>'o','ø'=>'o','ō'=>'o','Ó'=>'O','Ò'=>'O','Ô'=>'O','Ö'=>'O','Õ'=>'O','Ø'=>'O',
            'ú'=>'u','ù'=>'u','û'=>'u','ü'=>'u','ū'=>'u','Ú'=>'U','Ù'=>'U','Û'=>'U','Ü'=>'U','ý'=>'y','ÿ'=>'y','Ý'=>'Y',
            'œ'=>'oe','Œ'=>'OE','æ'=>'ae','Æ'=>'AE','ß'=>'ss','ł'=>'l','Ł'=>'L','š'=>'s','Š'=>'S','ž'=>'z','Ž'=>'Z','ř'=>'r','ś'=>'s','ź'=>'z','ż'=>'z',
            '’'=>'-',"'"=>'-',
        ]);
    }
    // No dot inside the name: "book.php.epub" could be run as PHP by a server that maps
    // handlers on any extension of the name (AddHandler).
    $text = (string) preg_replace('/[^a-zA-Z0-9_-]+/', '-', $text);
    $text = trim((string) preg_replace('/-{2,}/', '-', $text), '.-');
    if (strlen($text) > 100) $text = rtrim(substr($text, 0, 100), '.-'); // file systems stop at 255 bytes
    return $text;
}

$inZip = new ZipArchive();
if ($inZip->open($tmpIn) !== true) {
    failJson(400, 'Invalid EPUB archive');
}

if ($inZip->numFiles <= 0 || $inZip->numFiles > BIBI_MAX_ZIP_ENTRIES) {
    $inZip->close();
    failJson(400, 'EPUB archive exceeds entry limit');
}

// 4. Entry names: refuse archives built to escape the book folder or to confuse readers
// (a legitimate EPUB never has these). Two entries with the same name (even in another case)
// would make the cleaned file and the file actually served differ.
$seenNames = [];
for ($i = 0; $i < $inZip->numFiles; $i++) {
    $name = $inZip->getNameIndex($i);
    if (!is_string($name)) { $inZip->close(); failJson(400, 'Unreadable entry name in EPUB archive'); }
    $n = str_replace('\\', '/', $name);
    if (preg_match('/[\x00-\x1F\x7F]/', $n) || preg_match('#^(?:/|[a-z]:)#i', $n)
        || in_array('..', explode('/', $n), true) || preg_match('/%2e%2e|%00/i', $n)) {
        $inZip->close();
        failJson(400, 'EPUB archive contains a forbidden path: ' . substr(preg_replace('/[\x00-\x1F\x7F]/', '?', $n), 0, 200));
    }
    $key = strtolower(normalizeZipPath($n));
    if ($key !== '' && substr($n, -1) !== '/') {
        if (isset($seenNames[$key])) { $inZip->close(); failJson(400, 'EPUB archive contains the same file twice: ' . substr($n, 0, 200)); }
        $seenNames[$key] = $i;
    }
}

// 5. Validate EPUB structure (container.xml -> OPF)
$opfPath = null;
$containerStat = $inZip->statName('META-INF/container.xml');
if (!is_array($containerStat) || ($containerStat['size'] ?? 0) > 512 * 1024) {
    $inZip->close();
    failJson(400, 'Missing or oversized META-INF/container.xml');
}
// Bounded read: the size in the zip header is declared by the archive itself and can lie.
$containerXml = readZipEntryBounded($inZip, 'META-INF/container.xml', 512 * 1024);
if (!is_string($containerXml)) {
    $inZip->close();
    failJson(400, 'Invalid META-INF/container.xml');
}
$cx = safeLoadXml(toUtf8($containerXml));
if ($cx) {
    $cx->registerXPathNamespace('c', 'urn:oasis:names:tc:opendocument:xmlns:container');
    $rf = $cx->xpath('//c:rootfile/@full-path');
    if (!empty($rf)) $opfPath = ltrim(str_replace('\\', '/', (string) $rf[0]), '/');
}
if (!$opfPath || in_array('..', explode('/', $opfPath), true)) {
    $inZip->close();
    failJson(400, 'Invalid OPF rootfile in EPUB');
}
$opfStat = $inZip->statName($opfPath);
if (!is_array($opfStat) || ($opfStat['size'] ?? 0) > 5 * 1024 * 1024) {
    $inZip->close();
    failJson(400, 'Missing or oversized OPF file');
}

$allowedManifest = [strtolower($opfPath) => true];
$manifestTypes = []; // lower-cased path => declared media-type
$opfRaw = readZipEntryBounded($inZip, $opfPath, 5 * 1024 * 1024);
if (!is_string($opfRaw)) {
    $inZip->close();
    failJson(400, 'Cannot read OPF manifest');
}
$opf = safeLoadXml(toUtf8($opfRaw));
if (!$opf) {
    $inZip->close();
    failJson(400, 'Malformed OPF manifest');
}
// local-name(): EPUB 2 files may write <opf:manifest><opf:item>, which $opf->manifest->item does not see.
$manifestItems = $opf->xpath('/*[local-name()="package"]/*[local-name()="manifest"]/*[local-name()="item"]') ?: [];
if (!$manifestItems) {
    // An empty manifest would make every file look unused and strip the whole book: refuse instead.
    $inZip->close();
    failJson(400, 'OPF manifest lists no files');
}
$manifestById = []; // item id => lower-cased path
if ($manifestItems) {
    $opfDir = dirname($opfPath);
    foreach ($manifestItems as $item) {
        // rawurldecode, not urldecode: "+" is a literal plus in a path ("ch1+2.xhtml"), not a space.
        $href = rawurldecode((string) preg_replace('/[?#].*$/', '', (string) $item['href']));
        $full = ($opfDir === '.' || $opfDir === '') ? $href : $opfDir . '/' . $href;
        $key = strtolower(normalizeZipPath($full));
        $allowedManifest[$key] = true;
        // "text/css; charset=utf-8" is still text/css.
        $manifestTypes[$key] = strtolower(trim(explode(';', (string) $item['media-type'])[0]));
        $id = (string) $item['id'];
        if ($id !== '') $manifestById[$id] = $key;
    }
}

// A book needs at least one reading-order entry pointing to a file that exists:
// otherwise it would be stored, then fail to open for every reader.
$spineOk = false;
foreach ($opf->xpath('/*[local-name()="package"]/*[local-name()="spine"]/*[local-name()="itemref"]') ?: [] as $ref) {
    $key = $manifestById[(string) $ref['idref']] ?? null;
    if ($key !== null && isset($seenNames[$key])) { $spineOk = true; break; }
}
if (!$spineOk) {
    $inZip->close();
    failJson(422, 'This EPUB has no readable content (its reading order is empty or points to missing files)');
}

// DRM: encrypted chapters cannot be read in a web reader. Only font obfuscation (IDPF, Adobe) on fonts is fine.
// Also record obfuscated font paths so their XORed headers are exempted from font magic-byte verification.
$obfuscatedFiles = [];
if (isset($seenNames['meta-inf/encryption.xml'])) {
    $encRaw = readZipEntryBounded($inZip, $seenNames['meta-inf/encryption.xml'], 1024 * 1024);
    $enc = is_string($encRaw) ? safeLoadXml(toUtf8($encRaw)) : false;
    $protected = false;
    if ($enc === false) {
        $protected = true; // unreadable encryption.xml: assume the worst
    } else {
        foreach ($enc->xpath('//*[local-name()="EncryptedData"]') ?: [] as $ed) {
            $algs = $ed->xpath('.//*[local-name()="EncryptionMethod"]/@Algorithm') ?: [];
            if (!$algs) { $protected = true; break; }
            foreach ($algs as $alg) {
                if (!in_array((string) $alg, ['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC'], true)) {
                    $protected = true;
                    break 2;
                }
            }
            foreach ($ed->xpath('.//*[local-name()="CipherReference"]/@URI') ?: [] as $uri) {
                $refKey = strtolower(normalizeZipPath(rawurldecode((string) $uri)));
                if ($refKey === '') continue;
                $refExt = strtolower(pathinfo($refKey, PATHINFO_EXTENSION));
                $refMt = $manifestTypes[$refKey] ?? '';
                $isFontRef = in_array($refExt, ['ttf', 'otf', 'woff', 'woff2'], true)
                    || strpos($refMt, 'font/') === 0
                    || (bool) preg_match('#^application/(?:x-font-|font-|vnd\.ms-opentype)#', $refMt);
                if (!$isFontRef) {
                    // Font-obfuscation algorithm applied to a non-font resource (e.g. a chapter): refuse as DRM.
                    $protected = true;
                    break 2;
                }
                $obfuscatedFiles[$refKey] = true;
            }
        }
    }
    if ($protected) {
        $inZip->close();
        failJson(422, 'This EPUB is protected by DRM: it cannot be read outside the application it was bought for');
    }
}

$safeBase = slugify((string) preg_replace('/\.epub$/i', '', $origName));
if (preg_match_all('/[a-zA-Z0-9]/', $safeBase) < 3) {
    // Nothing readable left from the file name (e.g. only Japanese characters without intl): use the title.
    $titleNode = $opf->xpath('/*[local-name()="package"]/*[local-name()="metadata"]/*[local-name()="title"]');
    $fromTitle = $titleNode ? slugify((string) $titleNode[0]) : '';
    $safeBase = preg_match_all('/[a-zA-Z0-9]/', $fromTitle) >= 3 ? $fromTitle : 'livre-' . date('Ymd-His');
}
// The final name is chosen after cleaning, at save time (see "Save" below): never over an existing book.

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

/** Files allowed under META-INF/ by the EPUB OCF specification. Anything else there is dropped. */
const BIBI_META_INF_ALLOWED = [
    'meta-inf/container.xml' => true,
    'meta-inf/encryption.xml' => true,
    'meta-inf/manifest.xml' => true,
    'meta-inf/metadata.xml' => true,
    'meta-inf/rights.xml' => true,
    'meta-inf/signatures.xml' => true,
    'meta-inf/com.apple.ibooks.display-options.xml' => true,
];

const BIBI_MARKUP_EXTENSIONS = ['xhtml', 'xht', 'html', 'htm', 'xml', 'svg', 'smil', 'mathml', 'mml'];
const BIBI_XML_MARKUP_EXTENSIONS = ['xhtml', 'xht', 'xml', 'svg', 'smil', 'mathml', 'mml'];
const BIBI_SCRIPT_EXTENSIONS = ['js', 'mjs', 'cjs', 'jsm'];

/**
 * Decides how an entry must be handled, from its declared media-type, its extension
 * AND its content: an extension or a media-type can lie, the bytes cannot.
 * Returns one of: 'opf', 'meta', 'markup-xml', 'markup-html', 'css', 'image', 'drop', 'binary'.
 */
function classifyEntry(string $norm, string $mediaType, string $data, string $opfPath): string {
    $lower = strtolower($norm);
    $ext = strtolower(pathinfo($norm, PATHINFO_EXTENSION));

    if (strpos($lower, 'meta-inf/') === 0) {
        return isset(BIBI_META_INF_ALLOWED[$lower]) ? 'meta' : 'drop';
    }
    if ($lower === strtolower($opfPath) || $mediaType === 'application/x-dtbncx+xml' || ($ext === 'ncx' && $mediaType === '')) {
        return 'opf';
    }
    if (in_array($ext, BIBI_SCRIPT_EXTENSIONS, true) || preg_match('#(?:java|ecma)script#', $mediaType)) {
        return 'drop';
    }
    $isCss = $mediaType === 'text/css' || $ext === 'css';
    $declaredHtml = $mediaType === 'text/html' || in_array($ext, ['html', 'htm'], true);
    $declaredXml = in_array($mediaType, ['application/xhtml+xml', 'image/svg+xml', 'application/xml', 'text/xml', 'application/smil+xml', 'application/mathml+xml'], true)
        || in_array($ext, BIBI_XML_MARKUP_EXTENSIONS, true);
    // Content sniffing: anything that starts like markup is treated as markup,
    // whatever its name or declared type (e.g. HTML hidden in "cover.png"),
    // so it cannot slip through unsanitized.
    // UTF-16 markup (optional BOM + UTF-16 whitespace + "<" followed by a tag/PI/comment char)
    // is detected without falsely catching binary files (e.g. obfuscated fonts) starting with \xFF\xFE or \x00<.
    $probe = substr($data, 0, 4096);
    $utf16 = (bool) preg_match('/^(?:\xFF\xFE)?(?:[\x20\x09\x0A\x0D\x0C]\x00)*<\x00[?!a-zA-Z]\x00/', $probe)
        || (bool) preg_match('/^(?:\xFE\xFF)?(?:\x00[\x20\x09\x0A\x0D\x0C])*\x00<\x00[?!a-zA-Z]/', $probe);
    $head = ltrim(substr($data, 0, 65536), "\xEF\xBB\xBF \t\r\n\f");
    $looksLikeMarkup = $utf16 || ($head !== '' && $head[0] === '<');
    if ($looksLikeMarkup && !$isCss) {
        return ($declaredHtml && !$declaredXml) ? 'markup-html' : 'markup-xml';
    }
    if ($declaredXml) return 'markup-xml';
    if ($declaredHtml) return 'markup-html';
    if ($isCss) return 'css';
    if (in_array($mediaType, ['image/png', 'image/jpeg', 'image/webp', 'image/gif'], true) || in_array($ext, ['jpg', 'jpeg', 'png', 'webp', 'gif'], true)) {
        return 'image';
    }
    return 'binary';
}

/**
 * Validates non-markup/non-image binary entries against an EPUB allowlist.
 * Returns null when allowed, or a human-readable drop reason when rejected.
 * Obfuscated fonts declared in META-INF/encryption.xml skip magic-byte checks (first 1024/1040 bytes are XORed).
 */
function checkAllowedBinary(string $norm, string $mediaType, string $data, bool $isObfuscated): ?string {
    $ext = strtolower(pathinfo($norm, PATHINFO_EXTENSION));
    $isFont = in_array($ext, ['ttf', 'otf', 'woff', 'woff2'], true)
        || strpos($mediaType, 'font/') === 0
        || (bool) preg_match('#^application/(?:x-font-|font-|vnd\.ms-opentype)#', $mediaType);
    if ($isFont) {
        if ($isObfuscated) return null;
        $sig = substr($data, 0, 4);
        $validFontSigs = ["\x00\x01\x00\x00", 'OTTO', 'wOFF', 'wOF2', 'true', 'typ1', 'ttcf'];
        return in_array($sig, $validFontSigs, true) ? null : 'police invalide (signature non reconnue)';
    }
    if (in_array($ext, ['mp3', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'wav', 'flac', 'mp4', 'm4v', 'webm', 'ogv', 'vtt'], true)
        || strpos($mediaType, 'audio/') === 0
        || strpos($mediaType, 'video/') === 0
        || $mediaType === 'text/vtt') {
        return null;
    }
    return 'type binaire non autorisé dans un EPUB';
}

/**
 * Strip only zero-width space & invisible formatting characters (U+200B, U+2060-U+206F, U+FEFF).
 * Preserves U+200C (ZWNJ), U+200D (ZWJ), U+200E/U+200F (LRM/RLM) and U+202A-U+202E
 * which are required for RTL scripts, Indic scripts, and multi-codepoint emojis.
 */
function stripStegoChars(string $raw): string {
    $text = toUtf8($raw);
    $out = preg_replace('/[\x{200B}\x{2060}-\x{206F}\x{FEFF}]/u', '', $text);
    // preg_replace() returns null on invalid UTF-8: never turn a file into an empty one.
    return is_string($out) ? $out : $text;
}

/**
 * Text files of an EPUB are not always UTF-8: EPUB 2 allows UTF-16, and older books use ISO-8859-1 or
 * Windows-1252. Converts to UTF-8 (from the byte order mark, the XML declaration, <meta charset> or
 * @charset; undeclared non-UTF-8 text is taken as Windows-1252) and relabels the declaration utf-8.
 * Without mbstring or iconv the text is returned unchanged.
 */
function toUtf8(string $raw): string {
    $b0 = $raw[0] ?? ''; $b1 = $raw[1] ?? ''; $b2 = $raw[2] ?? '';
    $from = '';
    if ($b0 === "\xEF" && $b1 === "\xBB" && $b2 === "\xBF") { $raw = substr($raw, 3); $from = 'UTF-8'; }
    elseif ($b0 === "\xFF" && $b1 === "\xFE") { $raw = substr($raw, 2); $from = 'UTF-16LE'; }
    elseif ($b0 === "\xFE" && $b1 === "\xFF") { $raw = substr($raw, 2); $from = 'UTF-16BE'; }
    elseif ($b0 === '<' && $b1 === "\x00") $from = 'UTF-16LE';
    elseif ($b0 === "\x00" && $b1 === '<') $from = 'UTF-16BE';
    else {
        $head = substr($raw, 0, 1024);
        if (preg_match('/^\s*<\?xml[^>]*?encoding\s*=\s*["\']([\w.:-]+)["\']/i', $head, $m)
            || preg_match('/<meta[^>]+charset\s*=\s*["\']?([\w.:-]+)/i', $head, $m)
            || preg_match('/^\s*@charset\s+["\']([\w.:-]+)["\']/i', $head, $m)) {
            $from = strtoupper($m[1]);
        }
        if ($from === '' || preg_match('/^UTF-?8$/', $from)) {
            if (preg_match('//u', $raw) === 1) return $raw; // valid UTF-8: nothing to do
            $from = 'WINDOWS-1252'; // undeclared legacy text (also covers ISO-8859-1)
        }
        if ($from === 'ISO-8859-1' || $from === 'LATIN1') $from = 'WINDOWS-1252'; // what browsers do too
    }
    if ($from === 'UTF-8') return $raw;
    $text = null;
    if (function_exists('mb_convert_encoding')) {
        try { $text = @mb_convert_encoding($raw, 'UTF-8', $from); } catch (\Throwable $e) { $text = null; }
    }
    if (!is_string($text) && function_exists('iconv')) {
        $text = @iconv($from, 'UTF-8//IGNORE', $raw);
    }
    if (!is_string($text) || $text === '') return $raw;
    logChange('texte converti en UTF-8 (était ' . $from . ')');
    $text = (string) preg_replace('/^(\s*<\?xml[^>]*?encoding\s*=\s*["\'])[\w.:-]+/i', '${1}utf-8', $text);
    $text = (string) preg_replace('/(<meta[^>]+charset\s*=\s*["\']?)[\w.:-]+/i', '${1}utf-8', $text);
    $text = (string) preg_replace('/^(\s*@charset\s+["\'])[\w.:-]+/i', '${1}UTF-8', $text);
    return $text;
}

/**
 * XHTML files often use HTML entities (&nbsp;, &eacute;) that XML does not know once the DOCTYPE is
 * removed: loading then fails and the file would be rewritten as HTML 4. They become numeric references.
 */
function htmlEntitiesToNumeric(string $s): string {
    return (string) preg_replace_callback('/&([A-Za-z][A-Za-z0-9]{1,31});/', function ($m) {
        if (in_array($m[1], ['amp', 'lt', 'gt', 'quot', 'apos'], true)) return $m[0];
        $decoded = html_entity_decode($m[0], ENT_QUOTES | ENT_HTML5, 'UTF-8');
        if ($decoded === $m[0]) return $m[0];
        $out = '';
        foreach (preg_split('//u', $decoded, -1, PREG_SPLIT_NO_EMPTY) ?: [] as $ch) {
            $out .= '&#x' . strtoupper(dechex(utf8Ord($ch))) . ';';
        }
        return $out !== '' ? $out : $m[0];
    }, $s);
}

function utf8Ord(string $ch): int {
    $c = array_values(unpack('C*', $ch));
    $n = count($c);
    if ($n === 1) return $c[0];
    if ($n === 2) return (($c[0] & 0x1F) << 6) | ($c[1] & 0x3F);
    if ($n === 3) return (($c[0] & 0x0F) << 12) | (($c[1] & 0x3F) << 6) | ($c[2] & 0x3F);
    return (($c[0] & 0x07) << 18) | (($c[1] & 0x3F) << 12) | (($c[2] & 0x3F) << 6) | ($c[3] & 0x3F);
}

function isDangerousUri(string $value, bool $allowSafeDataImage = false): bool {
    $v = trim(preg_replace('/[\x00-\x20]+/', '', $value));
    if ($v === '') return false;
    if (preg_match('/^(?:javascript|vbscript|file):/i', $v)) {
        return true;
    }
    if (preg_match('/^data:/i', $v)) {
        if ($allowSafeDataImage && preg_match('#^data:image/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=]+$#i', $v)) {
            return false;
        }
        return true;
    }
    return false;
}

function isExternalResourceUrl(string $value): bool {
    $v = trim((string) preg_replace('/[\x00-\x20\x7F]+/', '', $value));
    if ($v === '' || stripos($v, 'data:') === 0) return false;
    return (bool) preg_match('#^(?:[a-z][a-z0-9+.-]*:|[/\\\\]{2})#i', $v);
}

function isDangerousSrcset(string $srcset): bool {
    foreach (explode(',', $srcset) as $candidate) {
        $candidate = trim($candidate);
        if ($candidate === '') continue;
        $url = preg_split('/\s+/', $candidate)[0] ?? '';
        if (isDangerousUri($url, true) || isExternalResourceUrl($url)) return true;
    }
    return false;
}

/**
 * Brings CSS to a form the filters below can judge:
 * - comments are removed (a comment inside "url(" or after "@import" hid them), outside strings only, so a quote
 *   inside a comment cannot make the rest of the sheet look like a string;
 * - escapes that stand for a letter, digit, "-" or "_" are written out plainly ("@\69mport",
 *   "u\72l(", "url('\68 ttps://…')"), inside strings too: they mean the same character there.
 * Other escapes (quotes, symbols) are left as they are.
 */
function cssNormalize(string $css): string {
    $parts = preg_split('#("(?:[^"\\\\\n]|\\\\.)*"|\'(?:[^\'\\\\\n]|\\\\.)*\'|/\*.*?(?:\*/|$))#s', $css, -1, PREG_SPLIT_DELIM_CAPTURE);
    if (!is_array($parts)) return $css;
    $unescape = static function (string $part, bool $inString): string {
        if ($inString) {
            // CSS string line continuation: backslash + newline is removed by browsers ("ht\\\ntps://").
            $part = (string) preg_replace('/\\\\(?:\r\n|[\r\n\f])/', '', $part);
        }
        $allowed = $inString ? '/^[A-Za-z0-9_:\/-]$/' : '/^[A-Za-z0-9_-]$/';
        return (string) preg_replace_callback('/\\\\(?:([0-9a-fA-F]{1,6})\s?|([^\n0-9a-fA-F]))/', static function ($m) use ($allowed) {
            $ch = (isset($m[2]) && $m[2] !== '') ? $m[2] : (function_exists('mb_chr') ? (string) mb_chr((int) hexdec($m[1]), 'UTF-8') : '');
            return preg_match($allowed, $ch) ? $ch : $m[0];
        }, $part);
    };
    foreach ($parts as $i => $part) {
        if ($i % 2 === 1 && strpos($part, '/*') === 0) {
            $parts[$i] = ' ';
        } else {
            $parts[$i] = $unescape($part, $i % 2 === 1);
        }
    }
    return implode('', $parts);
}

// Something loaded from elsewhere: a scheme, or a host after two slashes or backslashes ("//h", "/\h",
// "\\h" all mean another site to a browser).
const BIBI_CSS_EXTERNAL_URL = '(?:https?:|[\/\\\\]{2}|javascript:|vbscript:|data:(?!image\/(?:png|jpe?g|gif|webp)))';

/** True when an inline style="" value could load something from outside or run code. */
function isDangerousCss(string $css): bool {
    $css = cssNormalize($css);
    return (bool) preg_match('/(?:expression\s*\(|javascript\s*:|@import|behavior\s*:|-moz-binding|url\s*\(\s*[\'"]?\s*' . BIBI_CSS_EXTERNAL_URL . '|image-set\s*\([^)]*(?:https?:|[\/\\\\]{2}))/i', $css);
}

function sanitizeCssContent(string $css): string {
    $css = stripStegoChars($css);
    $css = cssNormalize($css);
    $css = (string) preg_replace('/@import\b[^;]*;?/i', '', $css); // also "@import'x.css'" with no space
    $css = (string) preg_replace('/expression\s*\([^)]*\)/i', '', $css);
    $css = (string) preg_replace('/(?:behavior|-moz-binding)\s*:[^;}]*;?/i', '', $css);
    $css = (string) preg_replace('/url\s*\(\s*[\'"]?\s*' . BIBI_CSS_EXTERNAL_URL . '[^)]*\)/i', 'none', $css);
    $css = (string) preg_replace('/(?:-webkit-)?image-set\s*\([^)]*(?:https?:|[\/\\\\]{2})[^)]*\)/i', 'none', $css);
    return $css;
}

/** Reads one entry, by index or name, without ever holding more than $maxBytes (the zip header can lie). */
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

// Far beyond any real book (browsers stop at 512 levels), and keeps PHP's own recursion safe:
// LIBXML_PARSEHUGE lifts libxml's nesting limit.
const BIBI_MAX_DOM_DEPTH = 10000;

function sanitizeDomTree(DOMNode $node, bool $htmlMode = false, int $depth = 0): void {
    if ($depth > BIBI_MAX_DOM_DEPTH) throw new RuntimeException('nesting too deep');
    static $blockedTags = [
        'script' => true, 'iframe' => true, 'frame' => true, 'frameset' => true,
        'object' => true, 'embed' => true, 'applet' => true, 'base' => true,
        'form' => true, 'input' => true, 'button' => true, 'textarea' => true,
        'select' => true, 'foreignobject' => true, 'animate' => true, 'set' => true,
        'animatemotion' => true, 'animatetransform' => true, 'handler' => true,
        // Elements whose content browsers parse differently from libxml
        // (raw text / foreign content): classic mutation-XSS vectors.
        'noscript' => true, 'template' => true, 'noembed' => true, 'noframes' => true,
        'xmp' => true, 'plaintext' => true, 'listing' => true, 'portal' => true,
    ];
    // MathML is legitimate in EPUB 3 (XHTML), but in HTML serialization it is a
    // known mutation-XSS vector (<math><mtext><table><mglyph><style>...).
    static $htmlOnlyBlockedTags = ['math' => true];
    // Raw-text elements kept: their text must never contain "<", otherwise a browser
    // parsing the HTML serialization (e.g. <svg><style>) could see new tags in it.
    static $rawTextTags = ['style' => true, 'title' => true];
    static $uriAttrs = [
        'href' => false, 'xlink:href' => false, 'src' => true, 'poster' => true,
        'action' => false, 'formaction' => false, 'background' => true, 'data' => false,
    ];

    $toRemove = [];
    for ($child = $node->firstChild; $child !== null; $child = $child->nextSibling) {
        // Comments, and processing instructions: an xml-stylesheet PI of type text/xsl
        // would let an XSLT generate scripts after sanitization.
        if ($child instanceof DOMComment || $child instanceof DOMProcessingInstruction) {
            logChange($child instanceof DOMComment ? 'commentaire' : 'instruction <?…?>');
            $toRemove[] = $child;
            continue;
        }
        if ($child instanceof DOMCdataSection) {
            // <![CDATA[ x> <img onerror=…> ]]> is text for libxml, but a real <img> for an HTML parser.
            logChange('section CDATA (convertie en texte)');
            $toRemove[] = [$child, $child->ownerDocument->createTextNode($child->data)];
            continue;
        }
        if ($child instanceof DOMElement) {
            $tag = strtolower($child->localName ?? $child->tagName);
            if (($colon = strrpos($tag, ':')) !== false) $tag = substr($tag, $colon + 1); // HTML parser keeps "s:script"
            // Attribute names compared in lower case: in XML "HTTP-EQUIV" is another name than "http-equiv",
            // but the browser reads the chapter as HTML, where it is the same.
            $attrLc = [];
            $attrDup = [];
            foreach ($child->attributes ?? [] as $a) {
                $ln = strtolower((string) ($a->localName ?? $a->nodeName));
                if (($c = strrpos($ln, ':')) !== false) $ln = substr($ln, $c + 1);
                if (!isset($attrLc[$ln])) $attrLc[$ln] = (string) $a->nodeValue;
                else $attrDup[$ln] = true;
            }
            if (isset($blockedTags[$tag]) || ($htmlMode && isset($htmlOnlyBlockedTags[$tag]))) {
                logChange('<' . $tag . '>');
                $toRemove[] = $child;
                continue;
            }
            if ($tag === 'meta' && isset($attrLc['http-equiv'])) {
                logChange('<meta http-equiv>');
                $toRemove[] = $child;
                continue;
            }
            if ($tag === 'link') {
                $rel = strtolower(trim($attrLc['rel'] ?? ''));
                $href = trim($attrLc['href'] ?? '');
                if (!empty($attrDup['rel']) || !empty($attrDup['href']) || $rel !== 'stylesheet' || $href === '' || preg_match('#^(?:[a-z][a-z0-9+.-]*:|[/\\\\]{2})#i', $href)) {
                    logChange('<link' . ($rel !== '' ? ' rel=' . $rel : '') . '>');
                    $toRemove[] = $child;
                    continue;
                }
            }
            if (isset($rawTextTags[$tag])) {
                $text = (string) $child->textContent;
                if ($tag === 'style') $text = sanitizeCssContent($text);
                $child->textContent = str_replace('<', '', $text);
                // No "continue" here: the attributes of <style> / <title> (onload=…) are checked below too.
            }
            if ($child->hasAttributes()) {
                static $externalHrefTags = ['use' => true, 'image' => true, 'feimage' => true];
                static $mediaSrcAttrs = ['src' => true, 'poster' => true, 'background' => true];
                static $svgUrlAttrs = [
                    'fill' => true, 'stroke' => true, 'filter' => true, 'clip-path' => true,
                    'mask' => true, 'marker-start' => true, 'marker-mid' => true, 'marker-end' => true, 'cursor' => true,
                ];
                $attrsToRemove = [];
                foreach ($child->attributes as $attr) {
                    $aname = strtolower($attr->nodeName);
                    // Judge by the local name, not the written prefix: xl:href or x:href bound to the
                    // XLink namespace is the same link as xlink:href.
                    $local = strtolower((string) ($attr->localName ?? $aname));
                    if (($colon = strrpos($local, ':')) !== false) $local = substr($local, $colon + 1);
                    $uriKey = isset($uriAttrs[$aname]) ? $aname : $local;
                    $aval = (string) $attr->nodeValue;
                    if (strpos($aname, 'on') === 0 || strpos($local, 'on') === 0) {
                        $attrsToRemove[] = $attr;
                    } elseif ($local === 'ping') {
                        $attrsToRemove[] = $attr;
                    } elseif (isset($uriAttrs[$uriKey]) && isDangerousUri($aval, $uriAttrs[$uriKey])) {
                        $attrsToRemove[] = $attr;
                    } elseif (isset($mediaSrcAttrs[$local]) && isExternalResourceUrl($aval)) {
                        // Auto-loaded external media (tracking pixel / remote asset): strip (clickable <a href> stays allowed).
                        $attrsToRemove[] = $attr;
                    } elseif ($local === 'srcset' && isDangerousSrcset($aval)) {
                        $attrsToRemove[] = $attr;
                    } elseif (isset($externalHrefTags[$tag]) && $local === 'href' && isExternalResourceUrl($aval)) {
                        logChange('<' . $tag . '> lien externe');
                        $attrsToRemove[] = $attr;
                    } elseif ($local === 'style' && isDangerousCss($aval)) {
                        $attrsToRemove[] = $attr;
                    } elseif (isset($svgUrlAttrs[$local]) && stripos($aval, 'url') !== false && isDangerousCss($local . ':' . $aval)) {
                        $attrsToRemove[] = $attr;
                    }
                }
                foreach ($attrsToRemove as $rmAttr) {
                    logChange('attribut ' . strtolower($rmAttr->nodeName));
                    $child->removeAttributeNode($rmAttr);
                }
            }
            sanitizeDomTree($child, $htmlMode, $depth + 1);
        }
    }
    foreach ($toRemove as $rm) {
        if (is_array($rm)) { // [node, replacement]
            if ($rm[0]->parentNode) $rm[0]->parentNode->replaceChild($rm[1], $rm[0]);
        } elseif ($rm->parentNode) {
            $rm->parentNode->removeChild($rm);
        }
    }
}

/**
 * Returns the sanitized markup, or null when it cannot be sanitized (fail closed:
 * the caller must reject the file rather than keep it as is).
 */
function sanitizeMarkupContent(string $raw, bool $isXml, bool $allowHtmlFallback = true): ?string {
    $raw = stripStegoChars($raw);
    if (trim($raw) === '') {
        return '';
    }
    if (!class_exists('DOMDocument')) {
        return null;
    }
    // Strip DOCTYPE / ENTITY declarations before DOM loading
    $cleanInput = (string) preg_replace('/<!DOCTYPE[^>\[]*(\[[\s\S]*?\])?\s*>/i', '', $raw);
    // Anything left of a declaration (an internal subset the pattern could not remove whole) is refused.
    if (preg_match('/<!(?:ENTITY|DOCTYPE|ATTLIST|ELEMENT|NOTATION)\b/i', $cleanInput)) {
        return null;
    }

    $prev = libxml_use_internal_errors(true);
    $dom = new DOMDocument();
    $dom->resolveExternals = false;
    $dom->substituteEntities = false;

    $loaded = false;
    if ($isXml) {
        $cleanInput = htmlEntitiesToNumeric($cleanInput);
        $loaded = @$dom->loadXML($cleanInput, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING | LIBXML_PARSEHUGE);
    }
    if (!$loaded && !$allowHtmlFallback) {
        // Not a chapter (SVG picture, SMIL, XML side file): rewriting it as an HTML page would only
        // produce a broken file under its old type. The caller leaves it out.
        libxml_clear_errors();
        libxml_use_internal_errors($prev);
        return null;
    }
    if (!$loaded) {
        $loaded = @$dom->loadHTML('<?xml encoding="utf-8" ?>' . $cleanInput, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING | LIBXML_PARSEHUGE);
        $isXml = false;
        // The HTML parser silently drops what it cannot place (e.g. beyond its nesting limit):
        // refuse rather than publish a chapter that lost its text.
        if ($loaded) {
            $before = strlen(trim((string) preg_replace('/\s+/', ' ', html_entity_decode(strip_tags((string) preg_replace('/<(script|style)\b.*?<\/\1>/is', '', $cleanInput)), ENT_QUOTES | ENT_HTML5, 'UTF-8'))));
            $after = strlen(trim((string) preg_replace('/\s+/', ' ', (string) $dom->textContent)));
            if ($before >= 20 && $after < $before * 0.5) $loaded = false;
        }
    }
    libxml_clear_errors();
    libxml_use_internal_errors($prev);

    if (!$loaded) {
        return null;
    }

    try {
        sanitizeDomTree($dom, !$isXml);
    } catch (RuntimeException $e) {
        return null; // nested deeper than BIBI_MAX_DOM_DEPTH
    }
    // Serializing the root element, not the document: DOMDocument::saveXML() of a whole large
    // document is quadratic (19 MB took 30 s, against 0.06 s this way).
    $root = $dom->documentElement;
    if (!$root) return null; // the whole document was a blocked element (e.g. only <script>)
    if ($isXml) {
        $out = $root ? "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n" . $dom->saveXML($root) . "\n" : $dom->saveXML();
    } else {
        $out = $root ? "<!DOCTYPE html>\n" . $dom->saveHTML($root) . "\n" : $dom->saveHTML();
        if (is_string($out)) {
            $out = str_replace('<?xml encoding="utf-8" ?>', '', $out);
        }
    }
    return is_string($out) && $out !== '' ? $out : null;
}

/**
 * OPF, NCX and META-INF files: their own vocabularies are kept intact, but any
 * XHTML / SVG / MathML element (never legitimate there, potentially scriptable when
 * the file is rendered), event attribute, comment or processing instruction is removed.
 * Returns null when the file is not well-formed XML (fail closed).
 */
function sanitizeStructuralXml(string $raw): ?string {
    $raw = stripStegoChars($raw);
    if (trim($raw) === '') return '';
    if (preg_match('/<!(?:DOCTYPE|ENTITY)\b/i', $raw)) {
        $raw = (string) preg_replace('/<!DOCTYPE[^>\[]*(\[[\s\S]*?\])?\s*>/i', '', $raw);
        if (preg_match('/<!ENTITY\b/i', $raw)) return null;
    }
    $prev = libxml_use_internal_errors(true);
    $dom = new DOMDocument();
    $dom->resolveExternals = false;
    $dom->substituteEntities = false;
    $loaded = @$dom->loadXML($raw, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING | LIBXML_PARSEHUGE);
    libxml_clear_errors();
    libxml_use_internal_errors($prev);
    if (!$loaded) return null;

    static $foreignNs = [
        'http://www.w3.org/1999/xhtml' => true,
        'http://www.w3.org/2000/svg' => true,
        'http://www.w3.org/1998/Math/MathML' => true,
    ];
    $xpath = new DOMXPath($dom);
    $toRemove = [];
    foreach ($xpath->query('//comment() | //processing-instruction()') as $n) {
        logChange($n instanceof DOMComment ? 'commentaire' : 'instruction <?…?>');
        $toRemove[] = $n;
    }
    foreach ($xpath->query('//text()') as $n) {
        if ($n instanceof DOMCdataSection) { // same reason as in sanitizeDomTree()
            logChange('section CDATA (convertie en texte)');
            $toRemove[] = [$n, $dom->createTextNode($n->data)];
        }
    }
    static $blockedNames = ['script' => true, 'iframe' => true, 'object' => true, 'embed' => true, 'style' => true, 'link' => true, 'meta' => true, 'base' => true];
    foreach ($xpath->query('//*') as $el) {
        $ln = strtolower((string) $el->localName);
        if ($el !== $dom->documentElement && (($el->namespaceURI !== null && isset($foreignNs[$el->namespaceURI]))
            || (isset($blockedNames[$ln]) && ($el->namespaceURI === null || $el->namespaceURI === '')))) { // OPF / NCX <meta>, <link> have a namespace
            logChange('<' . $el->localName . '> (HTML/SVG dans un fichier de structure)');
            $toRemove[] = $el;
            continue;
        }
        $attrs = [];
        foreach ($el->attributes as $attr) {
            $al = strtolower((string) ($attr->localName ?? $attr->nodeName));
            if (stripos($attr->nodeName, 'on') === 0 || strpos($al, 'on') === 0) $attrs[] = $attr;
            // <content src="javascript:…"> in toc.ncx becomes a link of the table of contents.
            elseif (in_array($al, ['src', 'href'], true) && isDangerousUri((string) $attr->nodeValue)) $attrs[] = $attr;
        }
        foreach ($attrs as $a) { logChange('attribut ' . strtolower($a->nodeName)); $el->removeAttributeNode($a); }
    }
    foreach ($toRemove as $n) {
        if (is_array($n)) { if ($n[0]->parentNode) $n[0]->parentNode->replaceChild($n[1], $n[0]); }
        elseif ($n->parentNode) $n->parentNode->removeChild($n);
    }
    $out = $dom->documentElement ? "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n" . $dom->saveXML($dom->documentElement) . "\n" : $dom->saveXML();
    return is_string($out) && $out !== '' ? $out : null;
}

/**
 * Re-encodes PNG / JPEG / WebP pictures (removes metadata and anything hidden after the image data).
 * Returns null when the bytes are not a valid picture, exceed pixel-flood bounds (> 16 MP or > 8000 px),
 * or cannot be decoded/re-encoded: the caller drops the entry rather than forwarding an image bomb.
 * Animated GIFs within the pixel-flood bounds are kept as is to preserve animation.
 */
function reencodeImage(string $raw): ?string {
    if (!function_exists('getimagesizefromstring')) {
        return null;
    }
    $meta = @getimagesizefromstring($raw);
    if (!is_array($meta) || empty($meta[0]) || empty($meta[1])
        || strpos((string) ($meta['mime'] ?? ''), 'image/') !== 0) { // not SWF and the like either
        return null;
    }
    $w = (int) $meta[0];
    $h = (int) $meta[1];
    // Pixel flood: checked before GIF passthrough or GD decode so an image bomb never reaches readers' browsers.
    if ($w <= 0 || $h <= 0 || $w > 8000 || $h > 8000 || ($w * $h) > 16000000) {
        return null;
    }
    $type = (int) ($meta[2] ?? 0);
    if ($type === IMAGETYPE_GIF) {
        return $raw; // keep animated GIFs intact once dimensions are verified safe
    }
    $ext = [IMAGETYPE_PNG => 'png', IMAGETYPE_JPEG => 'jpg', IMAGETYPE_WEBP => 'webp'][$type] ?? '';
    if ($ext === '') return null;
    if (!function_exists('imagecreatefromstring')) {
        logChange('GD absent : image conservée sans réencodage');
        return $raw;
    }
    $img = @imagecreatefromstring($raw);
    if ($img === false) return null;

    ob_start();
    $ok = false;
    if ($ext === 'png' && function_exists('imagepng')) {
        imagealphablending($img, false);
        imagesavealpha($img, true);
        $ok = @imagepng($img, null, 9);
    } elseif (($ext === 'jpg' || $ext === 'jpeg') && function_exists('imagejpeg')) {
        $ok = @imagejpeg($img, null, 82);
    } elseif ($ext === 'webp' && function_exists('imagewebp')) {
        imagealphablending($img, false);
        imagesavealpha($img, true);
        $ok = @imagewebp($img, null, 82);
    }
    $out = ob_get_clean();
    freeImage($img);
    return ($ok && is_string($out) && strlen($out) > 0) ? $out : null;
}

// Built next to the bookshelf under a hidden name (ignored by bookshelf.php): the final move is then
// an atomic rename on the same disk, so the library never lists a half-written book.
$tmpOut = @tempnam($bookshelfDir, '.tmp_');
$GLOBALS['bibiTmpOut'] = $tmpOut;
if ($tmpOut === false) {
    $inZip->close();
    failJson(500, 'Cannot create temporary archive');
}

$outZip = new ZipArchive();
if ($outZip->open($tmpOut, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
    $inZip->close();
    @unlink($tmpOut);
    failJson(500, 'Cannot create output archive');
}

// Always write mimetype first, uncompressed per EPUB specification
$outZip->addFromString('mimetype', 'application/epub+zip');
if (method_exists($outZip, 'setCompressionName')) {
    $outZip->setCompressionName('mimetype', ZipArchive::CM_STORE);
}

$strippedFiles = 0;
$reencodedImages = 0;
$totalUncompressed = 0;

for ($i = 0; $i < $inZip->numFiles; $i++) {
    $name = $inZip->getNameIndex($i);
    if (!is_string($name) || substr($name, -1) === '/') continue;

    $norm = normalizeZipPath($name); // "./OEBPS//ch1.xhtml" is the manifest's "OEBPS/ch1.xhtml"
    if ($norm === '' || strtolower($norm) === 'mimetype') continue;

    $isMetaInf = stripos($norm, 'META-INF/') === 0;
    if ($isMetaInf ? !isset(BIBI_META_INF_ALLOWED[strtolower($norm)]) : empty($allowedManifest[strtolower($norm)])) {
        logDroppedFile($norm, $isMetaInf ? 'fichier META-INF non standard' : 'absent du manifeste OPF : inutile à la lecture');
        $strippedFiles++;
        continue;
    }
    $GLOBALS['bibiLog']['entry'] = $norm;

    $stat = $inZip->statIndex($i);
    $entrySize = is_array($stat) ? (int) ($stat['size'] ?? 0) : 0;
    if ($entrySize < 0 || $entrySize > BIBI_MAX_ENTRY_UNCOMPRESSED) {
        $inZip->close();
        $outZip->close();
        @unlink($tmpOut);
        failJson(413, 'EPUB entry exceeds uncompressed size limit');
    }

    $remaining = BIBI_MAX_TOTAL_UNCOMPRESSED - $totalUncompressed;
    $readCap = min(BIBI_MAX_ENTRY_UNCOMPRESSED, $remaining);
    $data = readZipEntryBounded($inZip, $i, $readCap); // by index: names were checked unique above
    if ($data === null) {
        $inZip->close();
        $outZip->close();
        @unlink($tmpOut);
        failJson(413, 'EPUB entry unreadable or exceeds uncompressed size limit');
    }
    $totalUncompressed += strlen($data);
    if ($totalUncompressed > BIBI_MAX_TOTAL_UNCOMPRESSED) {
        $inZip->close();
        $outZip->close();
        @unlink($tmpOut);
        failJson(413, 'EPUB exceeds total uncompressed size limit');
    }

    $kind = classifyEntry($norm, $manifestTypes[strtolower($norm)] ?? '', $data, $opfPath);
    $clean = $data;
    switch ($kind) {
        case 'drop':
            logDroppedFile($norm, 'script ou fichier interdit');
            $strippedFiles++;
            continue 2;
        case 'opf':
        case 'meta':
            $clean = sanitizeStructuralXml($data);
            break;
        case 'markup-xml':
        case 'markup-html':
            $isChapter = in_array(strtolower(pathinfo($norm, PATHINFO_EXTENSION)), ['xhtml', 'xht', 'html', 'htm'], true);
            $clean = sanitizeMarkupContent($data, $kind === 'markup-xml', $isChapter);
            if ($clean === null && !$isChapter) {
                // A malformed picture (SVG) or side file: leave it out rather than refuse the whole book.
                logDroppedFile($norm, 'balisage illisible ou impossible à nettoyer');
                $strippedFiles++;
                continue 2;
            }
            break;
        case 'css':
            $clean = sanitizeCssContent($data);
            if ($clean !== $data) logChange('CSS nettoyé (import, url externe ou expression)');
            break;
        case 'image':
            $clean = reencodeImage($data);
            if ($clean === null) {
                // Not a valid image, corrupt, or exceeds pixel-flood bounds (> 16 MP / > 8000 px): never forward it.
                logDroppedFile($norm, 'image invalide, corrompue ou trop grande (> 16 MP)');
                $strippedFiles++;
                continue 2;
            }
            if ($clean !== $data) $reencodedImages++;
            break;
        case 'binary':
            $lowerNorm = strtolower($norm);
            $binDrop = checkAllowedBinary($norm, $manifestTypes[$lowerNorm] ?? '', $data, !empty($obfuscatedFiles[$lowerNorm]));
            if ($binDrop !== null) {
                logDroppedFile($norm, $binDrop);
                $strippedFiles++;
                continue 2;
            }
            break;
    }
    if ($clean === null) {
        // Fail closed: a file that cannot be sanitized rejects the whole book.
        $inZip->close();
        $outZip->close();
        @unlink($tmpOut);
        failJson(422, 'Cannot clean this file of the EPUB (malformed or too deeply nested): ' . substr($norm, 0, 200));
    }
    $data = $clean;

    $outZip->addFromString($norm, $data);
    if (method_exists($outZip, 'setCompressionName')) {
        $outZip->setCompressionName($norm, ZipArchive::CM_DEFLATE, 9);
    }
}

$inZip->close();
if (!$outZip->close()) {
    @unlink($tmpOut);
    failJson(500, 'Failed to finalize sanitized EPUB');
}

// Save. The name is reserved with fopen('x'), which fails if the file exists: two imports of books
// with the same name, even at the same moment, never overwrite each other or an existing book.
$hiddenTmp = $tmpOut;
$destName = '';
$destPath = '';
$suffix = substr((string) sha1_file($tmpIn), 0, 6);
for ($try = 0; $try < 20 && $destName === ''; $try++) {
    $candidate = $safeBase . ($try === 0 ? '' : '-' . ($try === 1 ? $suffix : $suffix . '-' . $try)) . '.epub';
    $path = $bookshelfDir . DIRECTORY_SEPARATOR . $candidate;
    $fh = @fopen($path, 'x');
    if ($fh) { fclose($fh); $destName = $candidate; $destPath = $path; }
}
if ($destName === '' || !@rename($hiddenTmp, $destPath)) {
    @unlink($hiddenTmp);
    if ($destPath !== '' && (int) @filesize($destPath) === 0) @unlink($destPath);
    failJson(500, 'Failed to save sanitized EPUB to bookshelf');
}

@chmod($destPath, 0644);
$newSize = (int) (@filesize($destPath) ?: $origSize);

writeImportLog(
    'IMPORTÉ  ' . $destName . ($origName !== $destName ? '  (envoyé sous « ' . $origName . ' »)' : ''),
    [
        'taille : ' . number_format($origSize, 0, ',', ' ') . ' → ' . number_format($newSize, 0, ',', ' ') . ' octets',
        'images recompressées : ' . $reencodedImages . ' ; fichiers retirés : ' . $strippedFiles,
    ]
);

echo json_encode([
    'ok' => true,
    'book' => $destName,
    'originalSize' => $origSize,
    'compressedSize' => $newSize,
    'strippedFiles' => $strippedFiles,
    'reencodedImages' => $reencodedImages,
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

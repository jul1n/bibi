<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
@ini_set('display_errors', '0'); // a PHP error page would reveal server paths and break the JSON answer
@set_time_limit(120);             // large books: allowed where the host permits it
$GLOBALS['bibiTmpOut'] = null;     // archive being built (bibi/logs/import-XXXX)
$GLOBALS['bibiTmpEntries'] = null; // its cleaned entries, one file each (bibi/logs/import-XXXX.d/)

/** Removes the cleaned entry files and, unless $archiveToo is false, the archive being built. */
function removeImportTemp(bool $archiveToo = true): void {
    $dir = $GLOBALS['bibiTmpEntries'] ?? null;
    if (is_string($dir) && is_dir($dir)) {
        foreach (scandir($dir) ?: [] as $f) {
            if ($f !== '.' && $f !== '..') @unlink($dir . DIRECTORY_SEPARATOR . $f);
        }
        @rmdir($dir);
    }
    $GLOBALS['bibiTmpEntries'] = null;
    if ($archiveToo && !empty($GLOBALS['bibiTmpOut']) && is_file($GLOBALS['bibiTmpOut'])) @unlink($GLOBALS['bibiTmpOut']);
}

register_shutdown_function(static function (): void {
    $err = error_get_last();
    if (!$err || !in_array($err['type'], [E_ERROR, E_CORE_ERROR, E_COMPILE_ERROR, E_RECOVERABLE_ERROR], true)) return;
    // The half-built archive would otherwise be written out by ZipArchive's destructor, after this function.
    $zip = $GLOBALS['outZip'] ?? null;
    if ($zip instanceof ZipArchive) { @$zip->unchangeAll(); @$zip->close(); }
    removeImportTemp();
    $what = stripos((string) $err['message'], 'memory') !== false ? 'memory' : (stripos((string) $err['message'], 'execution time') !== false ? 'time' : 'error');
    $msg = $what === 'memory' ? 'EPUB too large to clean on this server (memory limit)'
        : ($what === 'time' ? 'EPUB too long to clean on this server (time limit)' : 'Server error while cleaning the EPUB');
    if (function_exists('writeImportLog')) @writeImportLog('REFUSÉ   ' . ($GLOBALS['bibiLog']['source'] ?? '') . ' : ' . $msg . (!empty($GLOBALS['bibiLog']['entry']) ? ' (fichier ' . $GLOBALS['bibiLog']['entry'] . ')' : ''));
    if (!headers_sent()) { http_response_code(500); header('Content-Type: application/json; charset=utf-8'); }
    echo json_encode(['ok' => false, 'error' => $msg], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
});

require_once __DIR__ . '/bibi-common.php';

const BIBI_MAX_UPLOAD_BYTES = 10485760;        // 10 MiB (keep in step with .user.ini / .htaccess and bibi-enhancements.js)
const BIBI_MAX_ZIP_ENTRIES = 5000;
const BIBI_MAX_ENTRY_UNCOMPRESSED = 20971520;  // 20 MiB
const BIBI_MAX_TOTAL_UNCOMPRESSED = 157286400; // 150 MiB

// ---- Import log -----------------------------------------------------------------------------
// bibi/logs/import.log (web access denied by logs/.htaccess): one readable entry per import,
// accepted or refused once authenticated, with everything the cleaning removed and why.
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

$GLOBALS['bibiRemoved'] = []; // content of the book left out: file names, returned to the person importing

/**
 * Policy when a file of the book cannot be cleaned. It is never kept as sent, and never removed in silence:
 * - a page (reading order) or the table of contents: the whole book is refused;
 * - anything else (picture, font, sound...): the file is removed, its declarations with it (pruneOpf()),
 *   and its name is returned to the page, which shows it before opening the book.
 */
function removeBookFile(string $norm, string $reason): void {
    if (isset($GLOBALS['essentialFiles'][strtolower($norm)])) {
        abortImport(422, 'A page of this EPUB cannot be cleaned (' . substr($norm, 0, 200) . ')');
    }
    logDroppedFile($norm, $reason);
    $GLOBALS['bibiRemoved'][strtolower($norm)] = $norm;
    $GLOBALS['strippedFiles']++;
}

function writeImportLog(string $headline, array $details = [], bool $force = false): void {
    if (!$GLOBALS['bibiLog']['active'] && !$force) return;
    $extra = [];
    foreach ($details as $d) $extra[] = $d;
    foreach ($GLOBALS['bibiLog']['files'] as [$name, $reason]) {
        $extra[] = 'fichier retiré : ' . $name . ' (' . $reason . ')';
    }
    foreach ($GLOBALS['bibiLog']['changes'] as $entry => $counts) {
        $parts = [];
        foreach ($counts as $what => $n) $parts[] = $what . ($n > 1 ? ' ×' . $n : '');
        $extra[] = (string) $entry . ' : ' . implode(', ', $parts);
    }
    bibiAppendAuditLog($headline, $extra);
}

function failJson(int $status, string $error): void {
    writeImportLog('REFUSÉ   ' . $GLOBALS['bibiLog']['source'] . ' : ' . $error);
    http_response_code($status);
    echo json_encode(['ok' => false, 'error' => $error], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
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
bibiStartSession();
$expectedCsrf = $_SESSION['bibi_csrf_token'] ?? '';
$providedCsrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($_POST['csrf_token'] ?? '');
if (!is_string($expectedCsrf) || $expectedCsrf === '' || !is_string($providedCsrf) || !hash_equals($expectedCsrf, $providedCsrf)) {
    // Not counted as a failed attempt: only a holder of the right token gets this far (expired session).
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
// Nor the pictures without GD: they would have to be kept as sent (anything hidden after the image data included).
if (!function_exists('imagecreatefromstring') || !function_exists('getimagesizefromstring')) {
    failJson(500, 'GD extension unavailable: cannot clean the pictures of the EPUB (enable the PHP "gd" extension)');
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
/** Path in the archive (lower-cased) of a file that the OPF, in folder $opfDir, calls $href. */
function opfHrefToKey(string $href, string $opfDir): string {
    // rawurldecode, not urldecode: "+" is a literal plus in a path ("ch1+2.xhtml"), not a space.
    $href = rawurldecode((string) preg_replace('/[?#].*$/', '', $href));
    return strtolower(normalizeZipPath(($opfDir === '.' || $opfDir === '') ? $href : $opfDir . '/' . $href));
}

$manifestById = []; // item id => lower-cased path
$essentialFiles = []; // pages and table of contents: the book is refused when one of them cannot be cleaned
$opfDir = dirname($opfPath);
foreach ($manifestItems as $item) {
    $key = opfHrefToKey((string) $item['href'], $opfDir);
    $allowedManifest[$key] = true;
    // "text/css; charset=utf-8" is still text/css.
    $manifestTypes[$key] = strtolower(trim(explode(';', (string) $item['media-type'])[0]));
    $id = (string) $item['id'];
    if ($id !== '') $manifestById[$id] = $key;
    if (in_array('nav', preg_split('/\s+/', (string) $item['properties']) ?: [], true)) $essentialFiles[$key] = true;
}

// A book needs at least one reading-order entry pointing to a file that exists:
// otherwise it would be stored, then fail to open for every reader.
$spineOk = false;
foreach ($opf->xpath('/*[local-name()="package"]/*[local-name()="spine"]/*[local-name()="itemref"]') ?: [] as $ref) {
    $key = $manifestById[(string) $ref['idref']] ?? null;
    if ($key !== null && isset($seenNames[$key])) { $spineOk = true; $essentialFiles[$key] = true; }
}
if (!$spineOk) {
    $inZip->close();
    failJson(422, 'This EPUB has no readable content (its reading order is empty or points to missing files)');
}

// Identifiers of the book: one of them is the key of obfuscated fonts (checked below).
$bookIdentifiers = [];
foreach ($opf->xpath('/*[local-name()="package"]/*[local-name()="metadata"]/*[local-name()="identifier"]') ?: [] as $idNode) {
    $bookIdentifiers[] = (string) $idNode;
}

// DRM: encrypted chapters cannot be read in a web reader. Only font obfuscation (IDPF, Adobe) on fonts is fine.
// Also record which fonts are obfuscated, and how: their signature can only be read once de-obfuscated.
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
                $obfuscatedFiles[$refKey] = (string) $algs[0];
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
 * Returns one of: 'opf', 'meta', 'markup-xml', 'markup-html', 'css', 'image', 'drop' (script), 'mismatch', 'binary'.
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
    // A style sheet may only start with "<" for the old "<!--" that hid CSS from ancient browsers.
    // Anything else declared CSS but written as markup is cleaned as markup, not let through as CSS.
    if ($looksLikeMarkup && (!$isCss || $utf16 || strncmp($head, '<!--', 4) !== 0)) {
        // Sound, video or a font written as markup is neither: dropped, not kept as an HTML page named "x.mp3".
        if (preg_match('#^(?:audio|video|font)/|^application/(?:font-|x-font-|vnd\.ms-opentype)#', $mediaType)
            || in_array($ext, ['mp3', 'm4a', 'mp4', 'm4v', 'aac', 'ogg', 'oga', 'ogv', 'opus', 'webm', 'wav', 'flac', 'ttf', 'otf', 'woff', 'woff2'], true)) {
            return 'mismatch';
        }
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
 * Keys a font obfuscated by $algorithm can have been XORed with, one per identifier of the book:
 * IDPF (EPUB 3): SHA-1 of the identifier without white space, over the first 1040 bytes;
 * Adobe: the 16 bytes of the identifier's UUID, over the first 1024 bytes.
 * Only the signature (first 4 bytes) is checked here, so the length each method covers does not matter.
 * @return string[]
 */
function fontObfuscationKeys(string $algorithm, array $identifiers): array {
    $keys = [];
    foreach ($identifiers as $id) {
        if ($algorithm === 'http://www.idpf.org/2008/embedding') {
            $keys[] = sha1(str_replace(["\x20", "\x09", "\x0D", "\x0A"], '', $id), true);
        } else {
            $hex = preg_replace('/[^0-9a-f]/i', '', preg_replace('/^\s*urn:uuid:/i', '', $id));
            if (strlen((string) $hex) === 32) $keys[] = (string) hex2bin($hex);
        }
    }
    return $keys;
}

/** First bytes of a font once de-obfuscated with $key (only the signature is needed). */
function deobfuscatedHead(string $data, string $key, int $bytes = 4): string {
    $out = '';
    $k = strlen($key);
    for ($i = 0, $n = min($bytes, strlen($data)); $i < $n; $i++) $out .= $data[$i] ^ $key[$i % $k];
    return $out;
}

/**
 * Signature check of sound, video, subtitles and fonts: the first bytes must be those of a format allowed in
 * an EPUB. Returns null when they are, or a drop reason. This is NOT a validation: what follows the signature
 * is not read, so a damaged or booby-trapped font or sound file can pass. These files are safe to keep only
 * because nothing ever serves or reads them as HTML (nosniff + sandbox CSP on the bookshelf, blob: types in Bibi).
 * Of an obfuscated font, only the 4 bytes of the signature are de-obfuscated, to look at them.
 */
function checkAllowedBinary(string $norm, string $mediaType, string $data, string $obfuscation = '', array $identifiers = []): ?string {
    $ext = strtolower(pathinfo($norm, PATHINFO_EXTENSION));
    $isFont = in_array($ext, ['ttf', 'otf', 'woff', 'woff2'], true)
        || strpos($mediaType, 'font/') === 0
        || (bool) preg_match('#^application/(?:x-font-|font-|vnd\.ms-opentype)#', $mediaType);
    if ($isFont) {
        $validFontSigs = ["\x00\x01\x00\x00", 'OTTO', 'wOFF', 'wOF2', 'true', 'typ1', 'ttcf'];
        if ($obfuscation === '') {
            return in_array(substr($data, 0, 4), $validFontSigs, true) ? null : 'police invalide (signature non reconnue)';
        }
        foreach (fontObfuscationKeys($obfuscation, $identifiers) as $key) {
            if (in_array(deobfuscatedHead($data, $key), $validFontSigs, true)) return null;
        }
        return 'police obfusquée invalide (aucun identifiant du livre ne la rend lisible)';
    }
    $head = substr($data, 0, 16);
    $isMp3 = strncmp($head, 'ID3', 3) === 0 || (strlen($head) > 1 && ord($head[0]) === 0xFF && (ord($head[1]) & 0xE0) === 0xE0);
    $isMp4 = substr($head, 4, 4) === 'ftyp';
    $isOgg = strncmp($head, 'OggS', 4) === 0;
    $isWebm = strncmp($head, "\x1A\x45\xDF\xA3", 4) === 0;
    $kinds = [
        'mp3' => $isMp3, 'aac' => $isMp3 || strncmp($head, 'ADIF', 4) === 0, 'm4a' => $isMp4, 'mp4' => $isMp4, 'm4v' => $isMp4,
        'ogg' => $isOgg, 'oga' => $isOgg, 'opus' => $isOgg, 'ogv' => $isOgg, 'webm' => $isWebm,
        'wav' => strncmp($head, 'RIFF', 4) === 0 && substr($head, 8, 4) === 'WAVE',
        'flac' => strncmp($head, 'fLaC', 4) === 0 || strncmp($head, 'ID3', 3) === 0,
        'vtt' => (bool) preg_match('/^(?:\xEF\xBB\xBF)?WEBVTT(?:[ \t\r\n]|$)/', $head),
    ];
    $byType = [
        'audio/mpeg' => 'mp3', 'audio/mp3' => 'mp3', 'audio/aac' => 'aac', 'audio/mp4' => 'm4a', 'audio/x-m4a' => 'm4a',
        'video/mp4' => 'mp4', 'audio/ogg' => 'ogg', 'audio/opus' => 'opus', 'video/ogg' => 'ogv', 'audio/webm' => 'webm',
        'video/webm' => 'webm', 'audio/wav' => 'wav', 'audio/x-wav' => 'wav', 'audio/wave' => 'wav', 'audio/flac' => 'flac',
        'audio/x-flac' => 'flac', 'text/vtt' => 'vtt',
    ];
    $kind = isset($kinds[$ext]) ? $ext : ($byType[$mediaType] ?? '');
    if ($kind !== '') {
        return $kinds[$kind] ? null : 'fichier audio, vidéo ou sous-titres invalide (signature non reconnue)';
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

/**
 * Every CSS escape decoded ("\9 " is a tab, "\20 " a space, "\A " a line feed, "\72" an "r"), to judge a URL
 * the way a browser will read it. Never written back into the sheet: decoding "\7d" would add a real "}".
 */
function cssDecodeAll(string $s): string {
    $s = (string) preg_replace('/\\\\(?:\r\n|[\r\n\f])/', '', $s); // line continuation inside a string
    return (string) preg_replace_callback('/\\\\(?:([0-9a-fA-F]{1,6})(?:\r\n|[ \t\r\n\f])?|(.))/su', static function ($m) {
        if (isset($m[1]) && $m[1] !== '') {
            $cp = (int) hexdec($m[1]);
            if ($cp === 0 || $cp > 0x10FFFF || ($cp >= 0xD800 && $cp <= 0xDFFF)) $cp = 0xFFFD;
            return function_exists('mb_chr') ? (string) mb_chr($cp, 'UTF-8') : ($cp < 0x80 ? chr($cp) : '?');
        }
        return $m[2];
    }, $s);
}

/**
 * True unless the URL stays inside the book: a relative path, a "#fragment" or a data: PNG/JPEG/GIF/WebP picture.
 * Judged as the browser's URL parser sees it: escapes decoded, tabs and line feeds removed (the URL parser drops
 * them anywhere), spaces and control characters removed. An allowlist: a new scheme cannot slip through.
 */
function isNonRelativeCssUrl(string $raw): bool {
    // "/\example.org" as written is refused too, even though "\e" is a CSS escape: when in doubt, out.
    if (preg_match('#^[/\\\\]{2}#', ltrim($raw, " \t\r\n\f"))) return true;
    $v = (string) preg_replace('/[\x00-\x20\x7F]+/', '', cssDecodeAll($raw));
    if ($v === '') return false;
    if (preg_match('#^data:image/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=]*$#i', $v)) return false;
    return (bool) preg_match('#^(?:[a-z][a-z0-9+.\-]*:|[/\\\\]{2})#i', $v);
}

/** Position just after the ")" closing the parenthesis opened before $pos (quotes and escapes respected), or -1. */
function cssClosingParen(string $css, int $pos): int {
    $depth = 1;
    $quote = '';
    for ($n = strlen($css); $pos < $n; $pos++) {
        $c = $css[$pos];
        if ($c === '\\') { $pos++; continue; }
        if ($quote !== '') { if ($c === $quote) $quote = ''; continue; }
        if ($c === '"' || $c === "'") $quote = $c;
        elseif ($c === '(') $depth++;
        elseif ($c === ')' && --$depth === 0) return $pos + 1;
    }
    return -1;
}

/**
 * Replaces by "none" every function that would load something from outside the book: url() / src() with a
 * non-relative address, and image-set() / cross-fade() / image() holding such an address as a plain string.
 * An unclosed function runs to the end of the sheet for a browser: it is cut there too.
 */
function cssStripExternalFunctions(string $css): string {
    // Where the strings are: "url(http://x)" inside content:"…" is text, not a function.
    $strings = [];
    $from = 0;
    for ($p = 0, $n = strlen($css), $q = ''; $p < $n; $p++) {
        $c = $css[$p];
        if ($c === '\\') { $p++; continue; }
        if ($q === '') {
            if ($c === '"' || $c === "'") { $q = $c; $from = $p; }
        } elseif ($c === $q) {
            $strings[] = [$from, $p];
            $q = '';
        }
    }
    if ($q !== '') $strings[] = [$from, strlen($css)]; // an unclosed string runs to the end
    $si = 0;
    $inString = static function (int $pos) use ($strings, &$si): bool {
        while (isset($strings[$si]) && $strings[$si][1] < $pos) $si++; // positions only grow
        return isset($strings[$si]) && $strings[$si][0] < $pos;
    };

    $out = '';
    $offset = 0;
    $searchFrom = 0;
    while (preg_match('/(?<![\w-])((?:-webkit-)?(?:url|src|image-set|cross-fade|image))\s*\(/i', $css, $m, PREG_OFFSET_CAPTURE, $searchFrom)) {
        $start = $m[0][1];
        if ($inString($start)) { $searchFrom = $start + 1; continue; }
        $bodyStart = $start + strlen($m[0][0]);
        $end = cssClosingParen($css, $bodyStart);
        $body = substr($css, $bodyStart, ($end < 0 ? strlen($css) : $end - 1) - $bodyStart);
        $name = strtolower((string) preg_replace('/^-webkit-/i', '', $m[1][0]));
        $external = false;
        if ($name === 'url' || $name === 'src') {
            $arg = trim($body);
            if ($arg !== '' && ($arg[0] === '"' || $arg[0] === "'") && substr($arg, -1) === $arg[0]) $arg = substr($arg, 1, -1);
            $external = isNonRelativeCssUrl($arg);
            $next = $end < 0 ? strlen($css) : $end;
        } else {
            // Strings inside image-set() & co. are URLs too; url() inside them is judged on its own afterwards.
            preg_match_all('/"((?:[^"\\\\]|\\\\.)*)"|\'((?:[^\'\\\\]|\\\\.)*)\'/s', $body, $strs, PREG_SET_ORDER);
            foreach ($strs as $str) {
                if (isNonRelativeCssUrl(($str[1] ?? '') !== '' ? $str[1] : ($str[2] ?? ''))) { $external = true; break; }
            }
            $next = $external ? ($end < 0 ? strlen($css) : $end) : $bodyStart;
        }
        $out .= $external ? substr($css, $offset, $start - $offset) . 'none' : substr($css, $offset, $next - $offset);
        $offset = $searchFrom = $next;
        if ($end < 0 && ($external || $name === 'url' || $name === 'src')) break;
    }
    return $out . substr($css, $offset);
}

/** The filters below, on CSS already brought to plain form by cssNormalize(). */
function cssStripDangerous(string $css): string {
    $css = (string) preg_replace('/@import\b[^;]*;?/i', '', $css); // also "@import'x.css'" with no space
    $css = (string) preg_replace('/expression\s*\([^)]*\)/i', '', $css);
    $css = (string) preg_replace('/(?:behavior|-moz-binding)\s*:[^;}]*;?/i', '', $css);
    return cssStripExternalFunctions($css);
}

/** True when an inline style="" value could load something from outside or run code. */
function isDangerousCss(string $css): bool {
    $css = cssNormalize($css);
    if (preg_match('/(?:java|vb)script\s*:/i', (string) preg_replace('/[\x00-\x20\x7F]+/', '', cssDecodeAll($css)))) return true;
    return cssStripDangerous($css) !== $css;
}

function sanitizeCssContent(string $css): string {
    return cssStripDangerous(cssNormalize(stripStegoChars($css)));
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
        'animatemotion' => true, 'animatetransform' => true, 'animatecolor' => true, 'animation' => true,
        'handler' => true, 'listener' => true,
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
    // In XML, SVG and MathML elements are recognised by their namespace: only those known to be inert are kept
    // (an allowlist, so an animation or scripting element a browser adds later is removed, not trusted).
    static $svgAllowed = [
        'svg' => 1, 'g' => 1, 'defs' => 1, 'desc' => 1, 'title' => 1, 'metadata' => 1, 'symbol' => 1, 'use' => 1,
        'switch' => 1, 'view' => 1, 'a' => 1, 'image' => 1, 'style' => 1, 'text' => 1, 'tspan' => 1, 'textpath' => 1,
        'path' => 1, 'rect' => 1, 'circle' => 1, 'ellipse' => 1, 'line' => 1, 'polyline' => 1, 'polygon' => 1,
        'lineargradient' => 1, 'radialgradient' => 1, 'stop' => 1, 'pattern' => 1, 'clippath' => 1, 'mask' => 1,
        'marker' => 1, 'filter' => 1, 'feblend' => 1, 'fecolormatrix' => 1, 'fecomponenttransfer' => 1,
        'fecomposite' => 1, 'feconvolvematrix' => 1, 'fediffuselighting' => 1, 'fedisplacementmap' => 1,
        'fedistantlight' => 1, 'fedropshadow' => 1, 'feflood' => 1, 'fefunca' => 1, 'fefuncb' => 1, 'fefuncg' => 1,
        'fefuncr' => 1, 'fegaussianblur' => 1, 'feimage' => 1, 'femerge' => 1, 'femergenode' => 1,
        'femorphology' => 1, 'feoffset' => 1, 'fepointlight' => 1, 'fespecularlighting' => 1, 'fespotlight' => 1,
        'fetile' => 1, 'feturbulence' => 1, 'font' => 1, 'font-face' => 1, 'font-face-src' => 1,
        'font-face-name' => 1, 'glyph' => 1, 'missing-glyph' => 1, 'hkern' => 1, 'vkern' => 1,
    ];
    static $mathAllowed = [
        'math' => 1, 'maction' => 1, 'maligngroup' => 1, 'malignmark' => 1, 'menclose' => 1, 'merror' => 1,
        'mfenced' => 1, 'mfrac' => 1, 'mglyph' => 1, 'mi' => 1, 'mlabeledtr' => 1, 'mlongdiv' => 1,
        'mmultiscripts' => 1, 'mn' => 1, 'mo' => 1, 'mover' => 1, 'mpadded' => 1, 'mphantom' => 1,
        'mprescripts' => 1, 'mroot' => 1, 'mrow' => 1, 'ms' => 1, 'mscarries' => 1, 'mscarry' => 1, 'msgroup' => 1,
        'msline' => 1, 'mspace' => 1, 'msqrt' => 1, 'msrow' => 1, 'mstack' => 1, 'mstyle' => 1, 'msub' => 1,
        'msubsup' => 1, 'msup' => 1, 'mtable' => 1, 'mtd' => 1, 'mtext' => 1, 'mtr' => 1, 'munder' => 1,
        'munderover' => 1, 'none' => 1, 'semantics' => 1, 'annotation' => 1, 'annotation-xml' => 1,
    ];
    // Attributes that only animation elements read, holding a value to set on another attribute (href…).
    static $animValueAttrs = ['values' => true, 'from' => true, 'to' => true, 'by' => true];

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
            $ns = (string) $child->namespaceURI;
            if (($ns === 'http://www.w3.org/2000/svg' && !isset($svgAllowed[$tag]))
                || ($ns === 'http://www.w3.org/1998/Math/MathML' && !isset($mathAllowed[$tag]))) {
                logChange('<' . $tag . '> (élément SVG/MathML non reconnu)');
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
                    } elseif ($aname === 'xml:base' || ($local === 'base' && $attr->namespaceURI === 'http://www.w3.org/XML/1998/namespace')) {
                        $attrsToRemove[] = $attr; // changes how every link below is resolved
                    } elseif (isset($animValueAttrs[$local]) && preg_match('/(?:java|vb)script:|data:/i', (string) preg_replace('/[\x00-\x20\x7F]+/', '', $aval))) {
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
function sanitizeMarkupContent(string $raw, bool $isXml, bool $allowHtmlFallback = true, bool $xmlSyntax = false): ?string {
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
    $rewritten = !$isXml && $xmlSyntax;
    if ($rewritten) {
        // A chapter named .xhtml that only the HTML parser could read: its name and media type promise XHTML,
        // so it is written back as well-formed XHTML (other readers parse it as XML), or the book is refused.
        makeXmlWritable($dom);
        $isXml = true;
    }
    if ($isXml) {
        protectStyleText($dom);
        $out = "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n" . unescapeStyleGt((string) $dom->saveXML($root)) . "\n";
        if ($rewritten) {
            if (!isWellFormedXml($out)) return null;
            logChange('chapitre HTML réécrit en XHTML');
        }
    } else {
        $out = "<!DOCTYPE html>\n" . $dom->saveHTML($root) . "\n";
        if (is_string($out)) {
            $out = str_replace('<?xml encoding="utf-8" ?>', '', $out);
        }
    }
    return is_string($out) && $out !== '' ? $out : null;
}

/** True when $xml parses without a single complaint, namespace errors included (browsers stop on those too). */
function isWellFormedXml(string $xml): bool {
    $prev = libxml_use_internal_errors(true);
    libxml_clear_errors();
    $ok = (new DOMDocument())->loadXML($xml, LIBXML_NONET | LIBXML_PARSEHUGE) && !libxml_get_errors();
    libxml_clear_errors();
    libxml_use_internal_errors($prev);
    return $ok;
}

/**
 * Prepares a tree built by the HTML parser to be written as XHTML: declares the namespaces, and removes what HTML
 * tolerates but XML cannot express (names like "o:p" or "@click", control characters). No text is lost.
 */
function makeXmlWritable(DOMDocument $dom): void {
    $name = '/^[A-Za-z_][A-Za-z0-9_.-]*$/';
    $xpath = new DOMXPath($dom);
    $used = [];
    foreach (iterator_to_array($xpath->query('//*')) as $el) {
        if (!preg_match($name, $el->nodeName)) { // <o:p>, <svg:svg>, <a"b>: its content takes its place
            if (!$el->parentNode) continue;
            while ($el->firstChild) $el->parentNode->insertBefore($el->firstChild, $el);
            $el->parentNode->removeChild($el);
            continue;
        }
        foreach (iterator_to_array($el->attributes) as $attr) {
            $n = $attr->nodeName;
            if (preg_match('/^(epub|xlink):[A-Za-z_][\w.-]*$/', $n, $m)) $used[$m[1]] = true;
            // "xmlns" is an ordinary attribute for the HTML parser (hasAttribute() does not even see it):
            // removed here and declared again below, or it would be written twice.
            elseif ($n === 'xmlns' || !preg_match($name, $n) && !preg_match('/^xml:(?:lang|space|id)$/', $n)) $el->removeAttributeNode($attr);
        }
        $ns = ['svg' => 'http://www.w3.org/2000/svg', 'math' => 'http://www.w3.org/1998/Math/MathML'][$el->nodeName] ?? null;
        if ($ns !== null) $el->setAttribute('xmlns', $ns);
    }
    foreach ($xpath->query('//text() | //@*') as $n) {
        $clean = preg_replace('/[^\x{9}\x{A}\x{D}\x{20}-\x{D7FF}\x{E000}-\x{FFFD}\x{10000}-\x{10FFFF}]/u', '', (string) $n->nodeValue);
        if (is_string($clean) && $clean !== $n->nodeValue) {
            if ($n instanceof DOMAttr) $n->ownerElement->setAttribute($n->nodeName, $clean);
            else $n->nodeValue = $clean;
        }
    }
    $root = $dom->documentElement;
    $root->setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    if (isset($used['epub'])) $root->setAttribute('xmlns:epub', 'http://www.idpf.org/2007/ops');
    if (isset($used['xlink'])) $root->setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
}

/**
 * Written as XML, the text of a <style> gets "&gt;", "&lt;" and "&amp;" for ">", "<" and "&". But Bibi, like most
 * reading systems, parses a chapter as HTML, where <style> is raw text: "ul &gt; li" would stay as it is and break
 * the rule. A CDATA section is no way out: the reader's DOMPurify removes any element whose text holds "<!".
 * So "<" (only possible inside a CSS string or comment) becomes the CSS escape "\3c " here, and ">" is written
 * back as it is by unescapeStyleGt(), which XML allows outside "]]>". "&" (CSS nesting) stays "&amp;", as before.
 */
function protectStyleText(DOMDocument $dom): void {
    $styles = [];
    foreach ($dom->getElementsByTagName('*') as $el) {
        if (strtolower((string) $el->localName) === 'style') $styles[] = $el;
    }
    foreach ($styles as $el) {
        $css = (string) $el->textContent;
        if (strpos($css, '<') === false) continue;
        while ($el->firstChild) $el->removeChild($el->firstChild);
        $el->appendChild($dom->createTextNode(str_replace('<', '\3c ', $css)));
    }
}

/** In serialized XHTML, gives the text of each <style> its ">" back ("]]>" excepted, forbidden in XML text). */
function unescapeStyleGt(string $xml): string {
    return (string) preg_replace_callback('#(<(?:[\w.-]+:)?style\b[^>]*>)([^<]*)(</(?:[\w.-]+:)?style>)#i', static function (array $m): string {
        $css = str_replace(['&gt;', ']]>'], ['>', ']]&gt;'], $m[2]);
        return $m[1] . $css . $m[3];
    }, $xml);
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
 * Takes the removed files ($gone: lower-cased path => name) out of the OPF: their manifest items and whatever
 * points to them there (fallback, media overlay, cover, refines, guide). Returns null when that is impossible.
 */
function pruneOpf(string $xml, string $opfDir, array $gone): ?string {
    $dom = new DOMDocument();
    if (!@$dom->loadXML($xml, LIBXML_NONET | LIBXML_PARSEHUGE)) return null;
    $xpath = new DOMXPath($dom);
    $ids = [];
    $remove = [];
    foreach ($xpath->query('//*[@href]') as $el) {
        if (!isset($gone[opfHrefToKey($el->getAttribute('href'), $opfDir)])) continue;
        if ($el->localName === 'item' && $el->getAttribute('id') !== '') $ids[$el->getAttribute('id')] = true;
        $remove[] = $el;
    }
    foreach ($xpath->query('//*[@fallback or @media-overlay or @refines or (@name="cover" and @content) or @idref]') as $el) {
        foreach (['fallback', 'media-overlay'] as $a) {
            if (isset($ids[$el->getAttribute($a)])) $el->removeAttribute($a);
        }
        if (isset($ids[ltrim($el->getAttribute('refines'), '#')]) || isset($ids[$el->getAttribute('idref')])
            || ($el->getAttribute('name') === 'cover' && isset($ids[$el->getAttribute('content')]))) $remove[] = $el;
    }
    foreach ($remove as $el) {
        if ($el->parentNode) $el->parentNode->removeChild($el);
    }
    $out = $dom->saveXML($dom->documentElement);
    return is_string($out) ? "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n" . $out . "\n" : null;
}

/** Same for META-INF/encryption.xml (obfuscated fonts that were removed). '' when nothing is left to declare. */
function pruneEncryption(string $xml, array $gone): ?string {
    $dom = new DOMDocument();
    if (!@$dom->loadXML($xml, LIBXML_NONET | LIBXML_PARSEHUGE)) return null;
    $xpath = new DOMXPath($dom);
    foreach (iterator_to_array($xpath->query('//*[local-name()="EncryptedData"]')) as $ed) {
        foreach ($xpath->query('.//*[local-name()="CipherReference"]/@URI', $ed) as $uri) {
            if (isset($gone[strtolower(normalizeZipPath(rawurldecode((string) $uri->nodeValue)))])) {
                $ed->parentNode->removeChild($ed);
                break;
            }
        }
    }
    if ($xpath->query('//*[local-name()="EncryptedData"]')->length === 0) return '';
    $out = $dom->saveXML($dom->documentElement);
    return is_string($out) ? "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n" . $out . "\n" : null;
}

/**
 * Rebuilds a GIF from its own blocks: header, colour tables, frames, the delay / transparency of each frame and the
 * loop count, up to the trailer. Comments, other extensions and anything after the trailer (where HTML or a script
 * would hide) are left out; the control blocks are written anew, so they cannot carry extra data either.
 * Refused (null): a broken structure, a frame beyond BIBI_MAX_IMAGE_* (the size announced in the header, checked by
 * the caller, does not bind the frames), or an animation too heavy to play.
 * The compressed pixels themselves are copied without being decoded.
 */
function cleanGif(string $raw): ?string {
    $len = strlen($raw);
    $sig = substr($raw, 0, 6);
    if ($len < 14 || ($sig !== 'GIF87a' && $sig !== 'GIF89a')) return null;
    $pos = 13;
    $flags = ord($raw[10]);
    if ($flags & 0x80) $pos += 3 * (1 << (($flags & 0x07) + 1)); // global colour table
    if ($pos > $len) return null;
    $out = substr($raw, 0, $pos);
    // Data sub-blocks: a length byte then that many bytes, until a zero length. Position after it, or -1.
    $afterSubBlocks = static function (int $p) use ($raw, $len): int {
        while ($p < $len) {
            $n = ord($raw[$p]);
            $p += 1 + $n;
            if ($n === 0) return $p;
        }
        return -1;
    };
    $frames = 0;
    $pixels = 0;
    $control = ''; // graphic control waiting for its frame
    $looped = false;
    while ($pos < $len) {
        $b = $raw[$pos];
        if ($b === "\x3B") { // trailer
            if ($frames === 0) return null;
            $out .= "\x3B";
            if ($out !== $raw) logChange('GIF reconstruit (commentaires, extensions ou données après la fin retirés)');
            return $out;
        }
        if ($b === "\x21") { // extension
            if ($pos + 2 >= $len) return null;
            $end = $afterSubBlocks($pos + 2);
            if ($end < 0) return null;
            $head = substr($raw, $pos + 1, 2);
            if ($head === "\xF9\x04") {
                $control = "\x21\xF9\x04" . substr($raw, $pos + 3, 4) . "\x00";
            } elseif (!$looped && $head === "\xFF\x0B" && substr($raw, $pos + 3, 13) === "NETSCAPE2.0\x03\x01") {
                $out .= "\x21\xFF\x0BNETSCAPE2.0\x03\x01" . substr($raw, $pos + 16, 2) . "\x00";
                $looped = true;
            }
            $pos = $end;
        } elseif ($b === "\x2C") { // image descriptor
            if ($pos + 11 > $len) return null;
            $d = unpack('vx/vy/vw/vh/Cf', $raw, $pos + 1);
            $right = $d['x'] + $d['w'];
            $bottom = $d['y'] + $d['h'];
            $frames++;
            $pixels += $d['w'] * $d['h'];
            if ($d['w'] === 0 || $d['h'] === 0 || $right > BIBI_MAX_IMAGE_SIDE || $bottom > BIBI_MAX_IMAGE_SIDE
                || $right * $bottom > BIBI_MAX_IMAGE_PIXELS
                || $frames > BIBI_MAX_GIF_FRAMES || $pixels > BIBI_MAX_GIF_TOTAL_PIXELS) return null;
            $p = $pos + 10;
            if ($d['f'] & 0x80) $p += 3 * (1 << (($d['f'] & 0x07) + 1)); // local colour table
            $end = $afterSubBlocks($p + 1); // + LZW minimum code size
            if ($end < 0) return null;
            $out .= $control . substr($raw, $pos, $end - $pos);
            $control = '';
            $pos = $end;
        } else {
            return null;
        }
    }
    return null; // no trailer: truncated or not a GIF
}

/**
 * Re-encodes PNG / JPEG / WebP pictures (removes metadata and anything hidden after the image data).
 * Returns null when the bytes are not a valid picture, exceed pixel-flood bounds (> 16 MP or > 8000 px),
 * or cannot be decoded/re-encoded: the caller drops the entry rather than forwarding an image bomb.
 * GIFs within the pixel-flood bounds are rebuilt block by block (cleanGif) to keep their animation.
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
    // Pixel flood: checked before the GIF rebuild or GD decode so an image bomb never reaches readers' browsers.
    if ($w <= 0 || $h <= 0 || $w > BIBI_MAX_IMAGE_SIDE || $h > BIBI_MAX_IMAGE_SIDE || ($w * $h) > BIBI_MAX_IMAGE_PIXELS) {
        return null;
    }
    $type = (int) ($meta[2] ?? 0);
    if ($type === IMAGETYPE_GIF) {
        // Re-encoding with GD would lose the animation: the GIF is rebuilt block by block instead.
        return cleanGif($raw);
    }
    $ext = [IMAGETYPE_PNG => 'png', IMAGETYPE_JPEG => 'jpg', IMAGETYPE_WEBP => 'webp'][$type] ?? '';
    if ($ext === '' || !function_exists('imagecreatefromstring')) return null; // never kept as sent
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

// Built in bibi/logs/ (never served on the web, unlike the bookshelf) under the same web root: the final move
// into the bookshelf is then a rename on the same disk, so the library never lists a half-written book.
// Each cleaned entry is written to a file of its own and added from disk: only one entry is held in memory
// at a time, so the uncompressed-size limit, not PHP's memory_limit, is what bounds a book.
// When bibi/logs/ is not writable, privateDir() is the system's folder, maybe on another disk: the archive is then
// built in the bookshelf itself under a hidden name (refused by its .htaccess), and only the entries go there.
$workDir = privateDir();
$logsUsable = $workDir === dirname(BIBI_LOG_FILE);
$tmpOut = $logsUsable ? @tempnam($workDir, 'import-') : @tempnam($bookshelfDir, '.tmp_');
$GLOBALS['bibiTmpOut'] = $tmpOut;
$tmpEntries = $tmpOut === false ? false : $workDir . DIRECTORY_SEPARATOR . ltrim(basename($tmpOut), '.') . '-' . bin2hex(random_bytes(6)) . '.d';
if ($tmpOut === false || !@mkdir($tmpEntries, 0700)) {
    $inZip->close();
    if ($tmpOut !== false) @unlink($tmpOut);
    failJson(500, 'Cannot create temporary archive');
}
$GLOBALS['bibiTmpEntries'] = $tmpEntries;

$outZip = new ZipArchive();
if ($outZip->open($tmpOut, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
    $inZip->close();
    removeImportTemp();
    failJson(500, 'Cannot create output archive');
}

/** Gives up the import: nothing half-built is written out, every temporary file is removed. */
function abortImport(int $status, string $error): void {
    foreach (['inZip', 'outZip'] as $z) {
        $zip = $GLOBALS[$z] ?? null;
        if ($zip instanceof ZipArchive) {
            if ($z === 'outZip') @$zip->unchangeAll();
            @$zip->close();
        }
    }
    removeImportTemp();
    failJson($status, $error);
}

// Always write mimetype first, uncompressed per EPUB specification
$outZip->addFromString('mimetype', 'application/epub+zip');
if (method_exists($outZip, 'setCompressionName')) {
    $outZip->setCompressionName('mimetype', ZipArchive::CM_STORE);
}

$strippedFiles = 0;
$reencodedImages = 0;
$totalUncompressed = 0;
$droppedScripts = [];
$deferred = []; // OPF and encryption.xml: written last, once we know which files they must no longer declare

/** Writes a cleaned file to disk and adds it to the archive being built. */
function addCleanEntry(int $index, string $norm, string $clean): void {
    $entryFile = $GLOBALS['bibiTmpEntries'] . DIRECTORY_SEPARATOR . $index;
    if (@file_put_contents($entryFile, $clean) !== strlen($clean) || !$GLOBALS['outZip']->addFile($entryFile, $norm)) {
        abortImport(500, 'Cannot write the cleaned EPUB (disk full?)');
    }
    if (method_exists($GLOBALS['outZip'], 'setCompressionName')) {
        $GLOBALS['outZip']->setCompressionName($norm, ZipArchive::CM_DEFLATE, 9);
    }
}

for ($i = 0; $i < $inZip->numFiles; $i++) {
    $name = $inZip->getNameIndex($i);
    if (!is_string($name) || substr($name, -1) === '/') continue;

    $norm = normalizeZipPath($name); // "./OEBPS//ch1.xhtml" is the manifest's "OEBPS/ch1.xhtml"
    if ($norm === '' || strtolower($norm) === 'mimetype') continue;

    $isMetaInf = stripos($norm, 'META-INF/') === 0;
    if ($isMetaInf ? !isset(BIBI_META_INF_ALLOWED[strtolower($norm)]) : empty($allowedManifest[strtolower($norm)])) {
        if (!$isMetaInf && preg_match('/\.(?:xhtml|xht|html?|css|svg|png|jpe?g|gif|webp|ttf|otf|woff2?|mp3|m4a|mp4|m4v|aac|og[agv]|opus|webm|wav|flac|vtt|smil)$/i', $norm)) {
            removeBookFile($norm, 'absent du manifeste OPF'); // may be used by a chapter all the same: say so
        } else {
            logDroppedFile($norm, $isMetaInf ? 'fichier META-INF non standard' : 'absent du manifeste OPF : inutile à la lecture');
            $strippedFiles++;
        }
        continue;
    }
    $GLOBALS['bibiLog']['entry'] = $norm;

    $stat = $inZip->statIndex($i);
    $entrySize = is_array($stat) ? (int) ($stat['size'] ?? 0) : 0;
    if ($entrySize < 0 || $entrySize > BIBI_MAX_ENTRY_UNCOMPRESSED) {
        abortImport(413, 'EPUB entry exceeds uncompressed size limit');
    }

    $remaining = BIBI_MAX_TOTAL_UNCOMPRESSED - $totalUncompressed;
    $readCap = min(BIBI_MAX_ENTRY_UNCOMPRESSED, $remaining);
    $data = readZipEntryBounded($inZip, $i, $readCap); // by index: names were checked unique above
    if ($data === null) {
        abortImport(413, 'EPUB entry unreadable or exceeds uncompressed size limit');
    }
    $totalUncompressed += strlen($data);
    if ($totalUncompressed > BIBI_MAX_TOTAL_UNCOMPRESSED) {
        abortImport(413, 'EPUB exceeds total uncompressed size limit');
    }

    $kind = classifyEntry($norm, $manifestTypes[strtolower($norm)] ?? '', $data, $opfPath);
    $clean = $data;
    switch ($kind) {
        case 'drop': // scripts never run in Bibi: removed on purpose, nothing to warn about unless it is a page
            if (isset($essentialFiles[strtolower($norm)])) abortImport(422, 'A page of this EPUB is a script (' . substr($norm, 0, 200) . ')');
            logDroppedFile($norm, 'script');
            $droppedScripts[strtolower($norm)] = $norm;
            $strippedFiles++;
            continue 2;
        case 'mismatch':
            removeBookFile($norm, 'balisage sous un nom de fichier audio, vidéo ou police');
            continue 2;
        case 'opf':
        case 'meta':
            $clean = sanitizeStructuralXml($data);
            break;
        case 'markup-xml':
        case 'markup-html':
            $entryExt = strtolower(pathinfo($norm, PATHINFO_EXTENSION));
            $isChapter = in_array($entryExt, ['xhtml', 'xht', 'html', 'htm'], true);
            $clean = sanitizeMarkupContent($data, $kind === 'markup-xml', $isChapter, in_array($entryExt, ['xhtml', 'xht'], true));
            if ($clean === null && !$isChapter) {
                // A malformed picture (SVG) or side file: removeBookFile() decides (see the policy there).
                removeBookFile($norm, 'balisage illisible ou impossible à nettoyer');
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
                removeBookFile($norm, 'image invalide, corrompue ou trop lourde à afficher');
                continue 2;
            }
            if ($clean !== $data) $reencodedImages++;
            break;
        case 'binary':
            $lowerNorm = strtolower($norm);
            $binDrop = checkAllowedBinary($norm, $manifestTypes[$lowerNorm] ?? '', $data, (string) ($obfuscatedFiles[$lowerNorm] ?? ''), $bookIdentifiers);
            if ($binDrop !== null) {
                removeBookFile($norm, $binDrop);
                continue 2;
            }
            break;
    }
    if ($clean === null) {
        // Fail closed: a file that cannot be sanitized rejects the whole book.
        abortImport(422, 'Cannot clean this file of the EPUB (malformed or too deeply nested): ' . substr($norm, 0, 200));
    }
    unset($data);

    if (strtolower($norm) === strtolower($opfPath) || strtolower($norm) === 'meta-inf/encryption.xml') {
        $deferred[strtolower($norm)] = [$i, $norm, $clean];
    } else {
        addCleanEntry($i, $norm, $clean);
    }
    unset($clean);
}

$goneFiles = $GLOBALS['bibiRemoved'] + $droppedScripts;
foreach ($deferred as $key => [$index, $norm, $xml]) {
    if ($goneFiles) {
        $xml = $key === strtolower($opfPath) ? pruneOpf($xml, $opfDir, $goneFiles) : pruneEncryption($xml, $goneFiles);
        if ($xml === null) abortImport(422, 'Cannot update the file list of this EPUB');
        if ($xml === '') continue; // encryption.xml with nothing left to declare
    }
    addCleanEntry($index, $norm, $xml);
}

$inZip->close();
$inZip = null;
if (!$outZip->close()) {
    $outZip = null;
    removeImportTemp();
    failJson(500, 'Failed to finalize sanitized EPUB');
}
$outZip = null;
removeImportTemp(false); // entries are in the archive now; the archive itself is moved below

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
$GLOBALS['bibiTmpOut'] = null;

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
    'removedFiles' => array_slice(array_values($GLOBALS['bibiRemoved']), 0, 50), // content lost: shown to the importer
    'reencodedImages' => $reencodedImages,
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

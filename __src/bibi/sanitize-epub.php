<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

const BIBI_MAX_UPLOAD_BYTES = 52428800;        // 50 MiB
const BIBI_MAX_ZIP_ENTRIES = 5000;
const BIBI_MAX_ENTRY_UNCOMPRESSED = 20971520;  // 20 MiB
const BIBI_MAX_TOTAL_UNCOMPRESSED = 157286400; // 150 MiB

function failJson(int $status, string $error): void {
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
    if ($xml === '' || preg_match('/<!(?:DOCTYPE|ENTITY)\b/i', $xml)) {
        return false;
    }
    $prev = libxml_use_internal_errors(true);
    $doc = @simplexml_load_string($xml, 'SimpleXMLElement', LIBXML_NONET | LIBXML_NOCDATA);
    libxml_clear_errors();
    libxml_use_internal_errors($prev);
    return $doc;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    failJson(405, 'Method not allowed');
}

// 1. Server-side token authentication (disabled by default when not configured)
$expectedToken = getConfiguredUploadToken();
if ($expectedToken === '') {
    failJson(403, 'Server upload is disabled (configure BIBI_UPLOAD_TOKEN or .bibi-secret.php)');
}

$providedToken = $_SERVER['HTTP_X_BIBI_TOKEN'] ?? ($_POST['token'] ?? '');
if (!is_string($providedToken) || !hash_equals($expectedToken, trim($providedToken))) {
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
    failJson(403, 'Invalid CSRF token');
}

// 3. Upload presence and size validation
if (empty($_FILES['epub']) || !isset($_FILES['epub']['error']) || $_FILES['epub']['error'] !== UPLOAD_ERR_OK) {
    failJson(400, 'Upload failed');
}

$tmpIn = (string) ($_FILES['epub']['tmp_name'] ?? '');
if ($tmpIn === '' || !is_uploaded_file($tmpIn)) {
    failJson(400, 'Invalid upload');
}

$origSize = (int) @filesize($tmpIn);
if ($origSize <= 0 || $origSize > BIBI_MAX_UPLOAD_BYTES) {
    failJson(413, 'File too large (max 50 MiB)');
}

if (!class_exists('ZipArchive')) {
    failJson(500, 'ZipArchive unavailable');
}

$bookshelfDir = realpath(__DIR__ . '/../bibi-bookshelf');
if (!$bookshelfDir || !is_dir($bookshelfDir) || !is_writable($bookshelfDir)) {
    failJson(500, 'Bookshelf directory not writable');
}

$origName = basename((string) ($_FILES['epub']['name'] ?? 'book.epub'));
$base = preg_replace('/\.epub$/i', '', $origName);
$safeBase = preg_replace('/[^a-zA-Z0-9._-]+/', '-', (string) $base);
$safeBase = trim((string) $safeBase, '.-');
if ($safeBase === '') $safeBase = 'book-' . date('Ymd-His');
$destName = $safeBase . '.epub';
$destPath = $bookshelfDir . DIRECTORY_SEPARATOR . $destName;
if (file_exists($destPath)) {
    $destName = $safeBase . '-' . substr((string) sha1_file($tmpIn), 0, 6) . '.epub';
    $destPath = $bookshelfDir . DIRECTORY_SEPARATOR . $destName;
}

$inZip = new ZipArchive();
if ($inZip->open($tmpIn) !== true) {
    failJson(400, 'Invalid EPUB archive');
}

if ($inZip->numFiles <= 0 || $inZip->numFiles > BIBI_MAX_ZIP_ENTRIES) {
    $inZip->close();
    failJson(400, 'EPUB archive exceeds entry limit');
}

// 4. Validate EPUB structure (container.xml -> OPF)
$opfPath = null;
$containerStat = $inZip->statName('META-INF/container.xml');
if (!is_array($containerStat) || ($containerStat['size'] ?? 0) > 512 * 1024) {
    $inZip->close();
    failJson(400, 'Missing or oversized META-INF/container.xml');
}
$containerXml = $inZip->getFromName('META-INF/container.xml');
if (!is_string($containerXml)) {
    $inZip->close();
    failJson(400, 'Invalid META-INF/container.xml');
}
$cx = safeLoadXml($containerXml);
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
$opfRaw = $inZip->getFromName($opfPath);
if (!is_string($opfRaw)) {
    $inZip->close();
    failJson(400, 'Cannot read OPF manifest');
}
$opf = safeLoadXml($opfRaw);
if (!$opf) {
    $inZip->close();
    failJson(400, 'Malformed OPF manifest');
}
if (isset($opf->manifest->item)) {
    $opfDir = dirname($opfPath);
    foreach ($opf->manifest->item as $item) {
        $href = urldecode((string) preg_replace('/[?#].*$/', '', (string) $item['href']));
        $full = ($opfDir === '.' || $opfDir === '') ? $href : $opfDir . '/' . $href;
        $full = preg_replace('#^\./#', '', $full);
        $parts = [];
        foreach (explode('/', str_replace('\\', '/', (string) $full)) as $seg) {
            if ($seg === '' || $seg === '.') continue;
            if ($seg === '..') array_pop($parts);
            else $parts[] = $seg;
        }
        $allowedManifest[strtolower(implode('/', $parts))] = true;
    }
}

/**
 * Strip only zero-width space & invisible formatting characters (U+200B, U+2060-U+206F, U+FEFF).
 * Preserves U+200C (ZWNJ), U+200D (ZWJ), U+200E/U+200F (LRM/RLM) and U+202A-U+202E
 * which are required for RTL scripts, Indic scripts, and multi-codepoint emojis.
 */
function stripStegoChars(string $raw): string {
    return (string) preg_replace('/[\x{200B}\x{2060}-\x{206F}\x{FEFF}]/u', '', $raw);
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

function sanitizeCssContent(string $css): string {
    $css = stripStegoChars($css);
    $css = (string) preg_replace('/@import\s+[^;]+;?/i', '', $css);
    $css = (string) preg_replace('/expression\s*\([^)]*\)/i', '', $css);
    $css = (string) preg_replace('/url\s*\(\s*[\'"]?\s*(?:https?:|\/\/|javascript:|vbscript:|data:(?!image\/(?:png|jpe?g|gif|webp)))[^)]*\)/i', 'none', $css);
    return $css;
}

function readZipEntryBounded(ZipArchive $zip, string $name, int $maxBytes): ?string {
    $stream = $zip->getStream($name);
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

function sanitizeDomTree(DOMNode $node): void {
    static $blockedTags = [
        'script' => true, 'iframe' => true, 'frame' => true, 'frameset' => true,
        'object' => true, 'embed' => true, 'applet' => true, 'base' => true,
        'form' => true, 'input' => true, 'button' => true, 'textarea' => true,
        'select' => true, 'foreignobject' => true, 'animate' => true, 'set' => true,
        'animatemotion' => true, 'animatetransform' => true, 'handler' => true,
    ];
    static $uriAttrs = [
        'href' => false, 'xlink:href' => false, 'src' => true, 'poster' => true,
        'action' => false, 'formaction' => false, 'background' => true, 'data' => false,
    ];

    $toRemove = [];
    for ($child = $node->firstChild; $child !== null; $child = $child->nextSibling) {
        if ($child instanceof DOMComment) {
            $toRemove[] = $child;
            continue;
        }
        if ($child instanceof DOMElement) {
            $tag = strtolower($child->localName ?? $child->tagName);
            if (isset($blockedTags[$tag])) {
                $toRemove[] = $child;
                continue;
            }
            if ($tag === 'meta' && $child->hasAttribute('http-equiv')) {
                $toRemove[] = $child;
                continue;
            }
            if ($tag === 'link') {
                $rel = strtolower(trim($child->getAttribute('rel')));
                $href = trim($child->getAttribute('href'));
                if ($rel !== 'stylesheet' || $href === '' || preg_match('#^(?:[a-z][a-z0-9+.-]*:|//)#i', $href)) {
                    $toRemove[] = $child;
                    continue;
                }
            }
            if ($tag === 'style') {
                $child->textContent = sanitizeCssContent((string) $child->textContent);
                continue;
            }
            if ($tag === 'use') {
                foreach (['href', 'xlink:href'] as $uAttr) {
                    if ($child->hasAttribute($uAttr) && preg_match('#^(?:[a-z][a-z0-9+.-]*:|//)#i', trim($child->getAttribute($uAttr)))) {
                        $child->removeAttribute($uAttr);
                    }
                }
            }
            if ($child->hasAttributes()) {
                $attrsToRemove = [];
                foreach ($child->attributes as $attr) {
                    $aname = strtolower($attr->nodeName);
                    $aval = (string) $attr->nodeValue;
                    if (strpos($aname, 'on') === 0) {
                        $attrsToRemove[] = $attr->nodeName;
                    } elseif (isset($uriAttrs[$aname]) && isDangerousUri($aval, $uriAttrs[$aname])) {
                        $attrsToRemove[] = $attr->nodeName;
                    } elseif ($aname === 'style' && preg_match('/(?:expression\s*\(|javascript\s*:|@import|url\s*\(\s*[\'"]?\s*(?:https?:|\/\/|javascript:|data:(?!image\/(?:png|jpe?g|gif|webp))))/i', $aval)) {
                        $attrsToRemove[] = $attr->nodeName;
                    }
                }
                foreach ($attrsToRemove as $rmAttr) {
                    $child->removeAttribute($rmAttr);
                }
            }
            sanitizeDomTree($child);
        }
    }
    foreach ($toRemove as $rm) {
        if ($rm->parentNode) {
            $rm->parentNode->removeChild($rm);
        }
    }
}

function sanitizeMarkupContent(string $raw, bool $isXml): string {
    $raw = stripStegoChars($raw);
    if (!class_exists('DOMDocument')) {
        return $raw;
    }
    // Strip DOCTYPE / ENTITY declarations before DOM loading
    $cleanInput = (string) preg_replace('/<!DOCTYPE[^>]*>/i', '', $raw);

    $prev = libxml_use_internal_errors(true);
    $dom = new DOMDocument();
    $dom->resolveExternals = false;
    $dom->substituteEntities = false;

    $loaded = false;
    if ($isXml) {
        $loaded = @$dom->loadXML($cleanInput, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING);
    }
    if (!$loaded) {
        $loaded = @$dom->loadHTML('<?xml encoding="utf-8" ?>' . $cleanInput, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING);
        $isXml = false;
    }
    libxml_clear_errors();
    libxml_use_internal_errors($prev);

    if (!$loaded) {
        return $raw;
    }

    sanitizeDomTree($dom);
    if ($isXml) {
        $out = $dom->saveXML();
    } else {
        $out = $dom->saveHTML();
        if (is_string($out)) {
            $out = str_replace('<?xml encoding="utf-8" ?>', '', $out);
        }
    }
    return is_string($out) && $out !== '' ? $out : $raw;
}

function reencodeImage(string $raw, string $ext): string {
    if (!function_exists('imagecreatefromstring') || !function_exists('getimagesizefromstring')) {
        return $raw;
    }
    $meta = @getimagesizefromstring($raw);
    if (!is_array($meta) || empty($meta[0]) || empty($meta[1])) {
        return $raw;
    }
    $w = (int) $meta[0];
    $h = (int) $meta[1];
    // Guard against pixel-flood / image bombs
    if ($w <= 0 || $h <= 0 || $w > 8000 || $h > 8000 || ($w * $h) > 40000000) {
        return $raw;
    }
    $img = @imagecreatefromstring($raw);
    if ($img === false) return $raw;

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
    imagedestroy($img);
    return ($ok && is_string($out) && strlen($out) > 0) ? $out : $raw;
}

$tmpOut = tempnam(sys_get_temp_dir(), 'bibisan_');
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

    $norm = ltrim(str_replace('\\', '/', $name), '/');
    if (strtolower($norm) === 'mimetype') continue;
    if (in_array('..', explode('/', $norm), true)) {
        $strippedFiles++;
        continue;
    }

    $isMetaInf = stripos($norm, 'META-INF/') === 0;
    if (!empty($allowedManifest) && !$isMetaInf && empty($allowedManifest[strtolower($norm)])) {
        $strippedFiles++;
        continue;
    }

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
    $data = readZipEntryBounded($inZip, $name, $readCap);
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

    $ext = strtolower(pathinfo($norm, PATHINFO_EXTENSION));

    if (in_array($ext, ['xhtml', 'html', 'htm', 'xml', 'opf', 'ncx', 'svg'], true)) {
        if ($ext !== 'opf' && $ext !== 'ncx' && !$isMetaInf) {
            $data = sanitizeMarkupContent($data, in_array($ext, ['xhtml', 'xml', 'svg'], true));
        } else {
            $data = stripStegoChars($data);
            $data = (string) preg_replace('/<!--[\s\S]*?-->/', '', $data);
        }
    } elseif ($ext === 'css') {
        $data = sanitizeCssContent($data);
    } elseif (in_array($ext, ['jpg', 'jpeg', 'png', 'webp'], true)) {
        $newData = reencodeImage($data, $ext);
        if ($newData !== $data) $reencodedImages++;
        $data = $newData;
    }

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

$saved = @rename($tmpOut, $destPath);
if (!$saved) {
    $saved = @copy($tmpOut, $destPath);
    @unlink($tmpOut);
}
if (!$saved || !is_file($destPath)) {
    failJson(500, 'Failed to save sanitized EPUB to bookshelf');
}

@chmod($destPath, 0644);
$newSize = (int) (@filesize($destPath) ?: $origSize);

echo json_encode([
    'ok' => true,
    'book' => $destName,
    'originalSize' => $origSize,
    'compressedSize' => $newSize,
    'strippedFiles' => $strippedFiles,
    'reencodedImages' => $reencodedImages,
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

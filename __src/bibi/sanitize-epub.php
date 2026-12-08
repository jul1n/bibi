<?php
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'Method not allowed']);
    exit;
}

if (empty($_FILES['epub']) || $_FILES['epub']['error'] !== UPLOAD_ERR_OK) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Upload failed']);
    exit;
}

if (!class_exists('ZipArchive')) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'ZipArchive unavailable']);
    exit;
}

$bookshelfDir = realpath(__DIR__ . '/../bibi-bookshelf');
if (!$bookshelfDir || !is_dir($bookshelfDir) || !is_writable($bookshelfDir)) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Bookshelf directory not writable']);
    exit;
}

$origName = basename($_FILES['epub']['name'] ?? 'book.epub');
$base = preg_replace('/\.epub$/i', '', $origName);
$safeBase = preg_replace('/[^a-zA-Z0-9._-]+/', '-', $base);
$safeBase = trim($safeBase, '.-');
if ($safeBase === '') $safeBase = 'book-' . date('Ymd-His');
$destName = $safeBase . '.epub';
$destPath = $bookshelfDir . DIRECTORY_SEPARATOR . $destName;
if (file_exists($destPath)) {
    $destName = $safeBase . '-' . substr(sha1_file($_FILES['epub']['tmp_name']), 0, 6) . '.epub';
    $destPath = $bookshelfDir . DIRECTORY_SEPARATOR . $destName;
}

$tmpIn = $_FILES['epub']['tmp_name'];
$origSize = filesize($tmpIn);

$inZip = new ZipArchive();
if ($inZip->open($tmpIn) !== true) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Invalid EPUB archive']);
    exit;
}

// Discover OPF path and referenced manifest files
$opfPath = null;
$containerXml = $inZip->getFromName('META-INF/container.xml');
if ($containerXml !== false) {
    $cx = @simplexml_load_string($containerXml);
    if ($cx) {
        $cx->registerXPathNamespace('c', 'urn:oasis:names:tc:opendocument:xmlns:container');
        $rf = $cx->xpath('//c:rootfile/@full-path');
        if (!empty($rf)) $opfPath = ltrim((string)$rf[0], '/');
    }
}

$allowedManifest = [];
if ($opfPath) {
    $allowedManifest[strtolower($opfPath)] = true;
    $opfRaw = $inZip->getFromName($opfPath);
    if ($opfRaw !== false) {
        $opf = @simplexml_load_string($opfRaw);
        if ($opf && isset($opf->manifest->item)) {
            $opfDir = dirname($opfPath);
            foreach ($opf->manifest->item as $item) {
                $href = urldecode((string)$item['href']);
                $full = ($opfDir === '.' || $opfDir === '') ? $href : $opfDir . '/' . $href;
                $full = preg_replace('#^\./#', '', $full);
                // normalize ../
                $parts = [];
                foreach (explode('/', $full) as $seg) {
                    if ($seg === '' || $seg === '.') continue;
                    if ($seg === '..') array_pop($parts);
                    else $parts[] = $seg;
                }
                $allowedManifest[strtolower(implode('/', $parts))] = true;
            }
        }
    }
}

function sanitizeHtmlContent($raw) {
    // Strip zero-width & directional steganography characters
    $raw = preg_replace('/[\x{200B}-\x{200F}\x{202A}-\x{202E}\x{2060}-\x{206F}\x{FEFF}]/u', '', $raw);
    // Strip HTML comments
    $raw = preg_replace('/<!--[\s\S]*?-->/', '', $raw);
    // Strip scripts, iframes, objects, embeds
    $raw = preg_replace('#<(script|iframe|object|embed|applet)\b[^>]*>[\s\S]*?</\1>#i', '', $raw);
    $raw = preg_replace('#<(script|iframe|object|embed|applet)\b[^>]*/>#i', '', $raw);
    // Strip inline on* event handlers
    $raw = preg_replace('/\s+on[a-z]+\s*=\s*(?:"[^"]*"|\'[^\']*\'|[^\s>]+)/i', '', $raw);
    return $raw;
}

function reencodeImage($raw, $ext) {
    if (!function_exists('imagecreatefromstring')) return $raw;
    $img = @imagecreatefromstring($raw);
    if ($img === false) return $raw;
    ob_start();
    $ok = false;
    if ($ext === 'png' && function_exists('imagepng')) {
        imagesavealpha($img, true);
        $ok = @imagepng($img, null, 9);
    } elseif (($ext === 'jpg' || $ext === 'jpeg') && function_exists('imagejpeg')) {
        $ok = @imagejpeg($img, null, 82);
    } elseif ($ext === 'webp' && function_exists('imagewebp')) {
        $ok = @imagewebp($img, null, 82);
    }
    $out = ob_get_clean();
    imagedestroy($img);
    return ($ok && $out !== false && strlen($out) > 0) ? $out : $raw;
}

$tmpOut = tempnam(sys_get_temp_dir(), 'bibisan_');
$outZip = new ZipArchive();
if ($outZip->open($tmpOut, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
    $inZip->close();
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Cannot create output archive']);
    exit;
}

// Always write mimetype first, uncompressed per EPUB specification
$outZip->addFromString('mimetype', 'application/epub+zip');
if (method_exists($outZip, 'setCompressionName')) {
    $outZip->setCompressionName('mimetype', ZipArchive::CM_STORE);
}

$strippedFiles = 0;
$reencodedImages = 0;

for ($i = 0; $i < $inZip->numFiles; $i++) {
    $name = $inZip->getNameIndex($i);
    if ($name === false || substr($name, -1) === '/') continue;
    $norm = ltrim(str_replace('\\', '/', $name), '/');
    if (strtolower($norm) === 'mimetype') continue;
    if (strpos($norm, '..') !== false) { $strippedFiles++; continue; }

    $isMetaInf = stripos($norm, 'META-INF/') === 0;
    if (!empty($allowedManifest) && !$isMetaInf && empty($allowedManifest[strtolower($norm)])) {
        // Drop unreferenced / hidden files not in OPF manifest
        $strippedFiles++;
        continue;
    }

    $ext = strtolower(pathinfo($norm, PATHINFO_EXTENSION));
    $data = $inZip->getFromIndex($i);
    if ($data === false) continue;

    if (in_array($ext, ['xhtml', 'html', 'htm', 'xml', 'opf', 'ncx', 'svg'], true)) {
        if ($ext !== 'opf' && $ext !== 'ncx' && !$isMetaInf) {
            $data = sanitizeHtmlContent($data);
        } else {
            // Still strip comments and zero-width chars in metadata
            $data = preg_replace('/[\x{200B}-\x{200F}\x{202A}-\x{202E}\x{FEFF}]/u', '', $data);
            $data = preg_replace('/<!--[\s\S]*?-->/', '', $data);
        }
    } elseif ($ext === 'css') {
        $data = preg_replace('#/\*[\s\S]*?\*/#', '', $data);
        $data = preg_replace('/[\x{200B}-\x{200F}\x{202A}-\x{202E}\x{FEFF}]/u', '', $data);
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
$outZip->close();

if (!@rename($tmpOut, $destPath)) {
    @copy($tmpOut, $destPath);
    @unlink($tmpOut);
}
@chmod($destPath, 0644);
$newSize = @filesize($destPath) ?: $origSize;

echo json_encode([
    'ok' => true,
    'book' => $destName,
    'originalSize' => $origSize,
    'compressedSize' => $newSize,
    'strippedFiles' => $strippedFiles,
    'reencodedImages' => $reencodedImages
]);

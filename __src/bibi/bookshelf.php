<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-cache, must-revalidate');
@ini_set('display_errors', '0'); // a PHP error page would reveal server paths and break the JSON answer

require_once __DIR__ . '/bibi-common.php';

/**
 * A session (and its CSRF token) is only needed when server upload is enabled:
 * otherwise the listing stays cookie-less and does not lock a session file.
 */
function getCsrfToken(): string {
    bibiStartSession();
    if (empty($_SESSION['bibi_csrf_token']) || !is_string($_SESSION['bibi_csrf_token'])) {
        try {
            $_SESSION['bibi_csrf_token'] = bin2hex(random_bytes(32));
        } catch (Throwable $e) {
            // No secure randomness: no token at all (imports refused) rather than a guessable one.
            session_write_close();
            return '';
        }
    }
    $token = (string) $_SESSION['bibi_csrf_token'];
    // Release the session lock right away: the scan below can be slow.
    session_write_close();
    return $token;
}

function saveThumbnail(string $rawBytes, string $destPath): bool {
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

    $maxW = 240;
    if ($w > $maxW) {
        $newW = $maxW;
        $newH = max(1, (int) round($h * ($maxW / $w)));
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
    $ok = @imagejpeg($img, $tmp, 82);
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

function parseOpfMetadata($opf, string $opfPath, callable $readEntry, string $cacheDir, string $hash, array &$info): void {
    // XPath on local-name(): EPUB 2 files may write <opf:metadata>, <opf:item>…, which $opf->metadata does not see.
    $first = function (string $q) use ($opf) { $r = $opf->xpath($q); return $r ? trim((string) $r[0]) : ''; };
    $t = $first('/*[local-name()="package"]/*[local-name()="metadata"]/*[local-name()="title"]');
    if ($t !== '') $info['title'] = $t;
    $a = $first('/*[local-name()="package"]/*[local-name()="metadata"]/*[local-name()="creator"]');
    if ($a !== '') $info['author'] = $a;

    $coverId = null;
    foreach ($opf->xpath('/*[local-name()="package"]/*[local-name()="metadata"]/*[local-name()="meta"]') ?: [] as $meta) {
        if (strtolower((string) $meta['name']) === 'cover') {
            $coverId = (string) $meta['content'];
            break;
        }
    }

    $coverHref = null;
    $fallbackHref = null;
    foreach ($opf->xpath('/*[local-name()="package"]/*[local-name()="manifest"]/*[local-name()="item"]') ?: [] as $item) {
        $id = (string) $item['id'];
        $href = rawurldecode((string) $item['href']); // "+" stays a plus in a path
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
        $opfDir = dirname($opfPath);
        $fullCover = ($opfDir === '.' || $opfDir === '') ? $coverHref : $opfDir . '/' . $coverHref;
        $fullCover = preg_replace('#^\./#', '', $fullCover);
        $raw = $readEntry($fullCover, $coverHref);
        if (is_string($raw) && preg_match('/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--.*?-->\s*)*<svg\b/is', substr($raw, 0, 4096))) {
            // An SVG cover cannot be turned into a thumbnail by GD, but it usually wraps a bitmap: <image xlink:href="cover.jpg"/>.
            $raw = preg_match('/<image\b[^>]*?\b(?:xlink:)?href\s*=\s*["\']([^"\'#]+\.(?:jpe?g|png|gif|webp))["\']/i', $raw, $m)
                ? (function () use ($m, $fullCover, $readEntry) {
                    $dir = dirname($fullCover);
                    $inner = ($dir === '.' || $dir === '') ? rawurldecode($m[1]) : $dir . '/' . rawurldecode($m[1]);
                    return $readEntry(normalizeZipPath($inner), basename($m[1]));
                })()
                : false;
        }
        if (is_string($raw) && strlen($raw) > 100 && strlen($raw) <= 20 * 1024 * 1024) {
            $coverFile = $hash . '.jpg';
            if (saveThumbnail($raw, $cacheDir . '/' . $coverFile)) {
                $info['cover'] = 'covers/' . $coverFile;
            }
        }
    }
}

function extractEpubInfoFromZip(string $epubPath, string $cacheDir, string $hash): array {
    $fallbackTitle = str_replace(['_', '-'], ' ', pathinfo($epubPath, PATHINFO_FILENAME));
    $info = ['title' => $fallbackTitle, 'author' => '', 'cover' => null];
    if (!class_exists('ZipArchive')) return $info;

    $zip = new ZipArchive();
    if ($zip->open($epubPath) !== true) return $info;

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

    if ($opfPath) {
        {
            $opfXml = readZipEntryBounded($zip, $opfPath, 5 * 1024 * 1024);
            if (is_string($opfXml)) {
                $opf = safeLoadXml($opfXml);
                if ($opf) {
                    $readEntry = static function (string $fullCover, string $coverHref) use ($zip) {
                        $raw = readZipEntryBounded($zip, $fullCover, 20 * 1024 * 1024);
                        if (is_string($raw)) return $raw;
                        $limit = min($zip->numFiles, 5000);
                        for ($i = 0; $i < $limit; $i++) {
                            $n = $zip->getNameIndex($i);
                            if (is_string($n) && (strcasecmp($n, $fullCover) === 0 || strcasecmp(basename($n), basename($coverHref)) === 0)) {
                                $raw = readZipEntryBounded($zip, $i, 20 * 1024 * 1024);
                                if (is_string($raw)) return $raw;
                                break;
                            }
                        }
                        return false;
                    };
                    parseOpfMetadata($opf, $opfPath, $readEntry, $cacheDir, $hash, $info);
                }
            }
        }
    }

    $zip->close();
    return $info;
}

function extractEpubInfoFromDir(string $bookDir, string $cacheDir, string $hash): array {
    $fallbackTitle = str_replace(['_', '-'], ' ', basename($bookDir));
    $info = ['title' => $fallbackTitle, 'author' => '', 'cover' => null];
    $containerPath = $bookDir . DIRECTORY_SEPARATOR . 'META-INF' . DIRECTORY_SEPARATOR . 'container.xml';
    if (!is_file($containerPath) || filesize($containerPath) > 512 * 1024) {
        return $info;
    }
    $containerXml = @file_get_contents($containerPath);
    if (!is_string($containerXml)) return $info;
    $cx = safeLoadXml($containerXml);
    if (!$cx) return $info;

    $cx->registerXPathNamespace('c', 'urn:oasis:names:tc:opendocument:xmlns:container');
    $rf = $cx->xpath('//c:rootfile/@full-path');
    if (empty($rf)) return $info;

    $opfRel = ltrim(str_replace('\\', '/', (string) $rf[0]), '/');
    $realRoot = realpath($bookDir);
    $realOpf = realpath($bookDir . DIRECTORY_SEPARATOR . $opfRel);
    if (!$realRoot || !$realOpf || strpos($realOpf, $realRoot . DIRECTORY_SEPARATOR) !== 0 || !is_file($realOpf) || filesize($realOpf) > 5 * 1024 * 1024) {
        return $info;
    }

    $opfXml = @file_get_contents($realOpf);
    if (!is_string($opfXml)) return $info;
    $opf = safeLoadXml($opfXml);
    if (!$opf) return $info;

    $readEntry = static function (string $fullCover) use ($realRoot) {
        $candidate = realpath($realRoot . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $fullCover));
        if (!$candidate || strpos($candidate, $realRoot . DIRECTORY_SEPARATOR) !== 0 || !is_file($candidate)) {
            return false;
        }
        if (filesize($candidate) > 20 * 1024 * 1024) return false;
        return @file_get_contents($candidate);
    };
    parseOpfMetadata($opf, $opfRel, $readEntry, $cacheDir, $hash, $info);
    return $info;
}

$dir = realpath(__DIR__ . '/../bibi-bookshelf');
$cacheDir = bibiEnsureCoversDir();
$overrides = bibiLoadOverrides();

$books = [];
$activeHashes = [];

if ($dir && is_dir($dir)) {
    $entries = @scandir($dir);
    if (is_array($entries)) {
        foreach ($entries as $name) {
            if ($name === '.' || $name === '..' || $name[0] === '.') continue;
            if ($name === '__samples') continue;
            $path = $dir . DIRECTORY_SEPARATOR . $name;
            $realPath = realpath($path);
            if ($realPath === false || strpos($realPath, $dir . DIRECTORY_SEPARATOR) !== 0) continue;
            $path = $realPath;

            $isZipEpub = is_file($path) && preg_match('/\.epub$/i', $name);
            $isDirEpub = is_dir($path) && is_file($path . DIRECTORY_SEPARATOR . 'META-INF' . DIRECTORY_SEPARATOR . 'container.xml');
            if (!$isZipEpub && !$isDirEpub) continue;

            $size = $isZipEpub ? (int) @filesize($path) : 0;
            $mtime = (int) @filemtime($path);
            $hash = hash('sha256', $name . '|' . $size . '|' . $mtime);
            $shortHash = substr($hash, 0, 32);
            $activeHashes[$shortHash] = true;
            $metaFile = $cacheDir . '/meta_' . $shortHash . '.json';

            $info = null;
            if (is_file($metaFile)) {
                $cached = @json_decode((string) @file_get_contents($metaFile), true);
                if (is_array($cached) && isset($cached['title'])
                    && (!isset($cached['cover']) || $cached['cover'] === null || (is_string($cached['cover']) && preg_match('#^covers/[a-f0-9]{32}\.jpg$#', $cached['cover']) && is_file(__DIR__ . '/' . $cached['cover'])))) {
                    $info = $cached;
                }
            }
            if (!$info) {
                $info = $isZipEpub
                    ? extractEpubInfoFromZip($path, $cacheDir, $shortHash)
                    : extractEpubInfoFromDir($path, $cacheDir, $shortHash);
                $encoded = json_encode($info, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                if (is_string($encoded)) {
                    atomicWriteFile($metaFile, $encoded);
                }
            }

            $ov = (isset($overrides[$name]) && is_array($overrides[$name])) ? $overrides[$name] : null;
            $title = ($ov && isset($ov['title']) && is_string($ov['title']) && trim($ov['title']) !== '')
                ? trim($ov['title'])
                : (string) ($info['title'] ?? $name);
            $author = ($ov && isset($ov['author']) && is_string($ov['author']))
                ? trim($ov['author'])
                : (string) ($info['author'] ?? '');

            $books[] = [
                'name' => $name,
                'title' => $title,
                'author' => $author,
                'cover' => $info['cover'] ?? null,
                'size' => $size,
                'mtime' => $mtime,
            ];
        }
    }

    // Purge stale cache files
    if (is_dir($cacheDir)) {
        $cacheFiles = @scandir($cacheDir);
        if (is_array($cacheFiles)) {
            foreach ($cacheFiles as $cf) {
                if (preg_match('/^meta_([a-f0-9]{32})\.json$/', $cf, $m)) {
                    if (empty($activeHashes[$m[1]])) {
                        @unlink($cacheDir . '/' . $cf);
                    }
                } elseif (preg_match('/^([a-f0-9]{32})\.jpg$/', $cf, $m)) {
                    if (empty($activeHashes[$m[1]])) {
                        @unlink($cacheDir . '/' . $cf);
                    }
                }
            }
        }
    }

    usort($books, static function (array $a, array $b): int {
        return strnatcasecmp($a['title'], $b['title']);
    });
}

$uploadEnabled = getConfiguredUploadToken() !== '';
echo json_encode([
    'books' => $books,
    'uploadEnabled' => $uploadEnabled,
    // Only when importing (?csrf=1): a plain visit to the library gets no session cookie.
    'csrfToken' => ($uploadEnabled && isset($_GET['csrf'])) ? getCsrfToken() : '',
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

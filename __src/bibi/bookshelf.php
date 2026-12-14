<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-cache, must-revalidate');
@ini_set('display_errors', '0'); // a PHP error page would reveal server paths and break the JSON answer

$isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (isset($_SERVER['SERVER_PORT']) && (int) $_SERVER['SERVER_PORT'] === 443);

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

function freeImage($img): void {
    // imagedestroy() is a no-op since PHP 8.0 and deprecated since PHP 8.5.
    if (PHP_VERSION_ID < 80000) {
        imagedestroy($img);
    }
}

/**
 * A session (and its CSRF token) is only needed when server upload is enabled:
 * otherwise the listing stays cookie-less and does not lock a session file.
 */
function getCsrfToken(bool $isHttps): string {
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

function safeLoadXml(string $xml) {
    // UTF-16 (allowed by EPUB 2) would hide a DOCTYPE from the check below: convert it first.
    $b2 = substr($xml, 0, 2);
    $from = ($b2 === "\xFF\xFE" || $b2 === "<\x00") ? 'UTF-16LE' : (($b2 === "\xFE\xFF" || $b2 === "\x00<") ? 'UTF-16BE' : '');
    if ($from !== '') {
        if (!function_exists('mb_convert_encoding')) return false;
        $xml = (string) @mb_convert_encoding(preg_replace('/^\xFF\xFE|^\xFE\xFF/', '', $xml), 'UTF-8', $from);
        $xml = (string) preg_replace('/^(\s*<\?xml[^>]*?encoding\s*=\s*["\'])[\w.:-]+/i', '${1}utf-8', $xml);
    }
    // A DOCTYPE naming only an external DTD (old EPUB 2 / OEB) is harmless; internal subsets and ENTITY stay refused.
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

/** Reads one zip entry without ever holding more than $maxBytes (the size in the zip header can lie). */
function readZipBounded(ZipArchive $zip, $entry, int $maxBytes) {
    $stream = is_int($entry)
        ? (method_exists($zip, 'getStreamIndex') ? $zip->getStreamIndex($entry) : $zip->getStream((string) $zip->getNameIndex($entry)))
        : $zip->getStream($entry);
    if (!is_resource($stream)) return false;
    $buf = '';
    while (!feof($stream)) {
        $chunk = fread($stream, 65536);
        if ($chunk === false || strlen($buf) + strlen($chunk) > $maxBytes) { fclose($stream); return false; }
        $buf .= $chunk;
    }
    fclose($stream);
    return $buf;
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
    // Pixel flood: decoding takes about 5 bytes per pixel; 16 megapixels (80 MB) fits the usual 128 MB limit.
    if ($w <= 0 || $h <= 0 || $w > 8000 || $h > 8000 || ($w * $h) > 16000000) {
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
                    $parts = [];
                    foreach (explode('/', $inner) as $seg) {
                        if ($seg === '' || $seg === '.') continue;
                        if ($seg === '..') { array_pop($parts); continue; }
                        $parts[] = $seg;
                    }
                    return $readEntry(implode('/', $parts), basename($m[1]));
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
    $containerXml = readZipBounded($zip, 'META-INF/container.xml', 512 * 1024);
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
            $opfXml = readZipBounded($zip, $opfPath, 5 * 1024 * 1024);
            if (is_string($opfXml)) {
                $opf = safeLoadXml($opfXml);
                if ($opf) {
                    $readEntry = static function (string $fullCover, string $coverHref) use ($zip) {
                        $raw = readZipBounded($zip, $fullCover, 20 * 1024 * 1024);
                        if (is_string($raw)) return $raw;
                        $limit = min($zip->numFiles, 5000);
                        for ($i = 0; $i < $limit; $i++) {
                            $n = $zip->getNameIndex($i);
                            if (is_string($n) && (strcasecmp($n, $fullCover) === 0 || strcasecmp(basename($n), basename($coverHref)) === 0)) {
                                $raw = readZipBounded($zip, $i, 20 * 1024 * 1024);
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
$cacheDir = __DIR__ . '/covers';
if (!is_dir($cacheDir)) {
    @mkdir($cacheDir, 0755, true);
}
if (is_dir($cacheDir) && !is_file($cacheDir . '/.htaccess')) {
    @file_put_contents(
        $cacheDir . '/.htaccess',
        "Options -Indexes\n<Files \"*\">\n    <IfModule mod_authz_core.c>\n        Require all denied\n    </IfModule>\n    <IfModule !mod_authz_core.c>\n        Order allow,deny\n        Deny from all\n    </IfModule>\n</Files>\n<FilesMatch \"^[a-f0-9]{32}\\.jpg$\">\n    <IfModule mod_authz_core.c>\n        Require all granted\n    </IfModule>\n    <IfModule !mod_authz_core.c>\n        Order allow,deny\n        Allow from all\n    </IfModule>\n</FilesMatch>\n",
        LOCK_EX
    );
}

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

            $books[] = [
                'name' => $name,
                'title' => (string) ($info['title'] ?? $name),
                'author' => (string) ($info['author'] ?? ''),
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
    'csrfToken' => ($uploadEnabled && isset($_GET['csrf'])) ? getCsrfToken($isHttps) : '',
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

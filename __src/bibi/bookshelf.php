<?php
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-cache, must-revalidate');

$dir = realpath(__DIR__ . '/../bibi-bookshelf');
$cacheDir = __DIR__ . '/covers';
if (!is_dir($cacheDir)) {
    @mkdir($cacheDir, 0755, true);
}

function saveThumbnail($rawBytes, $destPath) {
    if (function_exists('imagecreatefromstring') && function_exists('imagejpeg')) {
        $img = @imagecreatefromstring($rawBytes);
        if ($img !== false) {
            $w = imagesx($img);
            $h = imagesy($img);
            $maxW = 240;
            if ($w > $maxW && $h > 0) {
                $newW = $maxW;
                $newH = (int) round($h * ($maxW / $w));
                $dst = imagecreatetruecolor($newW, $newH);
                imagecopyresampled($dst, $img, 0, 0, 0, 0, $newW, $newH, $w, $h);
                imagedestroy($img);
                $img = $dst;
            }
            $ok = @imagejpeg($img, $destPath, 82);
            imagedestroy($img);
            if ($ok) return true;
        }
    }
    return @file_put_contents($destPath, $rawBytes) !== false;
}

function extractEpubInfo($epubPath, $cacheDir, $hash) {
    $fallbackTitle = str_replace(['_', '-'], ' ', pathinfo($epubPath, PATHINFO_FILENAME));
    $info = ['title' => $fallbackTitle, 'author' => '', 'cover' => null];
    if (!class_exists('ZipArchive')) return $info;

    $zip = new ZipArchive();
    if ($zip->open($epubPath) !== true) return $info;

    $opfPath = null;
    $containerXml = $zip->getFromName('META-INF/container.xml');
    if ($containerXml !== false) {
        $cx = @simplexml_load_string($containerXml);
        if ($cx) {
            $cx->registerXPathNamespace('c', 'urn:oasis:names:tc:opendocument:xmlns:container');
            $rf = $cx->xpath('//c:rootfile/@full-path');
            if (!empty($rf)) $opfPath = (string) $rf[0];
        }
    }
    if (!$opfPath) {
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $n = $zip->getNameIndex($i);
            if (preg_match('/\.opf$/i', $n)) { $opfPath = $n; break; }
        }
    }

    if ($opfPath) {
        $opfXml = $zip->getFromName($opfPath);
        if ($opfXml !== false) {
            $opf = @simplexml_load_string($opfXml);
            if ($opf) {
                $dc = $opf->metadata->children('http://purl.org/dc/elements/1.1/');
                if (!empty($dc->title)) {
                    $t = trim((string) $dc->title[0]);
                    if ($t !== '') $info['title'] = $t;
                }
                if (!empty($dc->creator)) {
                    $a = trim((string) $dc->creator[0]);
                    if ($a !== '') $info['author'] = $a;
                }

                $coverId = null;
                foreach ($opf->metadata->meta as $meta) {
                    if (strtolower((string) $meta['name']) === 'cover') {
                        $coverId = (string) $meta['content'];
                        break;
                    }
                }

                $coverHref = null;
                $fallbackHref = null;
                foreach ($opf->manifest->item as $item) {
                    $id = (string) $item['id'];
                    $href = urldecode((string) $item['href']);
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
                    $raw = $zip->getFromName($fullCover);
                    if ($raw === false) {
                        // Case-insensitive / relative fallback
                        for ($i = 0; $i < $zip->numFiles; $i++) {
                            $n = $zip->getNameIndex($i);
                            if (strcasecmp($n, $fullCover) === 0 || strcasecmp(basename($n), basename($coverHref)) === 0) {
                                $raw = $zip->getFromIndex($i);
                                break;
                            }
                        }
                    }
                    if ($raw !== false && strlen($raw) > 100) {
                        $coverFile = $hash . '.jpg';
                        if (saveThumbnail($raw, $cacheDir . '/' . $coverFile)) {
                            $info['cover'] = 'covers/' . $coverFile;
                        }
                    }
                }
            }
        }
    }

    $zip->close();
    return $info;
}

$books = [];
if ($dir && is_dir($dir)) {
    foreach (glob($dir . '/*.epub') as $path) {
        $name = basename($path);
        $size = filesize($path);
        $mtime = filemtime($path);
        $hash = md5($name . '|' . $size . '|' . $mtime);
        $metaFile = $cacheDir . '/meta_' . $hash . '.json';

        $info = null;
        if (is_file($metaFile)) {
            $cached = @json_decode(@file_get_contents($metaFile), true);
            if (is_array($cached) && (!isset($cached['cover']) || $cached['cover'] === null || is_file(__DIR__ . '/' . $cached['cover']))) {
                $info = $cached;
            }
        }
        if (!$info) {
            $info = extractEpubInfo($path, $cacheDir, $hash);
            @file_put_contents($metaFile, json_encode($info, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        }

        $books[] = [
            'name' => $name,
            'title' => $info['title'],
            'author' => $info['author'],
            'cover' => $info['cover'],
            'size' => $size,
            'mtime' => $mtime,
        ];
    }
    usort($books, function ($a, $b) {
        return strnatcasecmp($a['title'], $b['title']);
    });
}

echo json_encode(['books' => $books], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

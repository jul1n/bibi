<?php
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-cache, must-revalidate');

$dir = realpath(__DIR__ . '/../bibi-bookshelf');
$books = [];

if ($dir && is_dir($dir)) {
    foreach (glob($dir . '/*.epub') as $path) {
        $name = basename($path);
        $title = pathinfo($name, PATHINFO_FILENAME);
        $title = str_replace(['_', '-'], ' ', $title);
        $books[] = [
            'name' => $name,
            'title' => $title,
            'size' => filesize($path),
            'mtime' => filemtime($path),
        ];
    }
    usort($books, function ($a, $b) {
        return strcasecmp($a['name'], $b['name']);
    });
}

echo json_encode(['books' => $books], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

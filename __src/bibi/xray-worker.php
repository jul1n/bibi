<?php
declare(strict_types=1);

// CLI-only background worker for incremental EPUB X-Ray & Recap indexing.
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit;
}

@set_time_limit(0);

require_once __DIR__ . '/xray-lib.php';

$bookName = (string) ($argv[1] ?? '');
$previousBook = null;
$reset = false;
for ($i = 2; $i < $argc; $i++) {
    $arg = (string) $argv[$i];
    if (strpos($arg, '--previous=') === 0) {
        $previousBook = substr($arg, 11);
    } elseif ($arg === '--reset') {
        $reset = true;
    }
}

$epubPath = bibiXrayValidateBookName($bookName);
if ($epubPath === null) {
    fwrite(STDERR, "Usage: php xray-worker.php <book.epub> [--previous=<prev.epub>] [--reset]\n");
    exit(1);
}

$lockPath = privateDir() . DIRECTORY_SEPARATOR . '.xray-' . bibiXraySlug($bookName) . '.lock';
$lockFh = @fopen($lockPath, 'c+');
if (!$lockFh || !@flock($lockFh, LOCK_EX | LOCK_NB)) {
    fwrite(STDERR, "Already processing: {$bookName}\n");
    if ($lockFh) fclose($lockFh);
    exit(0);
}

try {
    bibiXrayInitCache($bookName, $previousBook, $reset);
    $spine = bibiXrayExtractSpine($epubPath);
    $total = count($spine);
    for ($step = 0; $step <= $total; $step++) {
        $data = bibiXrayProcessNextChapter($bookName, $spine);
        if (($data['status'] ?? '') === 'ready') break;
    }
    bibiAppendAuditLog('XRAY OK  ' . $bookName . ' (' . $total . ' chapitres)');
} catch (Throwable $e) {
    bibiAppendAuditLog('XRAY ERR ' . $bookName . ' : ' . $e->getMessage());
    fwrite(STDERR, 'Error: ' . $e->getMessage() . "\n");
    exit(1);
} finally {
    @flock($lockFh, LOCK_UN);
    fclose($lockFh);
}

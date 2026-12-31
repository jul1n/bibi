<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
@ini_set('display_errors', '0');

require_once __DIR__ . '/xray-lib.php';

function xrayFail(int $status, string $error): void {
    http_response_code($status);
    echo json_encode(['ok' => false, 'error' => $error], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function xrayOk(array $payload): void {
    echo json_encode(['ok' => true] + $payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function xrayRequireAuth(): void {
    $expectedToken = getConfiguredUploadToken();
    if ($expectedToken === '') {
        xrayFail(403, 'Server management is disabled (configure BIBI_UPLOAD_TOKEN or .bibi-secret.php)');
    }
    if (count(recentAuthFailures()) >= BIBI_MAX_AUTH_FAILURES) {
        header('Retry-After: ' . BIBI_AUTH_FAILURE_WINDOW);
        xrayFail(429, 'Too many failed attempts, try again later');
    }
    $clientIp = (string) ($_SERVER['REMOTE_ADDR'] ?? '?');
    $providedToken = $_SERVER['HTTP_X_BIBI_TOKEN'] ?? '';
    if (!is_string($providedToken) || !hash_equals($expectedToken, trim($providedToken))) {
        recordAuthFailure();
        bibiAppendAuditLog('REFUSÉ   X-Ray : jeton invalide (adresse ' . $clientIp . ')');
        xrayFail(401, 'Unauthorized');
    }
    bibiStartSession();
    $expectedCsrf = $_SESSION['bibi_csrf_token'] ?? '';
    $providedCsrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($expectedCsrf) || $expectedCsrf === '' || !is_string($providedCsrf) || !hash_equals($expectedCsrf, $providedCsrf)) {
        bibiAppendAuditLog('REFUSÉ   X-Ray : jeton CSRF invalide (adresse ' . $clientIp . ')');
        xrayFail(403, 'Invalid CSRF token');
    }
    session_write_close();
    clearAuthFailures();
}

function xrayReadJsonBody(): array {
    $raw = @file_get_contents('php://input', false, null, 0, 16385);
    if (!is_string($raw) || trim($raw) === '') return [];
    if (strlen($raw) > 16384) xrayFail(400, 'Payload too large');
    $decoded = @json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$action = (string) ($_GET['action'] ?? '');

// --- Public read-only config view (never exposes keys) ---
if ($method === 'GET' && $action === 'config') {
    xrayOk(['config' => bibiPublicAiConfig()]);
}

// --- Authenticated config save (provider, model, Ollama URL, OpenAI/Gemini/Claude keys) ---
if ($method === 'POST' && $action === 'save_config') {
    xrayRequireAuth();
    $body = xrayReadJsonBody();
    try {
        $saved = bibiSaveAiConfig($body);
        bibiAppendAuditLog('IA CFG   fournisseur=' . $saved['provider']);
        xrayOk(['config' => bibiPublicAiConfig($saved)]);
    } catch (Throwable $e) {
        xrayFail(400, $e->getMessage());
    }
}

$book = (string) ($_GET['book'] ?? '');
$body = ($method === 'POST') ? xrayReadJsonBody() : [];
if ($book === '' && isset($body['book']) && is_string($body['book'])) {
    $book = $body['book'];
}
if ($action === '' && isset($body['action']) && is_string($body['action'])) {
    $action = $body['action'];
}

if (bibiXrayValidateBookName($book) === null) {
    xrayFail(400, 'Invalid or missing book');
}

$cfg = bibiLoadAiConfig();
$canGenerate = (getConfiguredUploadToken() !== '') && bibiAiIsConfigured($cfg);

// --- GET ?action=status&book=<name> ---
if ($method === 'GET' && $action === 'status') {
    $data = bibiXrayLoadCache($book);
    if (!$data) {
        xrayOk([
            'status' => 'none',
            'total_chapters' => 0,
            'processed_chapters' => 0,
            'previous_book_id' => null,
            'canGenerate' => $canGenerate,
            'canExec' => bibiXrayCanExecBackground(),
        ]);
    }
    xrayOk([
        'status' => (string) ($data['status'] ?? 'none'),
        'error' => (string) ($data['error'] ?? ''),
        'total_chapters' => (int) ($data['total_chapters'] ?? 0),
        'processed_chapters' => (int) ($data['processed_chapters'] ?? 0),
        'previous_book_id' => $data['previous_book_id'] ?? null,
        'canGenerate' => $canGenerate,
        'canExec' => bibiXrayCanExecBackground(),
    ]);
}

// --- GET ?action=data&book=<name>&chapter=<index> (strictly anti-spoiler) ---
if ($method === 'GET' && $action === 'data') {
    $chapter = max(0, (int) ($_GET['chapter'] ?? 0));
    $data = bibiXrayLoadCache($book);
    if (!$data) {
        xrayOk([
            'status' => 'none',
            'chapter' => $chapter,
            'total_chapters' => 0,
            'processed_chapters' => 0,
            'previous_book_id' => null,
            'summaries' => [],
            'fluid_recap' => '',
            'entities' => [],
            'canGenerate' => $canGenerate,
        ]);
    }
    $proj = bibiXrayFilterForChapter($data, $chapter);
    $proj['canGenerate'] = $canGenerate;
    $proj['error'] = (string) ($data['error'] ?? '');
    xrayOk($proj);
}

// --- POST ?action=generate&book=<name> (launches async worker or falls back to step mode) ---
if ($method === 'POST' && $action === 'generate') {
    xrayRequireAuth();
    if (!bibiAiIsConfigured($cfg)) {
        xrayFail(400, 'AI provider is not configured');
    }
    $prevBook = isset($body['previous_book']) && is_string($body['previous_book']) && $body['previous_book'] !== ''
        ? $body['previous_book']
        : null;
    if ($prevBook !== null && bibiXrayValidateBookName($prevBook) === null) {
        xrayFail(400, 'Invalid previous book');
    }
    $reset = !empty($body['reset']);
    $data = bibiXrayInitCache($book, $prevBook, $reset);

    if (bibiXrayCanExecBackground()) {
        $worker = __DIR__ . DIRECTORY_SEPARATOR . 'xray-worker.php';
        $args = escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg($worker) . ' ' . escapeshellarg($book);
        if ($prevBook !== null) $args .= ' ' . escapeshellarg('--previous=' . $prevBook);
        if ($reset) $args .= ' --reset';
        if (DIRECTORY_SEPARATOR === '\\') {
            @pclose(@popen('start /B "" ' . $args . ' > NUL 2>&1', 'r'));
        } else {
            @exec($args . ' > /dev/null 2>&1 &');
        }
        bibiAppendAuditLog('XRAY GO  ' . $book . ' (async)');
        xrayOk([
            'mode' => 'async',
            'status' => 'processing',
            'total_chapters' => $data['total_chapters'],
            'processed_chapters' => $data['processed_chapters'],
        ]);
    }

    bibiAppendAuditLog('XRAY GO  ' . $book . ' (step)');
    xrayOk([
        'mode' => 'step',
        'status' => 'processing',
        'total_chapters' => $data['total_chapters'],
        'processed_chapters' => $data['processed_chapters'],
    ]);
}

// --- POST ?action=step&book=<name> (shared-hosting fallback: processes 1 chapter per call) ---
if ($method === 'POST' && $action === 'step') {
    xrayRequireAuth();
    if (!bibiAiIsConfigured($cfg)) {
        xrayFail(400, 'AI provider is not configured');
    }
    @set_time_limit(200);
    try {
        $data = bibiXrayProcessNextChapter($book);
        xrayOk([
            'status' => $data['status'],
            'total_chapters' => $data['total_chapters'],
            'processed_chapters' => $data['processed_chapters'],
        ]);
    } catch (Throwable $e) {
        xrayFail(502, $e->getMessage());
    }
}

// --- POST ?action=recap&book=<name>&chapter=<index> (fluid "Previously in..." recap, cached) ---
if ($method === 'POST' && $action === 'recap') {
    xrayRequireAuth();
    if (!bibiAiIsConfigured($cfg)) {
        xrayFail(400, 'AI provider is not configured');
    }
    $chapter = max(0, (int) ($_GET['chapter'] ?? ($body['chapter'] ?? 0)));
    $data = bibiXrayLoadCache($book);
    if (!$data) xrayFail(404, 'Book not indexed yet');

    $proj = bibiXrayFilterForChapter($data, $chapter);
    if ($proj['fluid_recap'] !== '') {
        xrayOk(['chapter' => $chapter, 'fluid_recap' => $proj['fluid_recap'], 'cached' => true]);
    }
    if (empty($proj['summaries'])) {
        xrayOk(['chapter' => $chapter, 'fluid_recap' => '', 'cached' => false]);
    }

    $lines = [];
    foreach ($proj['summaries'] as $s) {
        $lines[] = $s['title'] . ' : ' . $s['summary'];
    }
    $title = (string) ($data['title'] ?? $book);
    $lang = (string) ($data['language'] ?? 'fr');
    $sys = "Tu es un assistant de lecture strictement anti-spoiler.\n"
        . "Rédige un récapitulatif fluide « Précédemment dans {$title}… » de 10 lignes maximum "
        . "en te basant UNIQUEMENT sur les résumés de chapitres fournis. N'ajoute AUCUN fait extérieur. Langue : {$lang}.";
    try {
        $recapText = bibiAiCall($cfg, $sys, implode("\n", $lines), false);
        if (!is_array($data['recaps'] ?? null)) $data['recaps'] = [];
        $data['recaps'][(string) $chapter] = $recapText;
        bibiXraySaveCache($book, $data);
        xrayOk(['chapter' => $chapter, 'fluid_recap' => $recapText, 'cached' => false]);
    } catch (Throwable $e) {
        xrayFail(502, $e->getMessage());
    }
}

xrayFail(400, 'Unknown action');

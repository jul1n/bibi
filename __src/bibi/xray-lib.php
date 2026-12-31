<?php
declare(strict_types=1);

// Shared X-Ray & Recap helpers (never executed directly over HTTP).
if (PHP_SAPI !== 'cli' && realpath((string) ($_SERVER['SCRIPT_FILENAME'] ?? '')) === __FILE__) {
    http_response_code(403);
    exit;
}

require_once __DIR__ . '/bibi-common.php';

const BIBI_XRAY_CACHE_DIR = __DIR__ . '/xray-cache';
const BIBI_XRAY_AI_CONFIG_FILE = __DIR__ . '/xray-cache/ai-config.json';
const BIBI_XRAY_CHUNK_CHARS = 14000;
const BIBI_XRAY_MIN_WORDS = 60;

function bibiEnsureXrayCacheDir(): string {
    $dir = BIBI_XRAY_CACHE_DIR;
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    if (is_dir($dir) && !is_file($dir . '/.htaccess')) {
        @file_put_contents(
            $dir . '/.htaccess',
            "Options -Indexes\n<IfModule mod_authz_core.c>\n    Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n    Order allow,deny\n    Deny from all\n</IfModule>\n",
            LOCK_EX
        );
    }
    return $dir;
}

function bibiXrayValidateBookName(string $book): ?string {
    if ($book === '' || $book[0] === '.' || $book === '__samples'
        || basename($book) !== $book
        || strpos($book, '/') !== false || strpos($book, '\\') !== false
        || preg_match('/[\x00-\x1F\x7F]/', $book)
        || !preg_match('/\.epub$/i', $book)) {
        return null;
    }
    $bookshelfDir = realpath(__DIR__ . '/../bibi-bookshelf');
    if ($bookshelfDir === false || !is_dir($bookshelfDir)) return null;
    $target = realpath($bookshelfDir . DIRECTORY_SEPARATOR . $book);
    if ($target === false || strpos($target, $bookshelfDir . DIRECTORY_SEPARATOR) !== 0 || !is_file($target)) {
        return null;
    }
    return $target;
}

function bibiXraySlug(string $bookName): string {
    $base = (string) preg_replace('/[^a-zA-Z0-9._-]/', '_', pathinfo($bookName, PATHINFO_FILENAME));
    $base = substr(trim($base, '._-'), 0, 60);
    if ($base === '') $base = 'book';
    return $base . '-' . substr(hash('sha256', $bookName), 0, 8);
}

function bibiXrayCachePath(string $bookName): string {
    return bibiEnsureXrayCacheDir() . DIRECTORY_SEPARATOR . bibiXraySlug($bookName) . '.json';
}

function bibiXrayDefaultModel(string $provider): string {
    switch ($provider) {
        case 'openai': return 'gpt-4o-mini';
        case 'gemini': return 'gemini-2.5-flash';
        case 'claude': return 'claude-haiku-4-5-20251001';
        case 'ollama':
        default: return 'qwen3.5:4b';
    }
}

/** Loads AI provider config (UI ai-config.json merged over .bibi-secret.php and env vars). */
function bibiLoadAiConfig(): array {
    $secret = bibiLoadSecretConfig();
    $env = static function (string $key, string $secretKey = '', string $default = '') use ($secret): string {
        $v = getenv($key);
        if (is_string($v) && trim($v) !== '') return trim($v);
        if ($secretKey !== '' && isset($secret[$secretKey]) && is_string($secret[$secretKey]) && trim($secret[$secretKey]) !== '') {
            return trim($secret[$secretKey]);
        }
        return $default;
    };

    $cfg = [
        'provider' => $env('BIBI_AI_PROVIDER', 'ai_provider', ''),
        'ollama_url' => $env('BIBI_OLLAMA_URL', 'ollama_url', ''),
        'ollama_model' => $env('BIBI_OLLAMA_MODEL', 'ollama_model', 'qwen3.5:4b'),
        'openai_api_key' => $env('BIBI_OPENAI_API_KEY', 'openai_api_key', ''),
        'openai_model' => $env('BIBI_OPENAI_MODEL', 'openai_model', 'gpt-4o-mini'),
        'gemini_api_key' => $env('BIBI_GEMINI_API_KEY', 'gemini_api_key', ''),
        'gemini_model' => $env('BIBI_GEMINI_MODEL', 'gemini_model', 'gemini-2.5-flash'),
        'claude_api_key' => $env('BIBI_CLAUDE_API_KEY', 'claude_api_key', ''),
        'claude_model' => $env('BIBI_CLAUDE_MODEL', 'claude_model', 'claude-haiku-4-5-20251001'),
    ];

    if (is_file(BIBI_XRAY_AI_CONFIG_FILE) && is_readable(BIBI_XRAY_AI_CONFIG_FILE)) {
        $saved = @json_decode((string) @file_get_contents(BIBI_XRAY_AI_CONFIG_FILE), true);
        if (is_array($saved)) {
            foreach (array_keys($cfg) as $k) {
                if (isset($saved[$k]) && is_string($saved[$k]) && trim($saved[$k]) !== '') {
                    $cfg[$k] = trim($saved[$k]);
                }
            }
        }
    }

    if ($cfg['provider'] === '') {
        if ($cfg['ollama_url'] !== '') $cfg['provider'] = 'ollama';
        elseif ($cfg['openai_api_key'] !== '') $cfg['provider'] = 'openai';
        elseif ($cfg['gemini_api_key'] !== '') $cfg['provider'] = 'gemini';
        elseif ($cfg['claude_api_key'] !== '') $cfg['provider'] = 'claude';
        else $cfg['provider'] = 'ollama';
    }
    if (!in_array($cfg['provider'], ['ollama', 'openai', 'gemini', 'claude'], true)) {
        $cfg['provider'] = 'ollama';
    }
    return $cfg;
}

function bibiAiIsConfigured(array $cfg): bool {
    switch ($cfg['provider']) {
        case 'ollama': return $cfg['ollama_url'] !== '';
        case 'openai': return $cfg['openai_api_key'] !== '';
        case 'gemini': return $cfg['gemini_api_key'] !== '';
        case 'claude': return $cfg['claude_api_key'] !== '';
        default: return false;
    }
}

/** Safe public view of AI config (never exposes API keys). */
function bibiPublicAiConfig(?array $cfg = null): array {
    $cfg = $cfg ?? bibiLoadAiConfig();
    $mask = static function (string $k): string {
        $len = strlen($k);
        if ($len === 0) return '';
        if ($len <= 8) return '••••';
        return substr($k, 0, 4) . '…' . substr($k, -4);
    };
    $p = $cfg['provider'];
    return [
        'provider' => $p,
        'configured' => bibiAiIsConfigured($cfg),
        'ollama_url' => $cfg['ollama_url'],
        'ollama_model' => $cfg['ollama_model'],
        'openai_model' => $cfg['openai_model'],
        'gemini_model' => $cfg['gemini_model'],
        'claude_model' => $cfg['claude_model'],
        'keys' => [
            'openai' => $cfg['openai_api_key'] !== '' ? $mask($cfg['openai_api_key']) : '',
            'gemini' => $cfg['gemini_api_key'] !== '' ? $mask($cfg['gemini_api_key']) : '',
            'claude' => $cfg['claude_api_key'] !== '' ? $mask($cfg['claude_api_key']) : '',
        ],
    ];
}

function bibiSaveAiConfig(array $input): array {
    bibiEnsureXrayCacheDir();
    $lockPath = privateDir() . DIRECTORY_SEPARATOR . '.xray-config.lock';
    $fh = @fopen($lockPath, 'c+');
    if (!$fh) throw new RuntimeException('Unable to lock AI config');
    try {
        @flock($fh, LOCK_EX);
        $current = is_file(BIBI_XRAY_AI_CONFIG_FILE)
            ? (@json_decode((string) @file_get_contents(BIBI_XRAY_AI_CONFIG_FILE), true) ?: [])
            : [];
        if (!is_array($current)) $current = [];

        $provider = strtolower(trim((string) ($input['provider'] ?? ($current['provider'] ?? 'ollama'))));
        if (!in_array($provider, ['ollama', 'openai', 'gemini', 'claude'], true)) {
            throw new InvalidArgumentException('Invalid AI provider');
        }
        $current['provider'] = $provider;

        $cleanModel = static function ($val, string $fallback): string {
            $s = trim((string) preg_replace('/[^a-zA-Z0-9._:\/-]/', '', (string) $val));
            return $s !== '' ? substr($s, 0, 120) : $fallback;
        };

        if (array_key_exists('ollama_url', $input)) {
            $u = trim((string) $input['ollama_url']);
            if ($u !== '' && !preg_match('#^https?://[a-zA-Z0-9.\-:\[\]]+(?:/[^\s\x00-\x1F]*)?$#', $u)) {
                throw new InvalidArgumentException('Invalid Ollama URL');
            }
            $current['ollama_url'] = rtrim($u, '/');
        }
        if (array_key_exists('ollama_model', $input)) $current['ollama_model'] = $cleanModel($input['ollama_model'], 'qwen3.5:4b');
        if (array_key_exists('openai_model', $input)) $current['openai_model'] = $cleanModel($input['openai_model'], 'gpt-4o-mini');
        if (array_key_exists('gemini_model', $input)) $current['gemini_model'] = $cleanModel($input['gemini_model'], 'gemini-2.5-flash');
        if (array_key_exists('claude_model', $input)) $current['claude_model'] = $cleanModel($input['claude_model'], 'claude-haiku-4-5-20251001');

        foreach (['openai_api_key', 'gemini_api_key', 'claude_api_key'] as $keyField) {
            if (array_key_exists($keyField, $input) && is_string($input[$keyField])) {
                $val = trim((string) preg_replace('/[\r\n\x00]+/', '', $input[$keyField]));
                if ($val === '__CLEAR__') {
                    unset($current[$keyField]);
                } elseif ($val !== '') {
                    $current[$keyField] = substr($val, 0, 300);
                }
            }
        }

        $encoded = json_encode($current, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
        if (!is_string($encoded) || !atomicWriteFile(BIBI_XRAY_AI_CONFIG_FILE, $encoded . "\n")) {
            throw new RuntimeException('Unable to write AI config');
        }
        @chmod(BIBI_XRAY_AI_CONFIG_FILE, 0600);
        return bibiLoadAiConfig();
    } finally {
        @flock($fh, LOCK_UN);
        fclose($fh);
    }
}

/** Sends a chat completion request to Ollama, OpenAI, Gemini, or Claude via curl. */
function bibiAiCall(array $cfg, string $systemPrompt, string $userPrompt, bool $expectJson = true): string {
    if (!function_exists('curl_init')) {
        throw new RuntimeException('PHP curl extension is required for AI calls');
    }
    $provider = $cfg['provider'];
    $url = '';
    $headers = ['Content-Type: application/json'];
    $body = [];

    if ($provider === 'ollama') {
        $base = rtrim((string) $cfg['ollama_url'], '/');
        if ($base === '') throw new RuntimeException('Ollama URL not configured');
        $url = $base . '/api/chat';
        $body = [
            'model' => $cfg['ollama_model'] ?: 'qwen3.5:4b',
            'stream' => false,
            'think' => false,
            'options' => ['temperature' => 0.2],
            'messages' => [
                ['role' => 'system', 'content' => $systemPrompt],
                ['role' => 'user', 'content' => $userPrompt],
            ],
        ];
        if ($expectJson) $body['format'] = 'json';
    } elseif ($provider === 'openai') {
        if ($cfg['openai_api_key'] === '') throw new RuntimeException('OpenAI API key not configured');
        $url = 'https://api.openai.com/v1/chat/completions';
        $headers[] = 'Authorization: Bearer ' . $cfg['openai_api_key'];
        $body = [
            'model' => $cfg['openai_model'] ?: 'gpt-4o-mini',
            'temperature' => 0.2,
            'messages' => [
                ['role' => 'system', 'content' => $systemPrompt],
                ['role' => 'user', 'content' => $userPrompt],
            ],
        ];
        if ($expectJson) $body['response_format'] = ['type' => 'json_object'];
    } elseif ($provider === 'gemini') {
        if ($cfg['gemini_api_key'] === '') throw new RuntimeException('Gemini API key not configured');
        $model = rawurlencode($cfg['gemini_model'] ?: 'gemini-2.5-flash');
        $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . $model . ':generateContent';
        $headers[] = 'x-goog-api-key: ' . $cfg['gemini_api_key'];
        $body = [
            'systemInstruction' => ['parts' => [['text' => $systemPrompt]]],
            'contents' => [['role' => 'user', 'parts' => [['text' => $userPrompt]]]],
            'generationConfig' => [
                'temperature' => 0.2,
                'responseMimeType' => $expectJson ? 'application/json' : 'text/plain',
            ],
        ];
    } elseif ($provider === 'claude') {
        if ($cfg['claude_api_key'] === '') throw new RuntimeException('Claude API key not configured');
        $url = 'https://api.anthropic.com/v1/messages';
        $headers[] = 'x-api-key: ' . $cfg['claude_api_key'];
        $headers[] = 'anthropic-version: 2023-06-01';
        $body = [
            'model' => $cfg['claude_model'] ?: 'claude-haiku-4-5-20251001',
            'max_tokens' => 2048,
            'temperature' => 0.2,
            'system' => $systemPrompt,
            'messages' => [['role' => 'user', 'content' => $userPrompt]],
        ];
    } else {
        throw new RuntimeException('Unsupported AI provider');
    }

    $ch = curl_init($url);
    if ($ch === false) throw new RuntimeException('curl_init failed');
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_POSTFIELDS => (string) json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 180,
    ]);
    $raw = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);

    if (!is_string($raw) || $status < 200 || $status >= 300) {
        $msg = is_string($raw) ? substr(trim($raw), 0, 240) : $err;
        throw new RuntimeException('AI HTTP ' . $status . ': ' . $msg);
    }
    $decoded = @json_decode($raw, true);
    if (!is_array($decoded)) throw new RuntimeException('Invalid JSON from AI provider');

    if ($provider === 'ollama') {
        $text = (string) ($decoded['message']['content'] ?? '');
    } elseif ($provider === 'openai') {
        $text = (string) ($decoded['choices'][0]['message']['content'] ?? '');
    } elseif ($provider === 'gemini') {
        $text = (string) ($decoded['candidates'][0]['content']['parts'][0]['text'] ?? '');
    } else {
        $text = (string) ($decoded['content'][0]['text'] ?? '');
    }
    return trim($text);
}

/** Extracts a JSON object from an LLM response (handles optional ```json fences). */
function bibiExtractJsonObject(string $raw): ?array {
    $s = trim($raw);
    if (preg_match('/```(?:json)?\s*(\{[\s\S]*\})\s*```/i', $s, $m)) {
        $s = $m[1];
    } else {
        $first = strpos($s, '{');
        $last = strrpos($s, '}');
        if ($first !== false && $last !== false && $last > $first) {
            $s = substr($s, $first, $last - $first + 1);
        }
    }
    $decoded = @json_decode($s, true);
    return is_array($decoded) ? $decoded : null;
}

/** Extracts spine chapters in exact OPF order (0-based, matching Bibi I.PageObserver Item.Index). */
function bibiXrayExtractSpine(string $epubPath): array {
    $chapters = [];
    if (!class_exists('ZipArchive')) return $chapters;
    $zip = new ZipArchive();
    if ($zip->open($epubPath) !== true) return $chapters;

    $found = bibiOpenOpfFromZip($zip);
    if ($found) {
        [$opf, $opfPath] = $found;
        $opfDir = dirname($opfPath);
        $manifest = [];
        foreach ($opf->xpath('/*[local-name()="package"]/*[local-name()="manifest"]/*[local-name()="item"]') ?: [] as $item) {
            $id = (string) $item['id'];
            $href = rawurldecode((string) $item['href']);
            $mt = (string) $item['media-type'];
            if ($id !== '') $manifest[$id] = ['href' => $href, 'media-type' => $mt];
        }
        $idx = 0;
        foreach ($opf->xpath('/*[local-name()="package"]/*[local-name()="spine"]/*[local-name()="itemref"]') ?: [] as $ref) {
            $idref = (string) $ref['idref'];
            $entry = $manifest[$idref] ?? null;
            $title = 'Chapitre ' . ($idx + 1);
            $text = '';
            if ($entry && preg_match('/html|xml/i', $entry['media-type'])) {
                $href = $entry['href'];
                $full = ($opfDir === '.' || $opfDir === '') ? $href : $opfDir . '/' . $href;
                $full = normalizeZipPath($full);
                $rawHtml = readZipEntryBounded($zip, $full, 4 * 1024 * 1024);
                if (is_string($rawHtml) && $rawHtml !== '') {
                    if (preg_match('/<h[12][^>]*>(.*?)<\/h[12]>/is', $rawHtml, $hm)) {
                        $t = trim((string) preg_replace('/\s+/', ' ', strip_tags(html_entity_decode($hm[1], ENT_QUOTES | ENT_HTML5, 'UTF-8'))));
                        if ($t !== '' && strlen($t) <= 120) $title = $t;
                    } elseif (preg_match('/<title[^>]*>(.*?)<\/title>/is', $rawHtml, $tm)) {
                        $t = trim((string) preg_replace('/\s+/', ' ', strip_tags(html_entity_decode($tm[1], ENT_QUOTES | ENT_HTML5, 'UTF-8'))));
                        if ($t !== '' && strlen($t) <= 120 && stripos($t, 'untitled') === false) $title = $t;
                    }
                    $clean = (string) preg_replace('/<(script|style|head)[^>]*>[\s\S]*?<\/\1>/i', ' ', $rawHtml);
                    $clean = (string) preg_replace('/<\/(p|div|h[1-6]|li|br|tr)>/i', "\n", $clean);
                    $text = html_entity_decode(strip_tags($clean), ENT_QUOTES | ENT_HTML5, 'UTF-8');
                    $text = trim((string) preg_replace('/[ \t]+/', ' ', $text));
                    $text = (string) preg_replace('/\n{3,}/', "\n\n", $text);
                }
            }
            $words = $text !== '' ? count(preg_split('/\s+/u', $text, -1, PREG_SPLIT_NO_EMPTY) ?: []) : 0;
            $chapters[] = [
                'index' => $idx,
                'title' => $title,
                'text' => $text,
                'words' => $words,
            ];
            $idx++;
        }
    }
    $zip->close();
    return $chapters;
}

function bibiXraySplitChunks(string $text, int $maxChars = BIBI_XRAY_CHUNK_CHARS): array {
    if (strlen($text) <= $maxChars) return [$text];
    $paras = preg_split('/\n{2,}/', $text) ?: [$text];
    $chunks = [];
    $buf = '';
    foreach ($paras as $p) {
        if ($buf !== '' && (strlen($buf) + strlen($p) + 2) > $maxChars) {
            $chunks[] = $buf;
            $buf = $p;
        } else {
            $buf = $buf === '' ? $p : ($buf . "\n\n" . $p);
        }
    }
    if ($buf !== '') $chunks[] = $buf;
    return $chunks;
}

function bibiXrayAnalyzeChapterText(array $cfg, string $title, string $text, string $lang): array {
    $sys = "Tu es un assistant de lecture strictement anti-spoiler.\n"
        . "RÈGLE ABSOLUE : n'utilise JAMAIS tes connaissances préalables sur ce livre, sa suite ou ses personnages. "
        . "Extrais UNIQUEMENT les faits explicitement présents dans le texte fourni.\n"
        . "Réponds uniquement en JSON valide de la forme :\n"
        . '{"summary":"Résumé factuel en 3 à 5 phrases.","entities":[{"name":"Nom","type":"character|place|theme","note":"Ce qu\'on apprend dans ce passage (1 phrase)."}]}'
        . "\nTypes autorisés : character, place, theme. Maximum 10 entités majeures. Langue de réponse : " . ($lang !== '' ? $lang : 'fr') . ".";

    $chunks = bibiXraySplitChunks($text);
    $summaries = [];
    $entities = [];
    foreach ($chunks as $ci => $chunk) {
        $label = count($chunks) > 1 ? ($title . ' (partie ' . ($ci + 1) . '/' . count($chunks) . ')') : $title;
        $raw = bibiAiCall($cfg, $sys, "Passage : " . $label . "\n\n" . $chunk, true);
        $parsed = bibiExtractJsonObject($raw);
        if (!is_array($parsed)) continue;
        $sum = trim((string) ($parsed['summary'] ?? ''));
        if ($sum !== '') $summaries[] = $sum;
        if (isset($parsed['entities']) && is_array($parsed['entities'])) {
            foreach ($parsed['entities'] as $e) {
                if (!is_array($e)) continue;
                $name = trim((string) ($e['name'] ?? ''));
                $type = strtolower(trim((string) ($e['type'] ?? 'theme')));
                if (!in_array($type, ['character', 'place', 'theme'], true)) $type = 'theme';
                $note = trim((string) ($e['note'] ?? ($e['description_in_chapter'] ?? '')));
                if ($name !== '' && $note !== '') {
                    $entities[] = ['name' => $name, 'type' => $type, 'note' => $note];
                }
            }
        }
    }
    return [
        'summary' => implode(' ', $summaries),
        'entities' => $entities,
    ];
}

function bibiXrayLoadCache(string $bookName): ?array {
    $path = bibiXrayCachePath($bookName);
    if (!is_file($path)) return null;
    $decoded = @json_decode((string) @file_get_contents($path), true);
    return is_array($decoded) ? $decoded : null;
}

function bibiXraySaveCache(string $bookName, array $data): bool {
    $encoded = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
    return is_string($encoded) && atomicWriteFile(bibiXrayCachePath($bookName), $encoded . "\n");
}

function bibiXrayNormalizeKey(string $name): string {
    $s = function_exists('mb_strtolower') ? mb_strtolower(trim($name), 'UTF-8') : strtolower(trim($name));
    $s = (string) preg_replace('/\s+/u', ' ', $s);
    return $s;
}

/** Merges entities chronologically across a list of chapters (strictly anti-spoiler). */
function bibiXrayMergeEntities(array $chapters, int $maxChapterIndex, array $seedEntities = []): array {
    $map = [];
    foreach ($seedEntities as $se) {
        if (!is_array($se) || empty($se['name'])) continue;
        $k = bibiXrayNormalizeKey((string) $se['name']);
        if ($k === '') continue;
        $map[$k] = [
            'name' => (string) $se['name'],
            'type' => in_array($se['type'] ?? '', ['character', 'place', 'theme'], true) ? $se['type'] : 'theme',
            'first_chapter' => -1,
            'notes' => isset($se['notes']) && is_array($se['notes']) ? $se['notes'] : [],
        ];
    }
    foreach ($chapters as $ch) {
        if (!is_array($ch)) continue;
        $idx = (int) ($ch['index'] ?? 0);
        if ($idx > $maxChapterIndex) continue;
        $chTitle = (string) ($ch['title'] ?? ('Chapitre ' . ($idx + 1)));
        foreach ($ch['entities'] ?? [] as $e) {
            if (!is_array($e)) continue;
            $name = trim((string) ($e['name'] ?? ''));
            $note = trim((string) ($e['note'] ?? ''));
            if ($name === '' || $note === '') continue;
            $type = in_array($e['type'] ?? '', ['character', 'place', 'theme'], true) ? $e['type'] : 'theme';
            $k = bibiXrayNormalizeKey($name);
            if (!isset($map[$k])) {
                $map[$k] = [
                    'name' => $name,
                    'type' => $type,
                    'first_chapter' => $idx,
                    'notes' => [],
                ];
            }
            $map[$k]['notes'][] = [
                'chapter' => $idx,
                'chapter_title' => $chTitle,
                'note' => $note,
            ];
        }
    }
    $list = array_values($map);
    usort($list, static function (array $a, array $b): int {
        $c = count($b['notes']) <=> count($a['notes']);
        return $c !== 0 ? $c : strnatcasecmp($a['name'], $b['name']);
    });
    return $list;
}

/** Builds seed entities from a previous volume's completed X-Ray cache. */
function bibiXrayBuildSeedFromPrevious(string $prevBookName): array {
    $prev = bibiXrayLoadCache($prevBookName);
    if (!$prev || empty($prev['chapters'])) return [];
    $merged = bibiXrayMergeEntities($prev['chapters'], PHP_INT_MAX, $prev['seed_entities'] ?? []);
    $seed = [];
    foreach (array_slice($merged, 0, 40) as $ent) {
        $lastNotes = array_slice($ent['notes'], -2);
        $seed[] = [
            'name' => $ent['name'],
            'type' => $ent['type'],
            'notes' => array_map(static function (array $n) use ($prevBookName): array {
                return [
                    'chapter' => -1,
                    'chapter_title' => pathinfo($prevBookName, PATHINFO_FILENAME),
                    'note' => (string) ($n['note'] ?? ''),
                ];
            }, $lastNotes),
        ];
    }
    return $seed;
}

/** Initializes or resets the X-Ray cache file for a book. */
function bibiXrayInitCache(string $bookName, ?string $previousBook = null, bool $reset = false): array {
    $epubPath = bibiXrayValidateBookName($bookName);
    if ($epubPath === null) throw new InvalidArgumentException('Book not found');
    $spine = bibiXrayExtractSpine($epubPath);
    $existing = !$reset ? bibiXrayLoadCache($bookName) : null;
    if (is_array($existing) && ($existing['total_chapters'] ?? -1) === count($spine)) {
        if ($previousBook !== null && $previousBook !== '') {
            $existing['previous_book_id'] = $previousBook;
            $existing['seed_entities'] = bibiXrayBuildSeedFromPrevious($previousBook);
        }
        if (($existing['processed_chapters'] ?? 0) < count($spine)) {
            $existing['status'] = 'processing';
            $existing['error'] = '';
        }
        bibiXraySaveCache($bookName, $existing);
        return $existing;
    }

    $meta = bibiExtractEpubForKobo($epubPath, false);
    $data = [
        'book_id' => $bookName,
        'title' => (string) ($meta['title'] ?? $bookName),
        'language' => (string) ($meta['language'] ?? 'fr'),
        'previous_book_id' => ($previousBook !== null && $previousBook !== '') ? $previousBook : null,
        'seed_entities' => ($previousBook !== null && $previousBook !== '') ? bibiXrayBuildSeedFromPrevious($previousBook) : [],
        'status' => 'processing',
        'error' => '',
        'total_chapters' => count($spine),
        'processed_chapters' => 0,
        'updated_at' => time(),
        'chapters' => [],
        'recaps' => (object) [],
    ];
    bibiXraySaveCache($bookName, $data);
    return $data;
}

/** Processes the next unprocessed chapter for $bookName and saves progress atomically. */
function bibiXrayProcessNextChapter(string $bookName, ?array $spineCache = null): array {
    $epubPath = bibiXrayValidateBookName($bookName);
    if ($epubPath === null) throw new InvalidArgumentException('Book not found');
    $cfg = bibiLoadAiConfig();
    if (!bibiAiIsConfigured($cfg)) throw new RuntimeException('No AI provider configured');

    $data = bibiXrayLoadCache($bookName) ?? bibiXrayInitCache($bookName);
    $spine = $spineCache ?? bibiXrayExtractSpine($epubPath);
    $total = count($spine);
    $data['total_chapters'] = $total;

    $doneMap = [];
    foreach ($data['chapters'] ?? [] as $c) {
        if (is_array($c) && isset($c['index'])) $doneMap[(int) $c['index']] = true;
    }

    $nextIdx = null;
    for ($i = 0; $i < $total; $i++) {
        if (empty($doneMap[$i])) {
            $nextIdx = $i;
            break;
        }
    }

    if ($nextIdx === null) {
        $data['status'] = 'ready';
        $data['processed_chapters'] = $total;
        $data['updated_at'] = time();
        bibiXraySaveCache($bookName, $data);
        return $data;
    }

    $ch = $spine[$nextIdx];
    try {
        if ($ch['words'] < BIBI_XRAY_MIN_WORDS) {
            $result = ['summary' => '', 'entities' => []];
        } else {
            $result = bibiXrayAnalyzeChapterText($cfg, $ch['title'], $ch['text'], (string) ($data['language'] ?? 'fr'));
        }
        $data['chapters'][] = [
            'index' => $nextIdx,
            'title' => $ch['title'],
            'summary' => $result['summary'],
            'entities' => $result['entities'],
        ];
        usort($data['chapters'], static function (array $a, array $b): int {
            return ((int) $a['index']) <=> ((int) $b['index']);
        });
        $data['processed_chapters'] = count($data['chapters']);
        $data['status'] = ($data['processed_chapters'] >= $total) ? 'ready' : 'processing';
        $data['error'] = '';
        $data['updated_at'] = time();
        bibiXraySaveCache($bookName, $data);
        return $data;
    } catch (Throwable $e) {
        $data['status'] = 'error';
        $data['error'] = substr($e->getMessage(), 0, 240);
        $data['updated_at'] = time();
        bibiXraySaveCache($bookName, $data);
        throw $e;
    }
}

/** Strict anti-spoiler projection of X-Ray cache for a given chapter index. */
function bibiXrayFilterForChapter(array $data, int $chapterIndex): array {
    $chapters = is_array($data['chapters'] ?? null) ? $data['chapters'] : [];
    $prevSummaries = [];
    foreach ($chapters as $ch) {
        if (!is_array($ch)) continue;
        $idx = (int) ($ch['index'] ?? 0);
        if ($idx < $chapterIndex) {
            $sum = trim((string) ($ch['summary'] ?? ''));
            if ($sum !== '') {
                $prevSummaries[] = [
                    'index' => $idx,
                    'title' => (string) ($ch['title'] ?? ('Chapitre ' . ($idx + 1))),
                    'summary' => $sum,
                ];
            }
        }
    }
    $recaps = is_array($data['recaps'] ?? null) ? $data['recaps'] : [];
    $fluidRecap = isset($recaps[(string) $chapterIndex]) && is_string($recaps[(string) $chapterIndex])
        ? $recaps[(string) $chapterIndex]
        : '';

    return [
        'status' => (string) ($data['status'] ?? 'none'),
        'total_chapters' => (int) ($data['total_chapters'] ?? 0),
        'processed_chapters' => (int) ($data['processed_chapters'] ?? 0),
        'chapter' => $chapterIndex,
        'previous_book_id' => $data['previous_book_id'] ?? null,
        'summaries' => $prevSummaries,
        'fluid_recap' => $fluidRecap,
        'entities' => bibiXrayMergeEntities($chapters, $chapterIndex, is_array($data['seed_entities'] ?? null) ? $data['seed_entities'] : []),
    ];
}

function bibiXrayCanExecBackground(): bool {
    if (!function_exists('exec')) return false;
    $disabled = array_map('trim', explode(',', (string) ini_get('disable_functions')));
    if (in_array('exec', $disabled, true)) return false;
    $phpBin = PHP_BINARY;
    return is_string($phpBin) && $phpBin !== '' && is_file($phpBin) && is_executable($phpBin);
}

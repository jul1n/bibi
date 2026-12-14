#!/usr/bin/env python3
"""
Local regression and security verification suite for Bibi.

Zero external dependencies (Python 3 stdlib + local PHP + Node.js).
Runs static checks (php -l, node --check, build/cache invariants) and a full
local HTTP/PHP test suite against an isolated temporary copy of __dist/.

Usage:
    python tests/verify.py
    python tests/verify.py --php /path/to/php
"""
from __future__ import annotations

import argparse
import glob
import io
import json
import os
import re
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import zipfile
import zlib
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
DIST = REPO / "__dist"
SRC = REPO / "__src"
DUMMY_TOKEN = "local-verify-only-token-not-real"
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))

ROUTER_PHP = r"""<?php
$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$root = __DIR__ . '/site';
$file = realpath($root . $uri);

if (is_dir($root . $uri)) {
    $idx = realpath($root . rtrim($uri, '/') . '/index.html');
    if ($idx && strpos($idx, realpath($root)) === 0) {
        $file = $idx;
        $uri = rtrim($uri, '/') . '/index.html';
    }
}

$realRoot = realpath($root);
if (!$file || strpos($file, $realRoot) !== 0 || !is_file($file)) {
    http_response_code(404);
    echo "Not Found";
    exit;
}

$base = basename($file);
if (strpos($uri, '/bibi/logs/') === 0
    || (strpos($uri, '/bibi/covers/') === 0 && !preg_match('/^[a-f0-9]{32}\.jpg$/', $base))
    || preg_match('/^(\.bibi-secret\.php.*|bibi-common\.php|\.htaccess|\.user\.ini|meta_.*\.json|.*\.log(\.\d+)?|.*~|.*\.(bak|old|orig|swp|tmp))$/i', $base)) {
    http_response_code(403);
    echo "Forbidden";
    exit;
}

if (strpos($uri, '/bibi-bookshelf/') === 0) {
    if (preg_match('/\.(php\d?|phtml|phar|cgi|pl|py|sh|htaccess|user\.ini)$/i', $base)) {
        http_response_code(403);
        echo "Forbidden";
        exit;
    }
    header('X-Content-Type-Options: nosniff');
    header("Content-Security-Policy: default-src 'none'; sandbox; frame-ancestors 'none'");
    header('Referrer-Policy: strict-origin-when-cross-origin');
} elseif (strpos($uri, '/bibi/') === 0) {
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Permissions-Policy: geolocation=(), microphone=(), camera=()');
    header("Content-Security-Policy: default-src 'self' blob: data:; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' blob: data:; img-src 'self' data: blob:; font-src 'self' data: blob:; frame-src 'self' blob:; connect-src 'self' blob: data:; object-src 'none'; base-uri 'self'; frame-ancestors 'self';");
}

if (preg_match('/\.php$/i', $file) && strpos($uri, '/bibi/') === 0) {
    chdir(dirname($file));
    require $file;
    exit;
}

$ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
$mimes = [
    'html' => 'text/html; charset=utf-8',
    'js' => 'application/javascript; charset=utf-8',
    'css' => 'text/css; charset=utf-8',
    'json' => 'application/json; charset=utf-8',
    'webmanifest' => 'application/manifest+json; charset=utf-8',
    'woff2' => 'font/woff2',
    'png' => 'image/png',
    'jpg' => 'image/jpeg',
    'jpeg' => 'image/jpeg',
    'svg' => 'image/svg+xml',
    'epub' => 'application/epub+zip',
    'txt' => 'text/plain; charset=utf-8',
];
header('Content-Type: ' . ($mimes[$ext] ?? 'application/octet-stream'));
header('Accept-Ranges: bytes');
$size = filesize($file);
header("Content-Length: $size");
readfile($file);
"""


def find_php(explicit: str | None) -> tuple[str, list[str]]:
    candidates: list[str] = []
    if explicit:
        candidates.append(explicit)
    if os.environ.get("PHP_BIN"):
        candidates.append(os.environ["PHP_BIN"])
    which = shutil.which("php")
    if which:
        candidates.append(which)
    candidates.extend(sorted(glob.glob(r"C:\laragon\bin\php\php-*\php.exe"), reverse=True))
    for path in candidates:
        if path and Path(path).is_file():
            php_path = Path(path)
            args: list[str] = []
            ext_dir = php_path.parent / "ext"
            if ext_dir.is_dir():
                args.extend(["-d", f"extension_dir={ext_dir}"])
                for ext in ("gd", "zip", "fileinfo", "mbstring"):
                    if (ext_dir / f"php_{ext}.dll").is_file() or (ext_dir / f"{ext}.so").is_file():
                        args.extend(["-d", f"extension={ext}"])
            return str(php_path), args
    raise RuntimeError("PHP binary not found. Pass --php /path/to/php or set PHP_BIN.")


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def make_png(w: int = 16, h: int = 24) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    raw = b"".join(b"\x00" + b"\x8b\x3a\x2b" * w for _ in range(h))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")


def make_oversized_png_header() -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    ihdr = struct.pack(">IIBBBBB", 9000, 9000, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", b"") + chunk(b"IEND", b"")


def make_corrupt_png() -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    ihdr = struct.pack(">IIBBBBB", 16, 16, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", b"corrupted") + chunk(b"IEND", b"")


def make_1x1_gif() -> bytes:
    return (
        b"GIF89a\x01\x00\x01\x00\x80\x00\x00\xff\xff\xff\x00\x00\x00"
        b"!\xf9\x04\x01\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;"
    )


def make_epub(entries: list[tuple[str, bytes]]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, data in entries:
            comp = zipfile.ZIP_STORED if name == "mimetype" else zipfile.ZIP_DEFLATED
            zf.writestr(name, data, compress_type=comp)
    return buf.getvalue()


def multipart_body(field: str, filename: str, data: bytes) -> tuple[bytes, str]:
    boundary = "----BibiVerifyBoundary987654"
    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="{field}"; filename="{filename}"\r\n'
        f"Content-Type: application/epub+zip\r\n\r\n"
    ).encode("utf-8") + data + f"\r\n--{boundary}--\r\n".encode("utf-8")
    return body, f"multipart/form-data; boundary={boundary}"


def http_req(base: str, path: str, method: str = "GET", data: bytes | None = None, headers: dict | None = None):
    req = urllib.request.Request(base + path, data=data, method=method, headers=headers or {})
    try:
        with OPENER.open(req, timeout=15) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify Bibi build, PHP security, and EPUB sanitization.")
    parser.add_argument("--php", help="Path to PHP CLI executable")
    args = parser.parse_args()

    php_bin, php_ext_args = find_php(args.php)
    failures: list[tuple[str, str]] = []

    def check(name: str, cond: bool, detail: str = "") -> None:
        status = "PASS" if cond else "FAIL"
        print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))
        if not cond:
            failures.append((name, detail))

    # --- 1. Static syntax & build invariants ---
    php_files = sorted((SRC / "bibi").glob("*.php"))
    php_lint_errors = []
    for pf in php_files:
        res = subprocess.run([php_bin, "-l", str(pf)], capture_output=True, text=True)
        if res.returncode != 0:
            php_lint_errors.append(f"{pf.name}: {res.stdout}{res.stderr}")
    check(f"PHP syntax valid ({len(php_files)} files)", not php_lint_errors, "; ".join(php_lint_errors))

    check("__dist/bibi exists", (DIST / "bibi").is_dir())
    check("__dist/bibi/bibi-common.php packaged", (DIST / "bibi" / "bibi-common.php").is_file())
    check("__dist/bibi/manage-book.php packaged", (DIST / "bibi" / "manage-book.php").is_file())
    check("translations.json not duplicated in __dist", not (DIST / "bibi" / "resources" / "locales" / "translations.json").exists())
    check("__samples excluded from __dist/bibi-bookshelf", not (DIST / "bibi-bookshelf" / "__samples").exists())

    icons_woff2 = DIST / "bibi" / "resources" / "styles" / "fonts" / "MaterialIcons-Regular.woff2"
    check("MaterialIcons-Regular.woff2 subsetted (< 5 KiB)", icons_woff2.is_file() and icons_woff2.stat().st_size < 5000,
          f"{icons_woff2.stat().st_size if icons_woff2.is_file() else 0} B")

    index_html = (DIST / "bibi" / "index.html").read_text(encoding="utf-8")
    sw_js = (DIST / "bibi" / "sw.js").read_text(encoding="utf-8")
    check("bibi.js and presets/default.js have no ?v= query (preserves O.Biscuits.LabelBase)",
          'resources/scripts/bibi.js"' in index_html and "bibi.js?v=" not in index_html
          and 'presets/default.js"' in index_html and "default.js?v=" not in index_html)
    m_idx = re.search(r'bibi-enhancements\.js\?v=(\d+)', index_html)
    m_idx_css = re.search(r'bibi-enhancements\.css\?v=(\d+)', index_html)
    m_sw_cache = re.search(r"CACHE_NAME\s*=\s*'bibi-reader-v(\d+)'", sw_js)
    m_sw_shell = re.search(r"bibi-enhancements\.js\?v=(\d+)", sw_js)
    m_sw_css = re.search(r"bibi-enhancements\.css\?v=(\d+)", sw_js)
    check("index.html JS/CSS ?v=, sw.js CACHE_NAME, and SHELL_ASSETS versions aligned",
          bool(m_idx and m_idx_css and m_sw_cache and m_sw_shell and m_sw_css
               and m_idx.group(1) == m_idx_css.group(1) == m_sw_cache.group(1) == m_sw_shell.group(1) == m_sw_css.group(1)),
          f"js={m_idx.group(1) if m_idx else None} css={m_idx_css.group(1) if m_idx_css else None} cache={m_sw_cache.group(1) if m_sw_cache else None} sw_js={m_sw_shell.group(1) if m_sw_shell else None} sw_css={m_sw_css.group(1) if m_sw_css else None}")
    check("sw.js bypasses Range requests before .epub/shell caching (keeps on-the-fly 206 working)",
          sw_js.find("headers.has('Range')") != -1 and sw_js.find("headers.has('Range')") < sw_js.find("endsWith('.epub')"))
    if m_sw_cache:
        sw_ver = f"bibi-reader-v{m_sw_cache.group(1)}"
        rm_fr = (REPO / "README.md").read_text(encoding="utf-8")
        rm_en = (REPO / "README.en.md").read_text(encoding="utf-8")
        check("README.md and README.en.md match active SW version", sw_ver in rm_fr and sw_ver in rm_en, sw_ver)

    # Check translations.json completeness across all 12 languages and zero missing/orphan keys
    tr_data = json.loads((SRC / "bibi" / "resources" / "locales" / "translations.json").read_text(encoding="utf-8"))
    tr_langs = [k for k in tr_data.keys() if k != "_languages"]
    fr_keys = set(tr_data["fr"].keys())
    lang_diffs = [l for l in tr_langs if set(tr_data[l].keys()) != fr_keys]
    enh_src = (SRC / "bibi" / "resources" / "scripts" / "bibi-enhancements.js").read_text(encoding="utf-8")
    used_t = set(re.findall(r"\bt\(\s*['\"]([A-Za-z0-9_.-]+)['\"]", enh_src))
    missing_t = sorted(used_t - fr_keys)
    orphan_t = sorted(k for k in (fr_keys - used_t) if isinstance(tr_data["fr"][k], str) and k not in enh_src)
    check(f"translations.json consistent ({len(tr_langs)} languages x {len(fr_keys)} keys, 0 missing, 0 orphan)",
          not lang_diffs and not missing_t and not orphan_t,
          f"diffs={lang_diffs} missing={missing_t} orphan={orphan_t}")

    enh_dist = (DIST / "bibi" / "resources" / "scripts" / "bibi-enhancements.js").read_text(encoding="utf-8")
    check("bibi-enhancements.js has resolved TTS build hash (no raw __BIBI_TTS_HASH__/__webpack_hash__)",
          "__BIBI_TTS_HASH__" not in enh_dist and "__webpack_hash__" not in enh_dist and "bibi-tts.js?v=" in enh_dist)
    check("at-once.js built without JSZip (< 15 KiB)",
          (DIST / "bibi" / "extensions" / "extractor" / "at-once.js").stat().st_size < 15000,
          f"{(DIST / 'bibi' / 'extensions' / 'extractor' / 'at-once.js').stat().st_size} B")

    manifest_data = json.loads((DIST / "bibi" / "manifest.webmanifest").read_text(encoding="utf-8"))
    shortcuts = manifest_data.get("shortcuts") or []
    check("manifest.webmanifest declares valid PWA shortcuts",
          isinstance(shortcuts, list) and len(shortcuts) >= 3 and all(s.get("name") and s.get("url") for s in shortcuts),
          f"{len(shortcuts)} shortcuts")

    node_bin = shutil.which("node")
    if node_bin:
        js_files = sorted((DIST / "bibi").rglob("*.js"))
        js_errors = []
        for jf in js_files:
            res = subprocess.run([node_bin, "--check", str(jf)], capture_output=True, text=True)
            if res.returncode != 0:
                js_errors.append(f"{jf.relative_to(DIST)}: {res.stderr.strip()}")
        check(f"Node syntax check on built JS ({len(js_files)} files)", not js_errors, "; ".join(js_errors))

        # Unit test ZipReader on stored, deflated, and data-descriptor (12B & 16B) ZIPs
        zr_path = (SRC / "bibi" / "extensions" / "extractor" / "bibi-zip-loader" / "zip-reader.js").as_uri()
        zr_script = f"""
import ZipReader from {json.dumps(zr_path)};
import zlib from 'node:zlib';

function crc32(buf) {{
  let c = 0xffffffff;
  for (const b of buf) {{
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }}
  return (c ^ 0xffffffff) >>> 0;
}}

function buildZip(entries) {{
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const e of entries) {{
    const nameBuf = Buffer.from(e.name, 'utf8');
    const raw = Buffer.from(e.data);
    const comp = e.method === 8 ? zlib.deflateRawSync(raw) : raw;
    const crc = crc32(raw);
    const flags = 0x0800 | (e.dd ? 0x0008 : 0);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(flags, 6);
    lh.writeUInt16LE(e.method, 8);
    lh.writeUInt32LE(e.dd ? 0 : crc, 14);
    lh.writeUInt32LE(e.dd ? 0 : comp.length, 18);
    lh.writeUInt32LE(e.dd ? 0 : raw.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    let ddBuf = Buffer.alloc(0);
    if (e.dd === 12) {{
      ddBuf = Buffer.alloc(12);
      ddBuf.writeUInt32LE(crc, 0);
      ddBuf.writeUInt32LE(comp.length, 4);
      ddBuf.writeUInt32LE(raw.length, 8);
    }} else if (e.dd === 16) {{
      ddBuf = Buffer.alloc(16);
      ddBuf.writeUInt32LE(0x08074b50, 0);
      ddBuf.writeUInt32LE(crc, 4);
      ddBuf.writeUInt32LE(comp.length, 8);
      ddBuf.writeUInt32LE(raw.length, 12);
    }}
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(flags, 8);
    ch.writeUInt16LE(e.method, 10);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    locals.push(lh, nameBuf, comp, ddBuf);
    centrals.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + comp.length + ddBuf.length;
  }}
  const cdBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cdBuf, eocd]));
}}

const zipBytes = buildZip([
  {{ name: 'mimetype', data: 'application/epub+zip', method: 0, dd: 0 }},
  {{ name: 'OEBPS/ch1.xhtml', data: '<p>Bonjour élève</p>', method: 8, dd: 0 }},
  {{ name: 'OEBPS/dd12.txt', data: 'twelve-byte-descriptor', method: 8, dd: 12 }},
  {{ name: 'OEBPS/dd16.txt', data: 'sixteen-byte-descriptor', method: 8, dd: 16 }},
]);
const reader = new ZipReader(zipBytes);
const cdRange = reader.cdRange;
const names = reader.parseCD(zipBytes.subarray(cdRange.offset, cdRange.offset + cdRange.size));
if (names.length !== 4) throw new Error('Expected 4 entries');
const dec = new TextDecoder();
for (const [name, expected] of [
  ['mimetype', 'application/epub+zip'],
  ['OEBPS/ch1.xhtml', '<p>Bonjour élève</p>'],
  ['OEBPS/dd12.txt', 'twelve-byte-descriptor'],
  ['OEBPS/dd16.txt', 'sixteen-byte-descriptor'],
]) {{
  const r = reader.getRange(name);
  const out = dec.decode(await reader.getData(name, zipBytes.subarray(r.offset, r.offset + r.size + 1)));
  if (out !== expected) throw new Error(`Range mismatch for ${{name}}: got ${{out}}`);
}}
// Also test ZipReader.fromBuffer + readEntryFromBuffer (exact path used by at-once.js for local EPUBs)
const bufReader = ZipReader.fromBuffer(zipBytes);
for (const [name, expected] of [
  ['mimetype', 'application/epub+zip'],
  ['OEBPS/ch1.xhtml', '<p>Bonjour élève</p>'],
  ['OEBPS/dd12.txt', 'twelve-byte-descriptor'],
  ['OEBPS/dd16.txt', 'sixteen-byte-descriptor'],
]) {{
  const out = dec.decode(await bufReader.readEntryFromBuffer(zipBytes, bufReader.findEntry(name)));
  if (out !== expected) throw new Error(`Buffer mismatch for ${{name}}: got ${{out}}`);
}}
// Also test ZIP with >65 KiB trailing padding + decoy PK\\x05\\x06 signature inside file data
const decoyBytes = Buffer.from([0x50, 0x4b, 0x05, 0x06, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
const paddedZip = new Uint8Array(Buffer.concat([
  Buffer.from(buildZip([{{ name: 'OEBPS/decoy.bin', data: decoyBytes, method: 0, dd: 0 }}])),
  Buffer.alloc(70000, 0x00)
]));
const paddedReader = ZipReader.fromBuffer(paddedZip);
if (paddedReader.entries.length !== 1 || paddedReader.entries[0].name !== 'OEBPS/decoy.bin') {{
  throw new Error('Failed to parse padded/decoy ZIP');
}}
console.log('OK');
"""
        res = subprocess.run([node_bin, "--no-warnings", "--input-type=module", "-e", zr_script], capture_output=True, text=True)
        check("ZipReader unit test (on-the-fly & at-once paths: STORED, DEFLATE, 12B & 16B descriptors)",
              res.returncode == 0 and res.stdout.strip() == "OK", res.stderr.strip())

    # --- 2. Dynamic local PHP/HTTP test suite ---
    with tempfile.TemporaryDirectory(prefix="bibi-verify-") as tmp_str:
        tmp = Path(tmp_str)
        site = tmp / "site"
        shutil.copytree(DIST, site)
        (site / "bibi" / "logs").mkdir(parents=True, exist_ok=True)
        (site / "bibi" / "covers").mkdir(parents=True, exist_ok=True)
        (site / "bibi" / ".bibi-secret.php").write_text(
            f"<?php return ['upload_token' => '{DUMMY_TOKEN}'];\n", encoding="utf-8"
        )
        router = tmp / "router.php"
        router.write_text(ROUTER_PHP, encoding="utf-8")

        port = free_port()
        base = f"http://127.0.0.1:{port}"
        cmd = [php_bin, *php_ext_args, "-S", f"127.0.0.1:{port}", str(router)]
        proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(40):
                try:
                    http_req(base, "/bibi/bookshelf.php")
                    break
                except Exception:
                    time.sleep(0.1)

            def get_csrf_and_cookie():
                st, hdrs, body = http_req(base, "/bibi/bookshelf.php?csrf=1")
                assert st == 200, f"bookshelf ?csrf=1 returned {st}"
                j = json.loads(body.decode("utf-8"))
                cookie_hdr = hdrs.get("Set-Cookie") or hdrs.get("set-cookie") or ""
                session_cookie = cookie_hdr.split(";", 1)[0]
                assert j.get("csrfToken") and session_cookie.startswith("PHPSESSID=")
                return j["csrfToken"], session_cookie

            def upload(filename: str, epub_bytes: bytes, token: str, csrf: str, cookie: str):
                body, ctype = multipart_body("epub", filename, epub_bytes)
                return http_req(
                    base, "/bibi/sanitize-epub.php", method="POST", data=body,
                    headers={"Content-Type": ctype, "X-Bibi-Token": token, "X-CSRF-Token": csrf, "Cookie": cookie},
                )

            # Plain GET bookshelf.php
            st, hdrs, body = http_req(base, "/bibi/bookshelf.php")
            j = json.loads(body.decode("utf-8"))
            has_cookie = any(k.lower() == "set-cookie" for k in hdrs)
            check("bookshelf.php plain GET: no Set-Cookie, empty csrfToken",
                  st == 200 and not has_cookie and j["csrfToken"] == "" and j["uploadEnabled"] is True)

            # Direct access to bibi-common.php denied
            st, _, _ = http_req(base, "/bibi/bibi-common.php")
            check("Direct HTTP access to /bibi/bibi-common.php -> 403", st == 403, f"got {st}")

            # Method, auth, CSRF
            st, _, _ = http_req(base, "/bibi/sanitize-epub.php", method="GET")
            check("sanitize-epub.php GET -> 405", st == 405, f"got {st}")

            csrf, cookie = get_csrf_and_cookie()
            st, _, _ = upload("test.epub", b"not-a-zip", "wrong-token", csrf, cookie)
            check("Bad upload token -> 401", st == 401, f"got {st}")
            log_path = site / "bibi" / "logs" / "import.log"
            check("401 failure logged to import.log",
                  log_path.is_file() and "jeton d'import invalide" in log_path.read_text(encoding="utf-8"))
            check("Auth failure counter stored in bibi/logs/", len(list((site / "bibi" / "logs").glob("auth-*.json"))) == 1)

            st, _, _ = upload("test.epub", b"not-a-zip", DUMMY_TOKEN, "wrong-csrf", cookie)
            check("Bad CSRF token -> 403", st == 403, f"got {st}")

            # Comprehensive EPUB sanitization test
            png = make_png()
            woff2_bytes = (SRC / "bibi" / "resources" / "fonts" / "atkinson-hyperlegible-latin-400-normal.woff2").read_bytes()
            obf_font = b"\xFF\xFE\x12\x34\x56\x78" + b"\xAA\xBB" * 520

            container_xml = b"""<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>"""

            opf_good = b"""<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:uuid:11111111-2222-3333-4444-555555555555</dc:identifier>
    <dc:title>Livre Test &lt;/title&gt;&lt;b id=&quot;injected&quot;&gt;titre&lt;/b&gt;</dc:title>
    <dc:creator>Auteur Local</dc:creator>
    <dc:language>fr</dc:language>
    <meta name="cover" content="cov"/>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="c1" href="ch1+2.xhtml" media-type="application/xhtml+xml; charset=utf-8"/>
    <item id="c2" href="img-page.png" media-type="image/png"/>
    <item id="css" href="style.css" media-type="text/css"/>
    <item id="f1" href="atkinson.woff2" media-type="font/woff2"/>
    <item id="f2" href="obf.otf" media-type="font/otf"/>
    <item id="fbad" href="fakefont.woff2" media-type="font/woff2"/>
    <item id="wasm" href="module.wasm" media-type="application/wasm"/>
    <item id="cov" href="cover+1.png" media-type="image/png" properties="cover-image"/>
    <item id="gif1" href="anim.gif" media-type="image/gif"/>
    <item id="bigimg" href="huge.png" media-type="image/png"/>
    <item id="corrupt" href="broken.png" media-type="image/png"/>
    <item id="badimg" href="fake.png" media-type="image/png"/>
  </manifest>
  <spine><itemref idref="c1"/><itemref idref="c2"/></spine>
</package>"""

            nav_xhtml = b"""<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="fr">
<head><title>Sommaire</title></head>
<body><nav epub:type="toc"><ol><li><a href="ch1+2.xhtml">Chapitre Un</a></li></ol></nav></body>
</html>"""

            ch1_xhtml = b"""<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" lang="fr">
<head>
  <title>Chapitre 1</title>
  <meta HTTP-EQUIV="refresh" content="0;url=https://example.invalid/"/>
  <link rel="stylesheet" href="style.css"/>
  <link HREF="https://example.invalid/evil.css" rel="stylesheet" href="style.css"/>
  <style data-keep="ok" onclick="noop">body { color: #222; }</style>
</head>
<body>
  <h1>Chapitre Un</h1>
  <p><a href="https://example.org/wiki" ping="https://tracker.invalid/click">Lien web</a></p>
  <p><img src="https://tracker.invalid/pixel.png" alt="tracker"/><img src="img-page.png" srcset="img-page.png 1x, https://tracker.invalid/2x.png 2x" alt="local"/></p>
  <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">
    <image href="https://tracker.invalid/ext.png" width="10" height="10"/>
    <image href="img-page.png" width="10" height="10"/>
    <rect width="10" height="10" fill="url(https://tracker.invalid/g.svg#a)" stroke="url(#localGrad)"/>
  </svg>
</body>
</html>"""

            style_css = (
                b"@font-face { font-family: 'TestWoff2'; src: url('atkinson.woff2') format('woff2'); }\n"
                b'@import"https://example.invalid/a.css";\n'
                b"/* \" */ .x { background: url(/**/https://example.invalid/b.png); }\n"
                b'.y { background: url("\\68 ttps\\3a \\2f \\2f example.invalid/c.png"); }\n'
                b'.z { background: url("ht\\\ntps://example.invalid/d.png"); }\n'
                b'.w { background: url("/\\example.invalid/e.png"); }\n'
            )

            enc_idpf = b"""<?xml version="1.0" encoding="utf-8"?>
<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#">
  <enc:EncryptedData>
    <enc:EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/>
    <enc:CipherData><enc:CipherReference URI="OEBPS/obf.otf"/></enc:CipherData>
  </enc:EncryptedData>
</encryption>"""

            epub_good = make_epub([
                ("mimetype", b"application/epub+zip"),
                ("META-INF/container.xml", container_xml),
                ("meta-inf/encryption.xml", enc_idpf),
                ("OEBPS/content.opf", opf_good),
                ("OEBPS/nav.xhtml", nav_xhtml),
                ("OEBPS/ch1+2.xhtml", ch1_xhtml),
                ("OEBPS/img-page.png", png),
                ("OEBPS/cover+1.png", png),
                ("OEBPS/style.css", style_css),
                ("OEBPS/atkinson.woff2", woff2_bytes),
                ("OEBPS/obf.otf", obf_font),
                ("OEBPS/fakefont.woff2", b"NOT_A_VALID_FONT_FILE"),
                ("OEBPS/module.wasm", b"\x00asm\x01\x00\x00\x00"),
                ("OEBPS/anim.gif", make_1x1_gif()),
                ("OEBPS/huge.png", make_oversized_png_header()),
                ("OEBPS/broken.png", make_corrupt_png()),
                ("OEBPS/fake.png", b"definitely not a png image bytes"),
            ])

            st, _, body = upload("livre.php.epub", epub_good, DUMMY_TOKEN, csrf, cookie)
            j = json.loads(body.decode("utf-8"))
            check("Comprehensive EPUB accepted (200)", st == 200 and j.get("ok") is True, f"st={st} body={j}")
            saved_name = j.get("book", "")
            check("slugify strips internal dot (livre.php.epub -> livre-php.epub)", saved_name == "livre-php.epub", saved_name)

            with zipfile.ZipFile(site / "bibi-bookshelf" / saved_name, "r") as zf:
                names = set(zf.namelist())
                check("Chapter with '+' preserved", "OEBPS/ch1+2.xhtml" in names)
                check("WOFF2 font preserved", "OEBPS/atkinson.woff2" in names)
                check("Obfuscated font starting with \\xFF\\xFE preserved", "OEBPS/obf.otf" in names)
                check("Valid small GIF preserved", "OEBPS/anim.gif" in names)
                check("Fake non-obfuscated font dropped", "OEBPS/fakefont.woff2" not in names)
                check("Forbidden binary (.wasm) dropped", "OEBPS/module.wasm" not in names)
                check("Oversized pixel-flood PNG (>16 MP) dropped", "OEBPS/huge.png" not in names)
                check("Corrupt PNG dropped", "OEBPS/broken.png" not in names)
                check("Fake PNG dropped", "OEBPS/fake.png" not in names)

                ch1_out = zf.read("OEBPS/ch1+2.xhtml").decode("utf-8")
                check("<style onclick=...> stripped", "onclick" not in ch1_out.lower())
                check("<meta HTTP-EQUIV=refresh> stripped", "http-equiv" not in ch1_out.lower())
                check("Duplicate <link HREF=...> stripped", "example.invalid" not in ch1_out.lower())
                check("Clickable <a href=https://...> preserved", 'href="https://example.org/wiki"' in ch1_out)
                check("Auto-loaded external trackers stripped",
                      "tracker.invalid" not in ch1_out and "ping=" not in ch1_out.lower())
                check("Local image src and SVG local url(#localGrad) preserved",
                      'src="img-page.png"' in ch1_out and 'stroke="url(#localGrad)"' in ch1_out)

                css_out = zf.read("OEBPS/style.css").decode("utf-8")
                check("CSS external/obfuscated URLs & @import stripped",
                      "example.invalid" not in css_out and "@import" not in css_out.lower())
                check("Local @font-face WOFF2 URL preserved in CSS", "atkinson.woff2" in css_out)

            st2, _, body2 = upload("livre.php.epub", epub_good, DUMMY_TOKEN, csrf, cookie)
            j2 = json.loads(body2.decode("utf-8"))
            second_name = j2.get("book", "")
            check("Second upload with same name does not overwrite",
                  st2 == 200 and bool(second_name) and second_name != saved_name)

            st, _, body = http_req(base, "/bibi/bookshelf.php")
            bs = json.loads(body.decode("utf-8"))
            rec = [b for b in bs["books"] if b["name"] == saved_name]
            check("bookshelf.php lists book & generates cover+1.png thumbnail", len(rec) == 1 and bool(rec[0]["cover"]))

            # manage-book.php security & functional checks (Feature 1)
            def manage(payload: dict, token: str = DUMMY_TOKEN, csrf_tok: str = csrf):
                return http_req(
                    base, "/bibi/manage-book.php", method="POST",
                    data=json.dumps(payload).encode("utf-8"),
                    headers={
                        "Content-Type": "application/json; charset=utf-8",
                        "X-Bibi-Token": token,
                        "X-CSRF-Token": csrf_tok,
                        "Cookie": cookie,
                    },
                )

            st, _, _ = http_req(base, "/bibi/manage-book.php", method="GET")
            check("manage-book.php GET -> 405", st == 405, f"got {st}")
            st, _, _ = manage({"action": "delete", "book": second_name}, token="wrong-token")
            check("manage-book.php bad token -> 401", st == 401, f"got {st}")
            st, _, _ = manage({"action": "delete", "book": second_name}, csrf_tok="wrong-csrf")
            check("manage-book.php bad CSRF -> 403", st == 403, f"got {st}")
            st, _, _ = manage({"action": "delete", "book": "../bibi/index.html"})
            check("manage-book.php path traversal -> 400", st == 400, f"got {st}")
            st, _, _ = manage({"action": "delete", "book": "missing-book.epub"})
            check("manage-book.php missing book -> 404", st == 404, f"got {st}")

            st, _, body = manage({"action": "update_meta", "book": saved_name, "title": "Titre Corrigé", "author": "Auteur Corrigé"})
            jm = json.loads(body.decode("utf-8"))
            check("manage-book.php update_meta -> 200", st == 200 and jm.get("ok") is True, f"st={st} body={jm}")
            st, _, _ = http_req(base, "/bibi/covers/overrides.json")
            check("Direct HTTP access to /bibi/covers/overrides.json -> 403", st == 403, f"got {st}")
            st, _, body = http_req(base, "/bibi/bookshelf.php")
            bs2 = json.loads(body.decode("utf-8"))
            rec2 = [b for b in bs2["books"] if b["name"] == saved_name]
            check("bookshelf.php reflects overridden title & author",
                  len(rec2) == 1 and rec2[0]["title"] == "Titre Corrigé" and rec2[0]["author"] == "Auteur Corrigé", str(rec2))

            st, _, body = manage({"action": "delete", "book": second_name})
            jd = json.loads(body.decode("utf-8"))
            check("manage-book.php delete -> 200 & removes EPUB file",
                  st == 200 and jd.get("deleted") is True and not (site / "bibi-bookshelf" / second_name).exists())
            check("manage-book.php delete logged in import.log",
                  "SUPPRIMÉ " + second_name in log_path.read_text(encoding="utf-8"))

            # Structural refusals
            def upload_expect(label: str, entries: list[tuple[str, bytes]], expected_code: int) -> None:
                st_r, _, _ = upload("trap.epub", make_epub(entries), DUMMY_TOKEN, csrf, cookie)
                check(label, st_r == expected_code, f"got {st_r}")

            upload_expect("Zip Slip ('..') -> 400", [
                ("mimetype", b"application/epub+zip"), ("META-INF/container.xml", container_xml),
                ("OEBPS/content.opf", opf_good), ("OEBPS/ch1+2.xhtml", ch1_xhtml), ("../outside.txt", b"x"),
            ], 400)
            upload_expect("Duplicate entry (case diff) -> 400", [
                ("mimetype", b"application/epub+zip"), ("META-INF/container.xml", container_xml),
                ("OEBPS/content.opf", opf_good), ("OEBPS/ch1+2.xhtml", ch1_xhtml), ("oebps/CH1+2.xhtml", ch1_xhtml),
            ], 400)
            upload_expect("Empty spine -> 422", [
                ("mimetype", b"application/epub+zip"), ("META-INF/container.xml", container_xml),
                ("OEBPS/content.opf", opf_good.replace(b'<itemref idref="c1"/><itemref idref="c2"/>', b"")),
                ("OEBPS/ch1+2.xhtml", ch1_xhtml),
            ], 422)
            upload_expect("DRM encryption.xml -> 422", [
                ("mimetype", b"application/epub+zip"), ("META-INF/container.xml", container_xml),
                ("META-INF/encryption.xml", enc_idpf.replace(b"http://www.idpf.org/2008/embedding", b"http://www.w3.org/2001/04/xmlenc#aes128-cbc")),
                ("OEBPS/content.opf", opf_good), ("OEBPS/ch1+2.xhtml", ch1_xhtml),
            ], 422)
            upload_expect("Font obfuscation on .xhtml chapter -> 422", [
                ("mimetype", b"application/epub+zip"), ("META-INF/container.xml", container_xml),
                ("META-INF/encryption.xml", enc_idpf.replace(b"OEBPS/obf.otf", b"OEBPS/ch1+2.xhtml")),
                ("OEBPS/content.opf", opf_good), ("OEBPS/ch1+2.xhtml", ch1_xhtml),
            ], 422)
            upload_expect("Blocked root element -> 422", [
                ("mimetype", b"application/epub+zip"), ("META-INF/container.xml", container_xml),
                ("OEBPS/content.opf", opf_good),
                ("OEBPS/ch1+2.xhtml", b'<?xml version="1.0"?><script xmlns="http://www.w3.org/1999/xhtml">1</script>'),
            ], 422)

            deep_xml = b'<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><body>' + b"<div>" * 6000 + b"ok" + b"</div>" * 6000 + b"</body></html>"
            upload_expect("6000-level nested XML accepted -> 200", [
                ("mimetype", b"application/epub+zip"), ("META-INF/container.xml", container_xml),
                ("OEBPS/content.opf", opf_good), ("OEBPS/ch1+2.xhtml", deep_xml),
            ], 200)

            for _ in range(10):
                upload("x.epub", b"x", "wrong", csrf, cookie)
            st, hdrs, _ = upload("x.epub", b"x", "wrong", csrf, cookie)
            check("Rate limit -> 429 with Retry-After after 10 failures",
                  st == 429 and any(k.lower() == "retry-after" for k in hdrs), f"st={st}")
            st_m, _, _ = manage({"action": "delete", "book": saved_name})
            check("manage-book.php shares rate-limit counter -> 429", st_m == 429, f"got {st_m}")

            st, hdrs, _ = http_req(base, "/bibi/")
            csp = hdrs.get("Content-Security-Policy") or ""
            check("CSP on /bibi/: script-src 'self', frame-src 'self' blob:",
                  "script-src 'self';" in csp and "frame-src 'self' blob:;" in csp)

            st, hdrs, _ = http_req(base, f"/bibi-bookshelf/{saved_name}")
            bs_csp = hdrs.get("Content-Security-Policy") or ""
            check("Headers on /bibi-bookshelf/: nosniff + sandbox CSP",
                  hdrs.get("X-Content-Type-Options") == "nosniff" and "sandbox" in bs_csp)

            st, _, _ = http_req(base, "/bibi/logs/import.log")
            check("Direct access to /bibi/logs/import.log -> 403", st == 403, f"got {st}")
        finally:
            proc.terminate()
            try:
                proc.communicate(timeout=5)
            except Exception:
                proc.kill()

    print(f"\nSUMMARY: {len(failures)} failure(s).")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())

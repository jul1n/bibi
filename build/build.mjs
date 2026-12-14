#!/usr/bin/env node
/**
 * Build script for Bibi powered by esbuild + Sass (zero Webpack/Gulp/BrowserSync).
 *
 * Usage:
 *   node build/build.mjs                 # production build -> __dist/
 *   node build/build.mjs --dev           # development build with inline sourcemaps
 *   node build/build.mjs --watch         # rebuild automatically on changes in __src/
 *   node build/build.mjs --serve         # dev watch + static HTTP preview server
 *   node build/build.mjs --make-dress-template
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import * as esbuild from 'esbuild';
import * as sass from 'sass';

const require = createRequire(import.meta.url);
const Bibi = require('../bibi.info.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, Bibi.SRC);
const DIST = path.join(ROOT, Bibi.DIST);

const ARGS = new Set(process.argv.slice(2));
const IS_DEV = ARGS.has('--dev');
const IS_WATCH = ARGS.has('--watch') || ARGS.has('--serve');
const IS_SERVE = ARGS.has('--serve');

const BROWSER_TARGETS = ['es2020', 'chrome103', 'firefox113', 'safari16.4'];

if (ARGS.has('--make-dress-template')) {
    const stamp = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
        .toISOString().split('.')[0].replace(/[-:]/g, '').replace('T', '-');
    const from = path.join(SRC, 'bibi/wardrobe/_dress-codes');
    const to = path.join(SRC, 'bibi/wardrobe/DRESS-TEMPLATE-' + stamp);
    fs.cpSync(from, to, { recursive: true });
    console.log('Created dress template:', path.relative(ROOT, to));
    process.exit(0);
}

const JS_ENTRIES = [
    ['bibi/resources/scripts/bibi-tts.js', 'bibi/resources/scripts/bibi-tts.js'], // first: its hash is injected into bibi-enhancements.js
    ['bibi/and/jo.js', 'bibi/and/jo.js'],
    ['bibi/extensions/epubcfi.js', 'bibi/extensions/epubcfi.js'],
    ['bibi/extensions/extractor/at-once.js', 'bibi/extensions/extractor/at-once.js'],
    ['bibi/extensions/extractor/on-the-fly.js', 'bibi/extensions/extractor/on-the-fly.js'],
    ['bibi/extensions/extractor/on-the-fly.bibi-zip-loader.worker.js', 'bibi/extensions/extractor/bibi-zip-loader/worker.js'],
    ['bibi/extensions/sanitizer.js', 'bibi/extensions/sanitizer.js'],
    ['bibi/resources/scripts/bibi.js', 'bibi/resources/scripts/bibi.js'],
    ['bibi/resources/scripts/bibi-enhancements.js', 'bibi/resources/scripts/bibi-enhancements.js'],
];

const CSS_ENTRIES = [
    'bibi/resources/styles/bibi.css',
    'bibi/resources/styles/bibi-enhancements.css',
    'bibi-demo/embedding/index.css',
    ...Bibi.Dresses['custom-made'].map(d => `bibi/wardrobe/${d}/bibi.dress.css`),
];

const COPY_FROM_SRC = [
    'bibi/*.html',
    'bibi/*.php',
    'bibi/.htaccess',
    'bibi/.bibi-secret.php.example',
    'bibi/.user.ini',
    'bibi/sw.js',
    'bibi/manifest.webmanifest',
    'bibi/covers/.htaccess',
    'bibi/logs/.htaccess',
    'bibi/resources/icons/**',
    'bibi/resources/fonts/**',
    'bibi/resources/styles/fonts/MaterialIcons-Regular.woff2',
    'bibi/presets/*.js',
    'bibi-bookshelf/.htaccess',
    'bibi-demo/**/*.html',
];

const COPY_FROM_ROOT = [
    ['LICENSE', 'LICENSE'],
    ['LICENSE', 'bibi/LICENSE.txt'], // MIT: full notice travels with the deployed reader
    ['README.md', 'README.md'],
];

const CLEAN_PATTERNS = [
    '**/.DS_Store',
    '**/Thumbs.db',
    'LICENSE',
    '*.md',
    'bibi/*.html',
    'bibi/*.php',
    'bibi/.htaccess',
    'bibi/.bibi-secret.php.example',
    'bibi/.user.ini',
    'bibi/sw.js',
    'bibi/manifest.webmanifest',
    'bibi/covers/.htaccess',
    'bibi/logs/.htaccess',
    'bibi/and',
    'bibi/extensions',
    'bibi/presets',
    'bibi/resources',
    'bibi/wardrobe',
    'bibi-bookshelf/.htaccess',
    'bibi-bookshelf/__samples',
    'bibi-demo',
];

function cleanDist() {
    for (const pattern of CLEAN_PATTERNS) {
        for (const match of fs.globSync(pattern, { cwd: DIST })) {
            fs.rmSync(path.join(DIST, match), { recursive: true, force: true });
        }
    }
    for (const dir of ['bibi-bookshelf', 'bibi/covers', 'bibi/logs', 'bibi']) {
        const full = path.join(DIST, dir);
        try {
            if (fs.readdirSync(full).length === 0) fs.rmdirSync(full);
        } catch {}
    }
}

function copyStaticFiles() {
    for (const pattern of COPY_FROM_SRC) {
        const matches = fs.globSync(pattern, { cwd: SRC });
        for (const rel of matches) {
            const from = path.join(SRC, rel);
            if (fs.statSync(from).isDirectory()) continue;
            const to = path.join(DIST, rel);
            fs.mkdirSync(path.dirname(to), { recursive: true });
            fs.copyFileSync(from, to);
        }
    }
    for (const [srcRel, dstRel] of COPY_FROM_ROOT) {
        const from = path.join(ROOT, srcRel);
        const to = path.join(DIST, dstRel);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(from, to);
    }
}

function makeJsPlugins() {
    const versionTargets = new Set([
        path.resolve(SRC, 'bibi/and/jo.js'),
        path.resolve(SRC, 'bibi/resources/scripts/bibi.heart.js'),
    ]);
    const bookScssPath = path.resolve(SRC, 'bibi/resources/scripts/bibi.book.scss');
    const joScssPath = path.resolve(SRC, 'bibi/and/jo.scss');

    return [{
        name: 'bibi-js-transforms',
        setup(build) {
            build.onLoad({ filter: /\.(?:js)$/ }, async (args) => {
                if (!versionTargets.has(path.resolve(args.path))) return null;
                let contents = await fs.promises.readFile(args.path, 'utf8');
                contents = contents.replace(/____Bibi-Version____/ig, Bibi.version);
                if (IS_DEV) contents += '\nBibi.Dev = true;\n';
                return { contents, loader: 'js', resolveDir: path.dirname(args.path) };
            });

            build.onLoad({ filter: /\.scss$/ }, async (args) => {
                const resolved = path.resolve(args.path);
                const compiled = sass.compile(resolved, { style: IS_DEV ? 'expanded' : 'compressed', charset: false }).css;
                const minified = IS_DEV
                    ? compiled
                    : (await esbuild.transform(compiled, { loader: 'css', minify: true })).code.trim();

                if (resolved === bookScssPath) {
                    const cleanCss = minified.replace(/^\/\*![\s\S]*?\*\/\s*/, '');
                    return { contents: cleanCss, loader: 'text' };
                }
                if (resolved === joScssPath) {
                    // Injects frame styles on host pages embedding Bibi via jo.js (replaces style-loader).
                    const code = `const css = ${JSON.stringify(minified)};\n`
                        + `if (typeof document !== 'undefined' && document.head) {\n`
                        + `  const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);\n`
                        + `}\n`
                        + `module.exports = css;\n`;
                    return { contents: code, loader: 'js' };
                }
                return { contents: minified, loader: 'text' };
            });
        },
    }];
}

async function buildJsEntry(outRel, srcRel, extraDefine = {}) {
    const outfile = path.join(DIST, outRel);
    fs.mkdirSync(path.dirname(outfile), { recursive: true });
    const banner = !IS_DEV && Bibi.Banners[outRel] ? Bibi.Banners[outRel] : '';
    await esbuild.build({
        entryPoints: [path.join(SRC, srcRel)],
        outfile,
        bundle: true,
        format: 'iife',
        target: BROWSER_TARGETS,
        minify: !IS_DEV,
        charset: 'utf8',
        sourcemap: IS_DEV ? 'inline' : false,
        legalComments: 'none',
        banner: banner ? { js: banner } : undefined,
        define: extraDefine,
        plugins: makeJsPlugins(),
        logLevel: 'warning',
    });
    return outfile;
}

async function buildCssEntry(outRel) {
    const scssPath = path.join(SRC, outRel.replace(/\.css$/, '.scss'));
    const srcPath = fs.existsSync(scssPath) ? scssPath : path.join(SRC, outRel);
    const outfile = path.join(DIST, outRel);
    fs.mkdirSync(path.dirname(outfile), { recursive: true });

    const cssSource = srcPath.endsWith('.scss')
        ? sass.compile(srcPath, { style: 'expanded', charset: false }).css
        : await fs.promises.readFile(srcPath, 'utf8');

    const banner = !IS_DEV && Bibi.Banners[outRel] ? Bibi.Banners[outRel] : '';
    await esbuild.build({
        stdin: {
            contents: cssSource,
            resolveDir: path.dirname(srcPath),
            sourcefile: srcPath,
            loader: 'css',
        },
        outfile,
        bundle: true,
        target: BROWSER_TARGETS,
        minify: !IS_DEV,
        charset: 'utf8',
        sourcemap: IS_DEV ? 'inline' : false,
        legalComments: 'none',
        external: ['fonts/*'],
        loader: {
            '.svg': 'dataurl',
            '.png': 'dataurl',
            '.jpg': 'dataurl',
            '.gif': 'dataurl',
        },
        banner: banner ? { css: banner } : undefined,
        logLevel: 'warning',
    });
}

async function buildAll() {
    const t0 = performance.now();
    cleanDist();
    copyStaticFiles();

    // 1. Build bibi-tts.js first so its content hash can be injected into bibi-enhancements.js.
    const [ttsOutRel, ttsSrcRel] = JS_ENTRIES[0];
    const ttsOutFile = await buildJsEntry(ttsOutRel, ttsSrcRel);
    const ttsHash = crypto.createHash('sha256').update(await fs.promises.readFile(ttsOutFile)).digest('hex').slice(0, 12);

    // 2. Build all remaining JS & CSS entries in parallel.
    await Promise.all([
        ...JS_ENTRIES.slice(1).map(([outRel, srcRel]) =>
            buildJsEntry(outRel, srcRel, outRel.endsWith('bibi-enhancements.js')
                ? { __BIBI_TTS_HASH__: JSON.stringify(ttsHash) }
                : {})
        ),
        ...CSS_ENTRIES.map(buildCssEntry),
    ]);

    const elapsed = Math.round(performance.now() - t0);
    console.log(`Bibi built (${IS_DEV ? 'development' : 'production'}) in ${elapsed} ms [tts=${ttsHash}]`);
}

function startStaticServer(port = 61671) {
    const mimes = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.webmanifest': 'application/manifest+json; charset=utf-8',
        '.woff2': 'font/woff2',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.svg': 'image/svg+xml',
        '.epub': 'application/epub+zip',
    };
    const server = http.createServer((req, res) => {
        const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
        let target = path.resolve(DIST, '.' + urlPath);
        if (!target.startsWith(DIST)) { res.writeHead(403); res.end('Forbidden'); return; }
        if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
        if (!fs.existsSync(target) || !fs.statSync(target).isFile()) { res.writeHead(404); res.end('Not Found'); return; }
        const ext = path.extname(target).toLowerCase();
        res.writeHead(200, { 'Content-Type': mimes[ext] || 'application/octet-stream' });
        fs.createReadStream(target).pipe(res);
    });
    server.listen(port, '127.0.0.1', () => {
        console.log(`Preview server listening at http://127.0.0.1:${port}/bibi/`);
    });
}

await buildAll();

if (IS_WATCH) {
    let timer = null;
    let building = false;
    let pending = false;
    const trigger = () => {
        if (building) { pending = true; return; }
        building = true;
        buildAll()
            .catch(err => console.error(err))
            .finally(() => {
                building = false;
                if (pending) { pending = false; trigger(); }
            });
    };
    fs.watch(SRC, { recursive: true }, () => {
        clearTimeout(timer);
        timer = setTimeout(trigger, 80);
    });
    console.log('Watching __src/ for changes...');
    if (IS_SERVE) startStaticServer();
}

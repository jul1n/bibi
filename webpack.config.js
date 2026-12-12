/*!
 *                                                                                                                         (℠)
 *  # Webpack Config for Bibi (webpack 5)
 *
 */

'use strict';

const Webpack = require('webpack');
const fs = require('fs');
const Path = require('path'), resolvePath = (..._) => Path.resolve(__dirname, _.join('/'));

const Bibi = require('./bibi.info.js');

const RemoveEmptyScriptsPlugin = require('webpack-remove-empty-scripts');
const MiniCSSExtractPlugin = require('mini-css-extract-plugin');
const TerserPlugin = require('terser-webpack-plugin');
const CopyPlugin = require('copy-webpack-plugin');
const BrowserSyncPlugin = require('browser-sync-webpack-plugin');

const ReplaceLoader = resolvePath('build/replace-loader.js');

const IsDev = (Bibi.Arguments['mode'] === 'development');
const IsWatching = !!Bibi.Arguments['watch'];

// Targets come from "browserslist" in package.json (modern browsers only: no transpilation, no polyfill).

const Config = {
    mode: IsDev ? 'development' : 'production',
    target: 'browserslist',
    stats: 'errors-warnings',
    performance: { maxEntrypointSize: 1000000, maxAssetSize: 1000000, hints: false },
    optimization: { minimizer: [] },
    output: {
        path: resolvePath(Bibi.ForPack ? Bibi.ARCHIVETMP : Bibi.DIST),
        filename: '[name].js',
        publicPath: '',
        globalObject: 'self'
    },
    entry: (PathLists => { const Entries = {};
        for(const SrcDir in PathLists) PathLists[SrcDir].forEach(P => {
            const [Out, Src] = Array.isArray(P) ? P : [P, P];
            const scssCandidate = resolvePath(SrcDir, Src.replace(/\.css$/, '.scss'));
            Entries[Out.replace(/\.js$/, '')] = (Src.endsWith('.css') && fs.existsSync(scssCandidate)) ? scssCandidate : resolvePath(SrcDir, Src);
        });
        return Entries;
    })({
        [Bibi.SRC]: [
            'bibi/and/jo.js',
            'bibi/extensions/epubcfi.js',
            'bibi/extensions/extractor/at-once.js',
            'bibi/extensions/extractor/on-the-fly.js',
            ['bibi/extensions/extractor/on-the-fly.bibi-zip-loader.worker.js', 'bibi/extensions/extractor/bibi-zip-loader/worker.js'],
            'bibi/extensions/sanitizer.js',
            'bibi/resources/scripts/bibi.js',
            'bibi/resources/scripts/bibi-enhancements.js',
            'bibi/resources/scripts/bibi-tts.js',
            'bibi/resources/styles/bibi.css',
            'bibi/resources/styles/bibi-enhancements.css',
            'bibi-demo/embedding/index.css'
        ].concat(Bibi.Dresses['custom-made'].map(D => 'bibi/wardrobe/' + D + '/bibi.dress.css')),
        [Bibi.SRCBC]: !Bibi.WithBCK ? [] : [
            'bib/i.js'
        ]
    }),
    plugins: [
        new CopyPlugin({ patterns: (PathLists => { const Patterns = [];
            for(const SrcDir in PathLists) PathLists[SrcDir].forEach(P => { const [From, To] = Array.isArray(P) ? P : [P, P]; Patterns.push({
                context: resolvePath(SrcDir),
                from: From,
                to: P.includes('*') ? '.' : To,
                toType: P.includes('*') ? 'dir' : 'file',
                globOptions: { dot: true },
                noErrorOnMissing: SrcDir === Bibi.SRCBC,
                info: { minimized: true } // copied as-is (presets keep their comments)
            }); });
            return Patterns;
        })({
            [Bibi.SRC]: [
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
                'bibi/resources/locales/**',
                'bibi/presets/*.js',
                'bibi-bookshelf/.htaccess',
                'bibi-bookshelf/__samples/**/*.epub',
                'bibi-demo/**/*.html'
            ],
            [Bibi.SRCBC]: !Bibi.WithBCK ? [] : [
                'bib/i/*.html',
                'README.BackCompatKit.md'
            ],
            'node_modules/material-icons/iconfont': [
                ['material-icons.woff2', 'bibi/resources/styles/fonts/MaterialIcons-Regular.woff2']
            ],
            '.': [
                'LICENSE',
                ['LICENSE', 'bibi/LICENSE.txt'], // MIT: the full notice travels with the deployed reader
                'README.md'
            ]
        }) }),
        new RemoveEmptyScriptsPlugin({ extensions: ['scss', 'css'] }),
        new MiniCSSExtractPlugin({ filename: '[name]' })
    ].concat(IsWatching ? [
        new BrowserSyncPlugin(require('./bs-config.js'), { reload: true, injectCss: true })
    ] : []),
    module: { rules: [{
        include: [
            resolvePath(Bibi.SRC, 'bibi/and/jo.js'),
            resolvePath(Bibi.SRC, 'bibi/resources/scripts/bibi.heart.js')
        ],
        use: [{ loader: ReplaceLoader, options: { replacements: [
            { pattern: /____Bibi-Version____/ig, replacement: () => Bibi.version }
        ].concat(IsDev ? [
            { pattern: /$/, replacement: () => '\nBibi.Dev = true;' }
        ] : []) } }]
    }]}
};

{
    if(IsWatching) Config.watch = true;
    if(IsDev) Config.devtool = 'inline-source-map';
    const PostCSSLoader = { loader: 'postcss-loader', options: {
        postcssOptions: {
            plugins: [
                ['postcss-preset-env', { features: { 'custom-properties': false } }], // targets: browserslist from package.json; var() is native everywhere
                ['cssnano', {}] // the default preset no longer rebases z-index
            ]
        },
        sourceMap: IsDev
    }};
    const getCommonLoadersForSCSS = () => [
        { loader: 'css-loader', options: { url: { filter: Url => !/^fonts\//.test(Url) }, import: true, sourceMap: IsDev, importLoaders: 2 } }, // fonts/ is copied as-is (see CopyPlugin)
        PostCSSLoader,
        { loader: 'sass-loader', options: {
            sourceMap: IsDev,
            sassOptions: { charset: false }
        }}
    ];
    Config.module.rules.push({
        test: /\.css$/,
        use: [
            MiniCSSExtractPlugin.loader,
            { loader: 'css-loader', options: { url: false, import: true, sourceMap: IsDev, importLoaders: 1 } },
            PostCSSLoader
        ]
    });
    Config.module.rules.push({
        test: /\.scss$/,
        exclude: [
            resolvePath(Bibi.SRC, 'bibi/and/jo.scss'),
            resolvePath(Bibi.SRC, 'bibi/resources/scripts/bibi.book.scss')
        ],
        use: [MiniCSSExtractPlugin.loader].concat(getCommonLoadersForSCSS())
    });
    Config.module.rules.push({
        include: [
            resolvePath(Bibi.SRC, 'bibi/and/jo.scss'),
            resolvePath(Bibi.SRC, 'bibi/resources/scripts/bibi.book.scss')
        ],
        use: [{ loader: 'style-loader' }].concat(getCommonLoadersForSCSS())
    });
    Config.module.rules.push({
        test: /\.(gif|png|jpg|svg)$/,
                type: 'asset/inline'
    });
}

if(!IsDev) {
    for(const B in Bibi.Banners) if(B && Bibi.Banners[B]) Config.plugins.push(new Webpack.BannerPlugin({ test: B, banner: Bibi.Banners[B], raw: true }));
    Config.optimization.minimizer.push(new TerserPlugin({
        parallel: true,
        extractComments: false,
        terserOptions: {
            ecma: 2020,
            compress: true,
            format: {
                comments: /^\!\n \*( +\(.+\))?\n \* +# +(?!sML)/,
                beautify: false
            }
        }
    }));
}

module.exports = Config;

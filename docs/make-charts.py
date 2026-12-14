"""Draws the README charts (docs/images/*.svg) in French and English, light and dark.

All figures are measurements taken on 2026-12-14 (speed benchmarks from 2026-12-12); how each one was measured is written
under the charts and in the README. Run: python docs/make-charts.py
"""
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'images')
FONT = "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"

MODES = {
    'light': dict(bg='#ffffff', ink='#191919', ink2='#666666', grid='#e6e6e6', base='#9c9c9c', ours='#257de0',
                  tile='#f6f7f9', bad='#d03b3b', sev=['#84b9f3', '#519ced', '#2370cd', '#1757ac']),
    'dark': dict(bg='#0d1117', ink='#efefef', ink2='#9c9c9c', grid='#30363d', base='#6b6b6b', ours='#338ced',
                 tile='#161b22', bad='#eb6263', sev=['#6aabf1', '#338ced', '#2370cd', '#1757ac']),
}

T = {
    'fr': dict(
        origin='Bibi d’origine (v1.2.0)', ours='jul1n/bibi aujourd’hui',
        k=[('186 → 0', 'failles connues', 'dépendances, dont 22 critiques'),
           ('14', 'bugs signalés sur le Bibi d’origine', 'corrigés ici, + 10 demandes réalisées'),
           ('−68 %', 'de fichiers à mettre en ligne', '2,23 Mo → 0,71 Mo'),
           ('467 → 10 Ko', 'pour le lecteur de fichiers .epub', 'réécrit, sans JSZip ni WASM')],
        size_title='Poids des fichiers (Ko, non compressés)',
        size_rows=[('Dossier bibi complet', 2282, 727), ('Lecteur .epub (worker)', 467, 10),
                   ('Cœur bibi.js', 215, 191), ('Ajouts : bibliothèque, notes, voix…', 0, 179)],
        size_note='Mesuré sur la version officielle Bibi-v1.2.0.zip et sur __dist/bibi (build du 14/12/2026).',
        vuln_title='Failles connues dans les dépendances (npm audit)',
        sev=['faible', 'modérée', 'haute', 'critique'],
        vuln_note='Même commande sur le package-lock.json d’origine et sur l’actuel. Code livré aux lecteurs : 3 → 0.',
        none='aucune',
        speed_title='Temps d’ouverture d’un livre (secondes, médiane de 3 essais)',
        speed_rows=[('Petit livre, 1re ouverture', 2.57, 2.03), ('Petit livre, réouverture', 0.79, 0.64),
                    ('Gros livre 2 Mo, 1re ouverture', 13.0, 21.4), ('Gros livre 2 Mo, réouverture', 13.2, 18.6)],
        speed_note='Chrome sans cache, processeur ralenti ×4 et réseau 9 Mbit/s – 60 ms (téléphone simulé). Plus bas = mieux.',
        slower='plus lent : à corriger', unit='s'),
    'en': dict(
        origin='Original Bibi (v1.2.0)', ours='jul1n/bibi today',
        k=[('186 → 0', 'known flaws', 'in dependencies, 22 critical'),
           ('14', 'bugs reported on the original Bibi', 'fixed here, + 10 requests done'),
           ('−68 %', 'fewer bytes to upload', '2.23 MB → 0.71 MB'),
           ('467 → 10 KB', 'for the .epub file reader', 'rewritten, no JSZip or WASM')],
        size_title='File size (KB, uncompressed)',
        size_rows=[('Whole bibi folder', 2282, 727), ('.epub reader (worker)', 467, 10),
                   ('Core bibi.js', 215, 191), ('Additions: library, notes, voice…', 0, 179)],
        size_note='Measured on the official Bibi-v1.2.0.zip and on __dist/bibi (build of 2026-12-14).',
        vuln_title='Known flaws in dependencies (npm audit)',
        sev=['low', 'moderate', 'high', 'critical'],
        vuln_note='Same command on the original package-lock.json and on the current one. Code shipped to readers: 3 → 0.',
        none='none',
        speed_title='Time to open a book (seconds, median of 3 runs)',
        speed_rows=[('Small book, first open', 2.57, 2.03), ('Small book, reopen', 0.79, 0.64),
                    ('Large 2 MB book, first open', 13.0, 21.4), ('Large 2 MB book, reopen', 13.2, 18.6)],
        speed_note='Chrome with empty cache, CPU slowed ×4 and 9 Mbit/s – 60 ms network (simulated phone). Lower is better.',
        slower='slower: to be fixed', unit='s'),
}


def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def svg(w, h, c, body, title):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="{esc(title)}">'
            f'<title>{esc(title)}</title><rect width="{w}" height="{h}" rx="12" fill="{c["bg"]}"/>'
            f'<g font-family="{FONT}">{body}</g></svg>')


def text(x, y, s, c, size=14, weight=400, anchor='start', color=None):
    return f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{weight}" text-anchor="{anchor}" fill="{color or c["ink"]}">{esc(s)}</text>'


def bar(x, y, w, h, color):
    """Bar anchored on the left baseline, 4px rounding on the data end only."""
    if w <= 0:
        return ''
    r = min(4, w / 2, h / 2)
    return (f'<path d="M{x},{y} H{x + w - r} Q{x + w},{y} {x + w},{y + r} V{y + h - r} Q{x + w},{y + h} {x + w - r},{y + h} H{x} Z" fill="{color}"/>')


def legend(x, y, c, t):
    return (f'<rect x="{x}" y="{y - 10}" width="12" height="12" rx="2" fill="{c["base"]}"/>' + text(x + 18, y, t['origin'], c, 13, color=c['ink2']) +
            f'<rect x="{x + 210}" y="{y - 10}" width="12" height="12" rx="2" fill="{c["ours"]}"/>' + text(x + 228, y, t['ours'], c, 13, color=c['ink2']))


def kpis(c, t):
    W, H = 900, 150
    tw, gap = 210, 10
    b = ''
    for i, (big, l1, l2) in enumerate(t['k']):
        x = 10 + i * (tw + gap) + 5
        b += f'<rect x="{x}" y="12" width="{tw}" height="126" rx="10" fill="{c["tile"]}"/>'
        b += text(x + 16, 60, big, c, 30, 700)
        b += text(x + 16, 92, l1, c, 13, 600)
        b += text(x + 16, 113, l2, c, 12, color=c['ink2'])
    return svg(W, H, c, b, ' · '.join(f'{k[0]} {k[1]}' for k in t['k']))


def paired(c, t, title, rows, note, fmt, highlight_worse=False, plot_w=520):
    W = 900
    x0 = 290
    row_h, top = 64, 86
    H = top + row_h * len(rows) + 50
    vmax = max(max(a, b) for _, a, b in rows)
    b = text(20, 34, title, c, 17, 700) + legend(20, 62, c, t)
    for i, (lab, a, v) in enumerate(rows):
        y = top + i * row_h
        b += text(20, y + 26, lab, c, 14)
        wa, wv = plot_w * a / vmax, plot_w * v / vmax
        b += f'<line x1="{x0}" y1="{y + 2}" x2="{x0}" y2="{y + 50}" stroke="{c["grid"]}" stroke-width="1"/>'
        b += bar(x0, y + 6, wa, 18, c['base'])
        b += text(x0 + wa + 8 if a else x0 + 8, y + 20, fmt(a) if a else '—', c, 12, color=c['ink2'])
        b += bar(x0, y + 28, wv, 18, c['ours'])
        worse = highlight_worse and v > a
        lbl = fmt(v) + (f'  ▲ {t["slower"]}' if worse else '')
        b += text(x0 + wv + 8, y + 42, lbl, c, 12, 700 if worse else 600, color=c['bad'] if worse else c['ink'])
    b += text(20, H - 18, note, c, 12, color=c['ink2'])
    return svg(W, H, c, b, title)


def vulns(c, t):
    W, H = 900, 230
    counts = [6, 98, 60, 22]  # low, moderate, high, critical (npm audit on the original package-lock.json)
    total = sum(counts)
    x0, plot_w = 290, 560
    b = text(20, 34, t['vuln_title'], c, 17, 700)
    # legend: severities, ordinal ramp light -> dark
    lx = 20
    for i, name in enumerate(t['sev']):
        b += f'<rect x="{lx}" y="52" width="12" height="12" rx="2" fill="{c["sev"][i]}"/>' + text(lx + 18, 62, name, c, 13, color=c['ink2'])
        lx += 30 + len(name) * 8
    y = 92
    b += text(20, y + 22, t['origin'], c, 14)
    x = x0
    for i, n in enumerate(counts):
        w = plot_w * n / total
        last = i == len(counts) - 1
        b += bar(x, y, w - (0 if last else 2), 30, c['sev'][i]) if last else f'<rect x="{x}" y="{y}" width="{w - 2}" height="30" fill="{c["sev"][i]}"/>'
        if n >= 20:
            b += text(x + (w - 2) / 2, y + 20, str(n), c, 12, 700, 'middle', '#ffffff')
        x += w
    b += text(x0 + plot_w + 6, y + 20, str(total), c, 14, 700)
    y2 = 142
    b += text(20, y2 + 22, t['ours'], c, 14)
    b += f'<line x1="{x0}" y1="{y2 - 2}" x2="{x0}" y2="{y2 + 32}" stroke="{c["grid"]}" stroke-width="1"/>'
    b += text(x0 + 10, y2 + 21, f'0 — {t["none"]}', c, 14, 700, color=c['ours'])
    b += text(20, H - 18, t['vuln_note'], c, 12, color=c['ink2'])
    return svg(W, H, c, b, t['vuln_title'])


def fr_num(v, lang, unit):
    s = f'{v:g}' if unit != 'Ko' else f'{v:,}'.replace(',', ' ')
    if lang == 'fr':
        s = s.replace('.', ',')
    return s


os.makedirs(OUT, exist_ok=True)
for lang, t in T.items():
    for mode, c in MODES.items():
        ku = 'Ko' if lang == 'fr' else 'KB'
        files = {
            'kpi': kpis(c, t),
            'taille' if lang == 'fr' else 'size': paired(c, t, t['size_title'], t['size_rows'], t['size_note'],
                                                         lambda v: f'{fr_num(v, lang, "Ko")} {ku}'),
            'failles' if lang == 'fr' else 'flaws': vulns(c, t),
            'vitesse' if lang == 'fr' else 'speed': paired(c, t, t['speed_title'], t['speed_rows'], t['speed_note'],
                                                           lambda v: f'{fr_num(v, lang, "s")} s', highlight_worse=True, plot_w=400),
        }
        for name, content in files.items():
            with open(os.path.join(OUT, f'{name}-{lang}-{mode}.svg'), 'w', encoding='utf-8') as f:
                f.write(content)
print('ok', sorted(os.listdir(OUT)))

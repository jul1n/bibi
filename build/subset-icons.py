#!/usr/bin/env python3
"""
Subsets MaterialIcons-Regular.woff2 down to the exact ligatures used by Bibi.
Prunes GSUB ligatures first so fontTools.subset keeps only the ~29 target icon
glyphs and the ASCII letters/underscore needed to trigger their CSS ligatures.

Usage:
    python build/subset-icons.py
"""

from pathlib import Path
import sys

from fontTools.ttLib import TTFont
from fontTools.subset import Subsetter, Options

ROOT = Path(__file__).resolve().parent.parent
SRC_FONT = ROOT / "node_modules" / "material-icons" / "iconfont" / "material-icons.woff2"
OUT_FONT = ROOT / "__src" / "bibi" / "resources" / "styles" / "fonts" / "MaterialIcons-Regular.woff2"

# Exact Material Icons ligatures referenced in __src/bibi SCSS/CSS files.
USED_ICONS = sorted({
    "book",
    "bookmark_border",
    "bookmarks",
    "cancel",
    "check_box",
    "check_box_outline_blank",
    "check_circle",
    "chevron_left",
    "chevron_right",
    "expand_less",
    "expand_more",
    "format_size",
    "fullscreen",
    "fullscreen_exit",
    "highlight_off",
    "history",
    "local_library",
    "open_in_new",
    "play_circle_filled",
    "radio_button_checked",
    "radio_button_unchecked",
    "search",
    "settings",
    "settings_overscan",
    "title",
    "toggle_off",
    "toggle_on",
    "zoom_in",
    "zoom_out",
})


def main() -> int:
    if not SRC_FONT.is_file():
        print(f"ERROR: source font not found: {SRC_FONT}", file=sys.stderr)
        return 1

    font = TTFont(SRC_FONT)
    cmap = font.getBestCmap()
    rev_cmap = {}
    for cp, gname in cmap.items():
        rev_cmap.setdefault(gname, []).append(cp)

    wanted = set(USED_ICONS)
    kept_target_glyphs = set()
    kept_ascii_chars = set()
    found = set()

    # 1. Prune GSUB ligature subtables to ONLY the wanted icon names.
    gsub = font["GSUB"].table
    for lookup in gsub.LookupList.Lookup:
        for st in lookup.SubTable:
            if not hasattr(st, "ligatures"):
                continue
            new_ligs = {}
            for first_glyph, lig_list in st.ligatures.items():
                first_cps = rev_cmap.get(first_glyph)
                if not first_cps:
                    continue
                first_ch = chr(first_cps[0])
                kept_list = []
                for lig in lig_list:
                    comp_chars = []
                    valid = True
                    for g in lig.Component:
                        cps = rev_cmap.get(g)
                        if not cps:
                            valid = False
                            break
                        comp_chars.append(chr(cps[0]))
                    if not valid:
                        continue
                    name = first_ch + "".join(comp_chars)
                    if name in wanted:
                        kept_list.append(lig)
                        found.add(name)
                        kept_target_glyphs.add(lig.LigGlyph)
                        kept_ascii_chars.update(name)
                if kept_list:
                    new_ligs[first_glyph] = kept_list
            st.ligatures = new_ligs

    missing = wanted - found
    if missing:
        print(f"ERROR: missing ligatures in source font: {sorted(missing)}", file=sys.stderr)
        return 1

    # 2. Subset to only the ASCII trigger characters + the 29 icon glyphs (and their PUA codepoints).
    unicodes = {ord(ch) for ch in kept_ascii_chars}
    for gname in kept_target_glyphs:
        unicodes.update(rev_cmap.get(gname, []))

    options = Options()
    options.flavor = "woff2"
    options.layout_features = ["liga", "rlig", "calt"]
    options.desubroutinize = True
    options.hinting = False
    options.drop_tables += ["DSIG"]

    subsetter = Subsetter(options=options)
    subsetter.populate(unicodes=sorted(unicodes), glyphs=sorted(kept_target_glyphs))
    subsetter.subset(font)

    OUT_FONT.parent.mkdir(parents=True, exist_ok=True)
    font.save(OUT_FONT)

    # 3. Verify every single wanted ligature survived in the output WOFF2.
    check = TTFont(OUT_FONT)
    c_cmap = check.getBestCmap()
    c_rev = {}
    for cp, gname in c_cmap.items():
        c_rev.setdefault(gname, []).append(cp)
    verified = set()
    for lookup in check["GSUB"].table.LookupList.Lookup:
        for st in lookup.SubTable:
            if not hasattr(st, "ligatures"):
                continue
            for first_glyph, lig_list in st.ligatures.items():
                first_ch = chr(c_rev[first_glyph][0])
                for lig in lig_list:
                    name = first_ch + "".join(chr(c_rev[g][0]) for g in lig.Component)
                    verified.add(name)

    if verified != wanted:
        print(f"ERROR: verification mismatch! missing={wanted - verified}, extra={verified - wanted}", file=sys.stderr)
        return 1

    orig_size = SRC_FONT.stat().st_size
    new_size = OUT_FONT.stat().st_size
    print(f"Subsetted {OUT_FONT.relative_to(ROOT)}: {orig_size:,} -> {new_size:,} bytes "
          f"(-{100 * (1 - new_size / orig_size):.1f}%), {len(check.getGlyphOrder())} glyphs, "
          f"{len(verified)}/{len(wanted)} ligatures verified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

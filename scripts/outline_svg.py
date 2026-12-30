#!/usr/bin/env python3
"""把 SVG 里的 <text> 转成 <path>（转曲），避免对方电脑缺字体导致排版跑偏。
用法：python3 outline_svg.py 输入.svg 输出.svg
依赖：fonttools（pip install fonttools）
"""
import re, sys, os
from xml.etree import ElementTree as ET

from fontTools.ttLib import TTFont, TTCollection
from fontTools.pens.svgPathPen import SVGPathPen

NS = "http://www.w3.org/2000/svg"
ET.register_namespace("", NS)

FONT_CANDIDATES = {
    "noto": [
        ("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", "Noto Sans CJK SC", 700),
        ("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc", "Noto Sans CJK SC", 400),
    ],
    "dejavu": [
        ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", None, 700),
        ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", None, 400),
    ],
}

_cache = {}


def load_font(family: str, weight: int):
    key = (family, weight)
    if key in _cache:
        return _cache[key]
    fam = family.lower()
    kind = "dejavu" if ("arial" in fam or "helvetica" in fam or "dejavu" in fam) else "noto"
    cands = FONT_CANDIDATES[kind]
    cands = sorted(cands, key=lambda c: abs(c[2] - weight))
    for path, face, _w in cands:
        try:
            if path.endswith(".ttc"):
                coll = TTCollection(path)
                for f in coll.fonts:
                    name = f["name"].getDebugName(1) or ""
                    if face is None or face in name:
                        _cache[key] = f
                        return f
            else:
                f = TTFont(path)
                _cache[key] = f
                return f
        except Exception:
            continue
    raise SystemExit(f"找不到字体：{family}")


def text_to_path(text_el):
    family = text_el.get("font-family", "sans-serif")
    size = float(text_el.get("font-size", "16"))
    weight = int(float(text_el.get("font-weight", "400")))
    ls = float(text_el.get("letter-spacing", "0"))
    x = float(text_el.get("x", "0"))
    y = float(text_el.get("y", "0"))
    anchor = text_el.get("text-anchor", "start")
    txt = "".join(text_el.itertext())

    font = load_font(family, weight)
    upem = font["head"].unitsPerEm
    cmap = font.getBestCmap()
    hmtx = font["hmtx"]
    gs = font.getGlyphSet()
    scale = size / upem

    glyphs = []
    total = 0.0
    for ch in txt:
        gname = cmap.get(ord(ch))
        if gname is None:
            gname = ".notdef"
        adv = hmtx[gname][0] * scale
        glyphs.append((gname, total))
        total += adv + ls
    width = total - ls if glyphs else 0.0

    if anchor == "middle":
        ox = x - width / 2
    elif anchor == "end":
        ox = x - width
    else:
        ox = x

    parts = []
    for gname, gx in glyphs:
        pen = SVGPathPen(gs)
        gs[gname].draw(pen)
        d = pen.getCommands()
        if d:
            parts.append((ox + gx, d))
    if not parts:
        return None
    # 每个字形单独一个 <path>，用 transform 定位，避免拼成一条超长 d
    out = []
    for gx, d in parts:
        out.append(f'<path transform="translate({gx:.2f} {y:.2f}) scale({scale:.5f} {-scale:.5f})" d="{d}"/>')
    return out


def main(src, dst):
    tree = ET.parse(src)
    root = tree.getroot()

    def walk(el):
        for child in list(el):
            tag = child.tag.split("}")[-1]
            if tag == "text":
                paths = text_to_path(child)
                if paths is None:
                    continue
                attrs = {k: v for k, v in child.attrib.items() if k not in ("x", "y", "font-family", "font-size", "font-weight", "letter-spacing", "text-anchor")}
                g = ET.Element(f"{{{NS}}}g", attrs)
                for p in paths:
                    g.append(ET.fromstring(p.replace("<path ", f'<path xmlns="{NS}" ')))
                el.remove(child)
                el.append(g)
            else:
                walk(child)

    walk(root)
    tree.write(dst, encoding="UTF-8", xml_declaration=True)
    print("outlined ->", dst)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

# Draws the README logo and the social preview from the app's mark and its title font. Only needed if either changes.
#   pip install fonttools brotli && python scripts/logo.py
# Writes docs/logo-light.svg, docs/logo-dark.svg and docs/social-preview.svg. The words are outlines, as GitHub loads no fonts.
# docs/social-preview.png is a 1280x640 picture of social-preview.svg: rsvg-convert -w 1280 docs/social-preview.svg -o docs/social-preview.png
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / "node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2"
fonts = {w: instantiateVariableFont(TTFont(FONT), {"wght": w}) for w in (400, 500)}

def words(text, x, y, size, weight=500, tracking=-0.02):
    """Outlines of the text with its baseline at y, and where it ends."""
    f = fonts[weight]; glyphs, cmap, k = f.getGlyphSet(), f.getBestCmap(), size / f["head"].unitsPerEm
    pen = SVGPathPen(glyphs, ntos=lambda n: f"{n:.2f}".rstrip("0").rstrip("."))
    for ch in text:
        name = cmap[ord(ch)]
        glyphs[name].draw(TransformPen(pen, (k, 0, 0, -k, x, y)))
        x += glyphs[name].width * k + tracking * size
    return pen.getCommands(), x - tracking * size

def mark(x, y, scale, roof, a="#5b7fa6", b="#c8553d"):  # the same shapes as Mark in src/ui.jsx
    return (f'<g transform="translate({x} {y}) scale({scale})"><path d="M7 24 L24 9 L41 24" fill="none" stroke="{roof}" stroke-width="5" '
            f'stroke-linecap="round" stroke-linejoin="round"/><rect x="10.5" y="27" width="12" height="12" rx="3.4" fill="{a}"/>'
            f'<rect x="25.5" y="27" width="12" height="12" rx="3.4" fill="{b}"/></g>')

def save(name, w, h, body):
    (ROOT / "docs" / name).write_bytes((f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="Homestead">{body}</svg>\n').encode())

for name, ink, a, b in (("logo-light.svg", "#1b1d23", "#5b7fa6", "#c8553d"), ("logo-dark.svg", "#f1f2f5", "#7d9fc4", "#dd6f56")):
    d, end = words("Homestead", 104, 62, 60)
    save(name, round(end) + 4, 88, mark(-4, -4.5, 2.05, ink, a, b) + f'<path d="{d}" fill="{ink}"/>')

name, _ = words("Homestead", 422, 298, 134)
line, _ = words("Plan your money and your home, together.", 98, 446, 42, 400, 0)
tail, _ = words("Self-hosted  \u00b7  open source  \u00b7  no bank login, no tracking", 98, 512, 30, 400, 0)
save("social-preview.svg", 1280, 640, '<rect width="1280" height="640" fill="#1b1d23"/>' + mark(66, 86, 6.9, "#f1f2f5", "#7d9fc4", "#dd6f56")
     + f'<path d="{name}" fill="#f1f2f5"/><path d="{line}" fill="#f1f2f5"/><path d="{tail}" fill="#a3a9b8"/>')

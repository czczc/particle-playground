"""The font of raised and lowered digits, static/raised-*.woff2. Superscripts such as ¹⁵⁷ are characters of their own, and the
fonts of the apps draw them very small or not at all. Here they are Fira Sans's ordinary digits at 0.72 of their size, one
step bolder so that they are as dark as the text beside them. Its files, under the SIL Open Font License 1.1, are not kept here:

    uv run --no-project --with fonttools --with brotli python playground/build/raised.py <folder of FiraSans-*.otf>
"""
import sys
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

SIZE, UP, DOWN = 0.72, 0.33, -0.14                 # of an em: where a raised and a lowered character stands
RAISED = dict(zip("⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿᵐ", "0123456789+−nm"))
LOWERED = dict(zip("₀₁₂₃₄₅₆₇₈₉₊₋ₑₙ", "0123456789+−en"))
NOTICE = "Digits of Fira Sans, Copyright (c) 2012-2013, The Mozilla Foundation and Telefonica S.A., made smaller and moved."


def make(source: Path, out: Path, weight: int, style: str) -> None:
    font = TTFont(source)
    glyphs, cmap, em = font.getGlyphSet(), font.getBestCmap(), font["head"].unitsPerEm
    drawn, widths, codes = {".notdef": T2CharStringPen(0, None).getCharString(), "space": T2CharStringPen(250, None).getCharString()}, {".notdef": (0, 0), "space": (250, 0)}, {32: "space"}
    for table, shift in ((RAISED, UP), (LOWERED, DOWN)):
        for c, plain in table.items():
            glyph, name = glyphs[cmap[ord(plain)]], f"uni{ord(c):04X}"
            k = 1000 / em * SIZE
            box = BoundsPen(glyphs)
            glyph.draw(box)
            side = 22                                # as much room on both sides: the digits of a mass number stand close
            width = round((box.bounds[2] - box.bounds[0]) * k + 2 * side)
            pen = T2CharStringPen(width, None)
            glyph.draw(TransformPen(pen, (k, 0, 0, k, side - box.bounds[0] * k, shift * 1000)))
            drawn[name], widths[name], codes[ord(c)] = pen.getCharString(), (width, side), name
    fb = FontBuilder(1000, isTTF=False)
    fb.setupGlyphOrder(list(drawn))
    fb.setupCharacterMap(codes)
    fb.setupCFF(f"RaisedDigits-{style}", {"FullName": f"Raised Digits {style}", "Notice": NOTICE}, drawn, {})
    fb.setupHorizontalMetrics(widths)
    fb.setupHorizontalHeader(ascent=900, descent=-200)
    fb.setupNameTable({"copyright": NOTICE, "familyName": "Raised Digits", "styleName": style, "licenseDescription": "SIL Open Font License, Version 1.1", "licenseInfoURL": "https://openfontlicense.org"})
    fb.setupOS2(usWeightClass=weight, sTypoAscender=900, sTypoDescender=-200, usWinAscent=900, usWinDescent=200)
    fb.setupPost()
    fb.font.flavor = "woff2"
    fb.save(out)
    print(out.name, out.stat().st_size, "bytes")


if __name__ == "__main__":
    fira, static = Path(sys.argv[1]), Path(__file__).parents[1] / "static"
    make(fira / "FiraSans-Medium.otf", static / "raised-regular.woff2", 400, "Regular")
    make(fira / "FiraSans-ExtraBold.otf", static / "raised-bold.woff2", 700, "Bold")

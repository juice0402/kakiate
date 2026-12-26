#!/usr/bin/env python3
"""Game Center の実績のバッジを描く（コードの絵＝C・AI なし・字なし）。

  python3 tools/badges.py            → docs/kobo/achievements/<id>.png（1024×1024・RGB・透明なし）
  python3 tools/badges.py --sheet <出力.png>   → 12まいをならべた1枚（見るだけ用）

見た目：クリームの地と方眼・少しかたむいた白い紙の札・紺の線・赤と黄（ロゴと同じ色）。
Game Center は丸く切りぬいて見せるので、絵はまん中の丸の中に入れる。ふちの輪の色は点の段（10 みどり・25 黄・50 赤・100 紺に黄の点）。
id は docs/kobo/gamecenter.json と同じ（足すときは、ここ・gamecenter.json・src/game/gc.js をそろえる）。
"""
import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'docs' / 'kobo' / 'achievements'
K = 2            # 大きく描いてから ちぢめる（線をなめらかに）
N = 1024 * K
NAVY, RED, YEL, CREAM, PAPER = '#203356', '#ff4b3a', '#ffc93c', '#fff5d9', '#fffef8'
MINT, BLUE, GRID, SHADOW, WHITE = '#66e2cb', '#3f7dff', '#e9dcb8', '#e3cfa2', '#ffffff'
RING = {10: MINT, 25: YEL, 50: RED, 100: NAVY}


def s(v):
    return int(round(v * K))


class Pen:
    """札の上の絵（1000×1000 のつもりで描く）。線は丸い先。"""

    def __init__(self):
        self.im = Image.new('RGBA', (s(1000), s(1000)), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.im)

    def line(self, pts, w=26, fill=NAVY):
        p = [(s(x), s(y)) for x, y in pts]
        self.d.line(p, fill=fill, width=s(w), joint='curve')
        r = s(w) / 2
        for x, y in p:
            self.d.ellipse([x - r, y - r, x + r, y + r], fill=fill)

    def poly(self, pts, fill, w=26, line=NAVY):
        self.d.polygon([(s(x), s(y)) for x, y in pts], fill=fill)
        if w:
            self.line(list(pts) + [pts[0]], w, line)

    def circle(self, cx, cy, r, fill=None, w=26, line=NAVY):
        box = [s(cx - r), s(cy - r), s(cx + r), s(cy + r)]
        if fill:
            self.d.ellipse(box, fill=fill)
        if w:
            self.d.ellipse(box, outline=line, width=s(w))

    def rect(self, x0, y0, x1, y1, rad, fill=None, w=26, line=NAVY):
        self.d.rounded_rectangle([s(x0), s(y0), s(x1), s(y1)], radius=s(rad), fill=fill, outline=line if w else None, width=s(w))

    def arc(self, cx, cy, r, a0, a1, w=26, fill=NAVY, step=4):
        pts = [(cx + r * math.cos(math.radians(a)), cy + r * math.sin(math.radians(a))) for a in range(a0, a1 + 1, step)]
        self.line(pts, w, fill)

    def star(self, cx, cy, r, fill=YEL, w=14):
        pts = []
        for i in range(10):
            a = math.radians(-90 + i * 36)
            q = r if i % 2 == 0 else r * 0.46
            pts.append((cx + q * math.cos(a), cy + q * math.sin(a)))
        self.poly(pts, fill, w)

    def pencil(self, x0, y0, x1, y1, w=74, body=YEL):
        """(x0,y0)＝おしり → (x1,y1)＝芯の先"""
        dx, dy = x1 - x0, y1 - y0
        L = math.hypot(dx, dy)
        ux, uy, nx, ny = dx / L, dy / L, -dy / L, dx / L
        h = w / 2
        tip = L - w * 1.15

        def at(t, o):
            return (x0 + ux * t + nx * o, y0 + uy * t + ny * o)
        self.poly([at(0, -h), at(w * 0.55, -h), at(w * 0.55, h), at(0, h)], RED, 0)
        self.poly([at(w * 0.55, -h), at(tip, -h), at(tip, h), at(w * 0.55, h)], body, 0)
        self.poly([at(tip, -h), at(L, 0), at(tip, h)], PAPER, 0)
        self.poly([at(L - w * 0.42, -h * 0.36), at(L, 0), at(L - w * 0.42, h * 0.36)], NAVY, 0)
        self.line([at(0, -h), at(tip, -h), at(L, 0), at(tip, h), at(0, h), at(0, -h)], 22)
        self.line([at(w * 0.55, -h), at(w * 0.55, h)], 18)
        self.line([at(tip, -h), at(tip, h)], 18)

    def puck(self, cx, cy, r=92):
        self.circle(cx, cy, r, NAVY, 0)
        self.circle(cx, cy, r * 0.56, None, 14, '#5b6f96')


# ---- 12まいの絵 ----
def solo_first(p):
    p.line([(250, 700), (330, 640), (410, 715), (500, 650), (560, 690)], 28, RED)
    p.pencil(760, 250, 560, 640)


def pair_first(p):
    p.pencil(250, 250, 690, 720, body=YEL)
    p.pencil(750, 250, 310, 720, body=MINT)
    p.star(500, 250, 70)


def maru(p, cx=500, cy=500, r=250, w=64):
    p.circle(cx, cy, r, None, w + 22, WHITE)
    p.circle(cx, cy, r, None, w, RED)


def hit_first(p):
    maru(p)
    p.star(770, 250, 78)


def got_first(p):
    p.circle(430, 450, 120, YEL, 26)
    for a in range(0, 360, 45):
        c, q = math.cos(math.radians(a)), math.sin(math.radians(a))
        p.line([(430 + c * 170, 450 + q * 170), (430 + c * 225, 450 + q * 225)], 26)
    maru(p, 700, 700, 120, 44)


def hit_clean(p):
    p.circle(470, 530, 290, WHITE, 26)
    p.circle(470, 530, 200, RED, 0)
    p.circle(470, 530, 115, WHITE, 0)
    p.circle(470, 530, 45, RED, 0)
    p.line([(470, 530), (760, 240)], 30)
    p.poly([(700, 180), (820, 180), (820, 300)], YEL, 22)


def all_both(p):
    p.circle(385, 500, 200, None, 62, RED)
    p.circle(615, 500, 200, None, 62, BLUE)
    p.arc(385, 500, 200, -62, 6, 62, RED)   # 輪をからめる（赤を上に重ねなおす）
    p.star(500, 190, 62)


def hit_100(p):
    p.line([(610, 610), (800, 800)], 78)
    p.line([(630, 630), (790, 790)], 40, YEL)
    p.circle(440, 440, 235, '#dff3ff', 34)
    p.arc(440, 440, 160, 200, 255, 26, WHITE)


def got_50(p):
    pts = []
    for a in range(0, 360, 6):
        r = 300 + 34 * math.sin(math.radians(a * 2 + 40))
        pts.append((470 + r * math.cos(math.radians(a)) * 1.05, 520 + r * math.sin(math.radians(a)) * 0.86))
    p.poly(pts, '#f3d9a8', 28)
    p.circle(590, 610, 60, PAPER, 24)
    for (x, y), c in zip([(290, 470), (390, 350), (540, 320), (680, 400)], [RED, YEL, MINT, BLUE]):
        p.circle(x, y, 52, c, 18)
    p.pencil(840, 190, 640, 520, 56, body='#b9794a')


def hockey_first(p):
    p.line([(230, 730), (770, 640)], 44, RED)
    p.puck(520, 430)
    for x, y in [(330, 300), (290, 400), (350, 500)]:
        p.line([(x, y), (x + 80, y + 20)], 20)


def hockey_win(p):
    p.line([(300, 330), (220, 330), (220, 430), (320, 500)], 30)
    p.line([(700, 330), (780, 330), (780, 430), (680, 500)], 30)
    p.poly([(300, 240), (700, 240), (680, 470), (590, 570), (410, 570), (320, 470)], YEL, 28)
    p.line([(500, 570), (500, 690)], 50)
    p.rect(350, 690, 650, 770, 20, RED, 26)
    p.star(500, 390, 84, PAPER, 14)


def hockey_shutout(p):
    p.poly([(500, 200), (760, 290), (740, 560), (640, 720), (500, 800), (360, 720), (260, 560), (240, 290)], MINT, 30)
    p.line([(385, 500), (470, 590), (630, 410)], 44, PAPER)
    p.puck(790, 770, 70)


def pair_30(p):
    p.rect(190, 250, 810, 760, 44, PAPER, 28)
    k = 0
    for j in range(3):
        for i in range(4):
            x, y = 290 + i * 140, 370 + j * 135
            if k < 10:
                p.circle(x, y, 44, None, 22, RED)
            else:
                p.circle(x, y, 44, None, 12, '#c9c2ad')
            k += 1
    p.star(790, 250, 84)


BADGES = {
    'kakiate_solo_first': solo_first, 'kakiate_pair_first': pair_first, 'kakiate_hit_first': hit_first,
    'kakiate_got_first': got_first, 'kakiate_hit_clean': hit_clean, 'kakiate_all_both': all_both,
    'kakiate_hit_100': hit_100, 'kakiate_got_50': got_50, 'kakiate_hockey_first': hockey_first,
    'kakiate_hockey_win': hockey_win, 'kakiate_hockey_shutout': hockey_shutout, 'kakiate_pair_30': pair_30,
}


def badge(aid, points):
    im = Image.new('RGB', (N, N), CREAM)
    d = ImageDraw.Draw(im)
    g = s(64)
    for v in range(g // 2, N, g):
        d.line([(v, 0), (v, N)], fill=GRID, width=s(3))
        d.line([(0, v), (N, v)], fill=GRID, width=s(3))
    c, R = N // 2, s(462)
    d.ellipse([c - R, c - R, c + R, c + R], outline=RING[points], width=s(40))
    if points == 100:
        for a in range(0, 360, 20):
            x, y = c + (R - s(20)) * math.cos(math.radians(a)), c + (R - s(20)) * math.sin(math.radians(a))
            d.ellipse([x - s(11), y - s(11), x + s(11), y + s(11)], fill=YEL)
    # 白い紙の札（少しかたむける・下に影）
    card = Image.new('RGBA', (s(1000), s(1000)), (0, 0, 0, 0))
    cd = ImageDraw.Draw(card)
    cd.rounded_rectangle([s(196), s(214), s(804), s(822)], radius=s(54), fill=SHADOW)
    cd.rounded_rectangle([s(196), s(196), s(804), s(804)], radius=s(54), fill=PAPER, outline=NAVY, width=s(20))
    pen = Pen()
    BADGES[aid](pen)
    art = pen.im.resize((s(560), s(560)), Image.LANCZOS)
    card.alpha_composite(art, (s(220), s(220)))
    card = card.rotate(5, resample=Image.BICUBIC)
    im.paste(card, (c - s(500), c - s(500)), card)
    return im.resize((1024, 1024), Image.LANCZOS).convert('RGB')


def main():
    gc = json.loads((ROOT / 'docs' / 'kobo' / 'gamecenter.json').read_text(encoding='utf-8'))
    pts = {a['id']: a['points'] for a in gc['achievements']}
    if set(pts) != set(BADGES):
        sys.exit(f'gamecenter.json と BADGES の id がちがう：{sorted(set(pts) ^ set(BADGES))}')
    ims = {aid: badge(aid, pts[aid]) for aid in pts}
    if len(sys.argv) > 2 and sys.argv[1] == '--sheet':
        t, cols = 256, 4
        sheet = Image.new('RGB', (t * cols, t * math.ceil(len(ims) / cols)), '#808890')
        for i, im in enumerate(ims.values()):
            sm = im.resize((t, t), Image.LANCZOS)
            mask = Image.new('L', (t, t), 0)
            ImageDraw.Draw(mask).ellipse([6, 6, t - 6, t - 6], fill=255)   # Game Center と同じく丸く切りぬいて見る
            sheet.paste(sm, ((i % cols) * t, (i // cols) * t), mask)
        sheet.save(sys.argv[2])
        print('ならべた1枚：', sys.argv[2])
        return
    OUT.mkdir(parents=True, exist_ok=True)
    for aid, im in ims.items():
        im.save(OUT / f'{aid}.png', optimize=True)
    print(f'バッジ {len(ims)} まい → {OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()

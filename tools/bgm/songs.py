"""BGM 3曲の楽譜（make_bgm.py が読む）。書き方：'音:長さ（拍）'・r は休み・| は小節の区切り。
3曲のつながり：調の印はどれも♭1つ（ヘ長調・ニ短調）・はじめの「とん・とん・あがる」の形・木琴のなかま・高い方と低い方のかけあい（仲よくケンカ）。
"""
import random
from midiutil import MIDIFile

STEP = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
KIND = {'': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 7, 10), 'o': (0, 3, 6, 9)}
# 楽器（GM の番号・0から）
MUSICBOX, GLOCK, MARIMBA, XYLO, ACBASS, EBASS, PIZZ = 10, 9, 12, 13, 32, 33, 45
BRASS, BASSOON, RECORDER, FLUTE, SQUARE = 61, 70, 74, 73, 80
# 打楽器（10チャンネルの音の番号）
KICK, STICK, SNARE, HAT, OPENHAT, CRASH, TOM_L, TOM_H, MARACAS, WOOD_H, WOOD_L, TRIANGLE = 36, 37, 38, 42, 46, 49, 45, 48, 70, 76, 77, 81


def pitch(s):
    n = STEP[s[0]] + s.count('#') - s[1:].count('b')
    return 12 * (int(s[-1]) + 1) + n


def bars(text, beats):
    """'C5:1 r:2 | …' → 小節ごとの [(拍, 音, 長さ)]。拍が足りない・多いと止まる"""
    out = []
    for i, bar in enumerate(text.split('|')):
        t, notes = 0, []
        for w in bar.split():
            s, d = w.split(':')
            if s != 'r':
                notes.append((t, pitch(s), float(d)))
            t += float(d)
        if t and abs(t - beats) > 1e-6:
            raise SystemExit(f'小節 {i + 1} の拍が {t}（{beats} のはず）：{bar}')
        out.append(notes)
    return out


def chords(text, low):
    """'F Gm C7' → [(根音の名前の高さ 0〜11, 和音の音)]。和音は low から上の1オクターブにまとめる（にごらない・動きが小さい）"""
    out = []
    for c in text.split():
        root = STEP[c[0]]
        k = c[1:]
        if k[:1] in ('b', '#'):
            root += 1 if k[0] == '#' else -1
            k = k[1:]
        tones = sorted(low + (root + i - low) % 12 for i in KIND[k])
        out.append((root % 12, tones))
    return out


class Score:
    """同じ1ループを2回ならべる（強さのゆらぎも同じ）。切り出しは2回目"""
    def __init__(self, bpm, beats, nbars, progs, swing=0.5, seed=1):
        self.bpm, self.beats, self.nbars, self.swing, self.seed = bpm, beats, nbars, swing, seed
        self.progs, self.ev = progs, []

    def note(self, ch, bar, at, key, dur, vel):
        beat = int(at)
        if abs(at - beat - 0.5) < 1e-6:
            at = beat + self.swing      # はねるリズム（うらの8分をうしろへ）
        self.ev.append((ch, bar * self.beats + at, key, dur, vel))

    def line(self, ch, phrase, vel, only=None, up=0, gate=0.92):
        for b, notes in enumerate(phrase):
            if only is None or b in only:
                for at, key, d in notes:
                    self.note(ch, b, at, key + up, d * gate, vel + (4 if at == 0 else 0))

    def midi(self, path):
        m = MIDIFile(1, deinterleave=False)
        m.addTempo(0, 0, self.bpm)
        for ch, (prog, vol) in self.progs.items():
            if ch != 9:
                m.addProgramChange(0, ch, 0, prog)
            m.addControllerEvent(0, ch, 0, 7, vol)
        for loop in range(2):
            rnd = random.Random(self.seed)
            for ch, t, key, d, vel in self.ev:
                m.addNote(0, ch, key, loop * self.nbars * self.beats + t, d, max(1, min(127, vel + rnd.randint(-5, 5))))
        with open(path, 'wb') as f:
            m.writeFile(f)

    @property
    def seconds(self):
        return self.nbars * self.beats * 60 / self.bpm


def bass_key(root, low=36):
    """根音を low（既定 C2）から上の1オクターブに"""
    return low + (root - low) % 12


def title():
    """のんびりした3拍子。たて笛の歌に、ファゴットがとぼけた返事をする"""
    s = Score(100, 3, 16, {0: (RECORDER, 92), 1: (FLUTE, 96), 2: (MUSICBOX, 127), 3: (BASSOON, 118), 4: (PIZZ, 88),
                           5: (ACBASS, 96), 6: (XYLO, 110), 9: (0, 127)}, seed=11)
    prog = chords('F F#o Gm C7 F Dm C7 F  Bb Bbm F D7 Gm C7 F C7', 57)
    mel = bars('''C5:.5 D5:.5 F5:1 A5:1 | A5:.5 G5:.5 F#5:1 r:1 | G5:.5 A5:.5 Bb5:1 D5:1 | E5:1.5 D5:.5 C5:1 |
        C5:.5 D5:.5 F5:1 A5:1 | D6:1 A5:1 F5:1 | G5:.5 A5:.5 G5:1 E5:1 | F5:1 r:2 |
        D5:1.5 F5:.5 Bb5:1 | Db6:1 Bb5:1 F5:1 | C6:1.5 A5:.5 F5:1 | F#5:1 A5:1 C6:1 |
        Bb5:1.5 A5:.5 G5:1 | E5:.5 F5:.5 G5:1 Bb5:1 | A5:.5 F5:.5 C5:1 F5:1 | r:3''', 3)
    reply = bars('''r:3 | r:2 C4:.5 A3:.5 | r:3 | r:2 Bb3:.5 G3:.5 | r:3 | r:3 | r:3 | r:.5 C4:.5 A3:.5 G3:.5 F3:1 |
        r:3 | r:3 | r:3 | r:2 C4:.5 D4:.5 | r:3 | r:3 | r:3 | C4:.5 Bb3:.5 G3:.5 E3:.5 C3:1''', 3)
    twinkle = bars('''r:3 | r:3 | r:3 | r:3 | r:3 | r:3 | r:3 | r:2 F6:.5 A6:.5 |
        r:.5 F5:.5 Bb5:.5 D6:.5 F6:.5 D6:.5 | r:.5 F5:.5 Bb5:.5 Db6:.5 F6:.5 Db6:.5 | r:.5 F5:.5 A5:.5 C6:.5 F6:.5 C6:.5 |
        r:.5 F#5:.5 A5:.5 C6:.5 D6:.5 C6:.5 | r:.5 D5:.5 G5:.5 Bb5:.5 D6:.5 Bb5:.5 | r:.5 C5:.5 G5:.5 Bb5:.5 C6:.5 Bb5:.5 |
        r:3 | r:2 C6:.5 E6:.5''', 3)
    a, b = range(0, 8), range(8, 16)
    s.line(0, mel, 84, a)
    s.line(2, mel, 64, a, up=12)
    s.line(1, mel, 84, b)
    s.line(2, twinkle, 62)
    s.line(3, reply, 86, gate=0.6)
    s.line(6, mel, 78, (14,), up=12)
    for n, (root, tones) in enumerate(prog):
        low = bass_key(root)
        s.note(5, n, 0, low, 0.9, 88)
        for at in (1, 2):
            if n == 7 and at == 2:
                continue                # 8小節めは、とめて返事を聞かせる
            for key in tones[-3:]:
                s.note(4, n, at, key, 0.4, 66 if at == 1 else 58)
        s.note(9, n, 1, WOOD_H, 0.2, 62)
        s.note(9, n, 2, WOOD_L, 0.2, 54)
        for at in (0, 0.5, 1, 1.5, 2, 2.5):
            s.note(9, n, at, MARACAS, 0.2, 56 if at == int(at) else 42)
    for n in (0, 8):
        s.note(9, n, 0, TRIANGLE, 1, 62)
    return s


def play():
    """しのび足のニ短調。考えるじゃまをしないよう、歌は小節をあけて短く"""
    s = Score(120, 4, 16, {0: (MARIMBA, 104), 1: (BASSOON, 108), 2: (RECORDER, 86), 3: (PIZZ, 96), 4: (ACBASS, 100),
                           5: (GLOCK, 100), 9: (0, 120)}, swing=0.62, seed=23)
    prog = chords('Dm Dm Gm A7 Dm Bb A7 Dm  F C Bb F Gm Dm A7 A7', 55)
    mel = bars('''D5:.5 r:.5 E5:.5 F5:.5 r:2 | r:4 | G5:.5 r:.5 F5:.5 D5:.5 r:2 | r:4 |
        D5:.5 r:.5 E5:.5 F5:.5 A5:1 r:1 | r:1 Bb5:.5 A5:.5 F5:1 D5:1 | E5:.5 r:.5 C#5:.5 E5:.5 G5:1 r:1 | F5:.5 E5:.5 D5:1 r:2 |
        r:4 | r:2 G5:.5 E5:.5 C5:1 | r:4 | r:2 A5:.5 C6:.5 A5:1 | r:4 | r:4 | r:4 | r:4''', 4)
    reply = bars('''r:4 | A3:.5 r:.5 G#3:.5 A3:.5 r:2 | r:4 | C#4:.5 r:.5 E4:.5 C#4:.5 A3:1 r:1 | r:4 | r:4 | r:4 | r:2 A3:.5 A3:.5 D3:1 |
        r:4 | r:4 | r:4 | r:4 | r:4 | r:4 | r:4 | A3:.5 B3:.5 C#4:1 r:2''', 4)
    song = bars('''r:4 | r:4 | r:4 | r:4 | r:4 | r:4 | r:4 | r:4 | C5:1.5 A4:.5 C5:2 | D5:.5 C5:.5 G4:1 r:2 | D5:1.5 Bb4:.5 D5:1 F5:1 | C5:2 r:2 |
        Bb4:1 D5:1 G5:1.5 F5:.5 | F5:1 D5:1 A4:2 | C#5:1 E5:1 G5:1 r:1 | r:4''', 4)
    walk = bars('''D3:1 r:1 A2:1 r:1 | D3:1 r:1 F3:1 F#3:1 | G3:1 r:1 D3:1 r:1 | A2:1 r:1 E3:1 C#3:1 |
        D3:1 r:1 A2:1 r:1 | Bb2:1 r:1 D3:1 Bb2:1 | A2:1 r:1 E3:1 A2:1 | D3:1 A2:1 D3:1 r:1 |
        F2:1 r:1 C3:1 r:1 | E3:1 r:1 C3:1 r:1 | Bb2:1 r:1 F3:1 r:1 | A2:1 r:1 F2:1 F#2:1 |
        G2:1 r:1 D3:1 r:1 | D3:1 r:1 F3:1 D3:1 | A2:1 r:1 C#3:1 E3:1 | A2:1 r:3''', 4)
    s.line(0, mel, 78, gate=0.8)
    s.line(5, mel, 54, (4, 9, 11), up=12, gate=0.8)
    s.line(1, reply, 84, gate=0.55)
    s.line(2, song, 74)
    s.line(4, walk, 78, gate=0.6)
    s.line(3, walk, 62, up=12, gate=0.4)
    for n, (_, tones) in enumerate(prog):
        if n < 15:
            for at in (1, 3):
                for key in (tones[0], tones[-1]) if n < 8 else tones[-3:]:
                    s.note(3, n, at, key, 0.3, 48 if at == 1 else 42)
            for at in (0, 1, 1.5, 2, 3, 3.5):
                s.note(9, n, at, MARACAS, 0.2, 42 if at in (1, 3) else 31)
            for at in (1, 3):
                s.note(9, n, at, STICK, 0.2, 52)
        if n % 4 == 3 and n < 15:
            s.note(9, n, 3.5, WOOD_H, 0.2, 46)
    for at, w in ((2, WOOD_H), (2.5, WOOD_H), (3, WOOD_L)):   # さいごの小節：みんな止まって「こん・ここん」
        s.note(9, 15, at, w, 0.2, 66)
    s.note(9, 8, 0, TRIANGLE, 1, 46)
    return s


def hockey():
    """ラリーのかけあい。ブラスが打って、木琴が打ち返す。後半はそろって高まる"""
    s = Score(150, 4, 16, {0: (BRASS, 100), 1: (SQUARE, 98), 2: (XYLO, 127), 3: (PIZZ, 72), 4: (EBASS, 104),
                           5: (GLOCK, 100), 9: (0, 115)}, seed=37)
    prog = chords('F F Bb C F Dm Gm F  Dm Bb C Am Dm Bb Gm C7', 57)
    mel = bars('''C5:.5 D5:.5 F5:.5 A5:1 F5:.5 A5:1 | r:4 | D5:.5 F5:.5 Bb5:.5 A5:1 G5:.5 F5:1 | r:4 |
        C5:.5 D5:.5 F5:.5 A5:1 F5:.5 C6:1 | A5:.5 F5:.5 D5:.5 A5:1 G5:.5 F5:1 | G5:1 Bb5:1 A5:.5 G5:.5 E5:1 | F5:1 r:.5 F5:.5 F5:1 r:1 |
        D5:1.5 E5:.5 F5:1 A5:1 | Bb5:1.5 A5:.5 F5:2 | E5:1.5 F5:.5 G5:1 C6:1 | A5:2 E5:1 C5:1 |
        D5:.5 E5:.5 F5:.5 D5:.5 A5:1 F5:1 | Bb5:.5 A5:.5 F5:.5 D5:.5 F5:1 Bb5:1 | G5:.5 A5:.5 Bb5:1 D6:1 Bb5:1 |
        C6:1 r:.5 C6:.5 C6:.5 Bb5:.5 G5:.5 E5:.5''', 4)
    ret = bars('''r:4 | C6:.5 A5:.5 F5:.5 C6:1 A5:.5 F5:1 | r:4 | E6:.5 C6:.5 G5:.5 E6:1 D6:.5 C6:1 | r:4 | r:4 | r:4 | r:2 r:1 C6:.5 E6:.5 |
        r:4 | r:2 D6:.5 Bb5:.5 F5:.5 Bb5:.5 | r:4 | r:2 C6:.5 A5:.5 E5:.5 A5:.5 | r:4 | r:4 | r:4 | r:4''', 4)
    s.line(0, mel, 88, gate=0.8)
    s.line(1, mel, 70, range(8, 16), gate=0.85)
    s.line(2, ret, 118, gate=0.8)
    s.line(5, ret, 60, up=12, gate=0.8)
    s.line(2, mel, 84, (4, 5, 6, 12, 13, 14), up=12, gate=0.8)
    for n, (root, tones) in enumerate(prog):
        half = [(root, tones, 0, 8)]
        if n == 6:                      # 7小節めは半分で C へ
            half = [(root, tones, 0, 4), (*chords('C7', 57)[0], 4, 8)]
        for r, tn, i0, i1 in half:
            low = bass_key(r, 36)
            for i in range(i0, i1):
                if n == 7 and i in (1, 6, 7):
                    continue            # 8小節めは「じゃん・じゃじゃん」でそろう
                s.note(4, n, i / 2, low + (12 if i % 4 == 2 else 7 if i % 8 == 7 else 0), 0.4, 88 if i % 2 == 0 else 76)
            for at in (0.5, 1.5, 2.5, 3.5):
                if i0 <= at * 2 < i1 and n != 7:
                    for key in tn[-3:]:
                        s.note(3, n, at, key, 0.25, 70)
        fill = n in (7, 15)
        for i in range(8):
            if not (fill and i >= 4):
                s.note(9, n, i / 2, OPENHAT if i == 7 and n % 4 == 1 else HAT, 0.2, 104 if i % 2 == 0 else 84)
        for at in (0, 1.5, 2) if n % 2 == 0 else (0, 2, 2.5):
            s.note(9, n, at, KICK, 0.3, 98)
        for at in (1,) if fill else (1, 3):
            s.note(9, n, at, SNARE, 0.3, 86)
        if fill:
            for i, d in enumerate((SNARE, SNARE, TOM_H, TOM_L)):
                s.note(9, n, 2 + i * 0.5, d, 0.3, 74 + i * 5)
    for n in (0, 8):
        s.note(9, n, 0, CRASH, 1, 74)
    return s


SONGS = {'title': title, 'play': play, 'hockey': hockey}

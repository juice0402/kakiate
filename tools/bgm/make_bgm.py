#!/usr/bin/env python3
"""BGM を作る：楽譜（songs.py）→ MIDI → 楽器の音 FluidR3_GM（MIT）で鳴らす → 音量をそろえる
→ 2回まわした2回目から1ループを切り出す → mp3（モノラル・64kbps・media/bgm/）。
使い方：SF2=<FluidR3_GM.sf2> FLUIDSYNTH=<fluidsynth> python3 tools/bgm/make_bgm.py [曲の名前…] [--wav <フォルダ>]
fluidsynth がなければ tinysoundfont（pip）で鳴らす。準備は tools/bgm/README.md
"""
import argparse
import os
import re
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from songs import SONGS  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'media' / 'bgm'
SF2 = os.environ.get('SF2', '/usr/share/sounds/sf2/FluidR3_GM.sf2')
SYNTH = os.environ.get('FLUIDSYNTH') or shutil.which('fluidsynth')
RATE, KBPS = 44100, 64
LUFS, PEAK_DB = -18.0, -2.5     # 3曲でそろえる大きさ・山の上限（mp3 にすると少しのびるので余裕を持つ）


def run(*cmd):
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True)
    if r.returncode:
        sys.exit(f'失敗：{cmd[0]}\n{r.stderr[-600:]}')
    return r.stderr


def loudness(path):
    """（ラウドネス LUFS, 本当の山 dBTP）"""
    log = run('ffmpeg', '-hide_banner', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-')
    log = log[log.rindex('Summary:'):]
    return float(re.search(r'I:\s+([-\d.]+) LUFS', log)[1]), float(re.search(r'Peak:\s+([-\d.]+) dBFS', log)[1])


def synth_tiny(mid, wav, seconds):
    import tinysoundfont
    s = tinysoundfont.Synth(gain=-6, samplerate=RATE)
    s.sfload(SF2)
    q = tinysoundfont.Sequencer(s)
    q.midi_load(str(mid))
    with wave.open(str(wav), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(RATE)
        left = round(seconds * RATE)
        while left > 0:
            n = min(64, left)
            f = memoryview(s.generate(n)).cast('B').cast('f')
            w.writeframes(b''.join(int(max(-1, min(1, x)) * 32767).to_bytes(2, 'little', signed=True) for x in f))
            left -= n


def render(name, tmp, keep):
    song = SONGS[name]()
    n = round(song.seconds * RATE)
    if abs(n - song.seconds * RATE) > 1e-6:
        sys.exit(f'{name}：1ループがサンプルの数で割りきれない（{song.seconds}秒）')
    mid, raw, both, cut = (tmp / f'{name}{x}' for x in ('.mid', '_raw.wav', '_both.wav', '.wav'))
    song.midi(mid)
    if SYNTH:   # ゆれ（コーラス）はループと周期が合わないので切る
        run(SYNTH, '-ni', '-q', '-C', '0', '-R', '1', '-g', '0.5', '-r', RATE, '-F', raw, SF2, mid)
    else:
        synth_tiny(mid, raw, song.seconds * 2 + 1)

    # libsndfile なしでビルドした fluidsynth は、頭のない生の音（16ビット・ステレオ）を書く
    with open(raw, 'rb') as f:
        form = [] if f.read(4) == b'RIFF' else ['-f', 's16le', '-ar', RATE, '-ac', 2]

    def master(gain):
        # 山をおさえるのは切り出しの前（つなぎ目の前後で同じ動きにする）
        lim = f'volume={gain:.2f}dB,alimiter=limit={10 ** (PEAK_DB / 20):.4f}:attack=3:release=60:level=false:latency=true'
        run('ffmpeg', '-y', *form, '-i', raw, '-af', f'pan=mono|c0=0.5*c0+0.5*c1,highpass=f=35,{lim}', '-c:a', 'pcm_s16le', both)
        run('ffmpeg', '-y', '-i', both, '-af', f'atrim=start_sample={n}:end_sample={2 * n},asetpts=PTS-STARTPTS', '-c:a', 'pcm_s16le', cut)
        return loudness(cut)[0]
    gain = 0.0
    for _ in range(4):
        gain += LUFS - master(gain)
    master(gain)
    out = OUT / f'{name}.mp3'
    # LAME の情報（頭とおしりのすき間の長さ）が入るので、ブラウザは1ループちょうどの長さにもどす
    run('ffmpeg', '-y', '-i', cut, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', f'{KBPS}k', '-write_xing', '1', '-id3v2_version', '0', out)
    lufs, peak = loudness(out)
    if keep:
        shutil.copy(cut, keep)
        shutil.copy(mid, keep)
    print(f'{name}：{song.seconds:.1f}秒・{out.stat().st_size / 1024:.0f}KB・{lufs} LUFS・山 {peak} dBTP・上げた量 {gain:.1f}dB')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('names', nargs='*', default=[])
    ap.add_argument('--wav', help='切り出した wav と MIDI も置く（点検用）')
    a = ap.parse_args()
    if not os.path.exists(SF2):
        sys.exit(f'楽器の音がない：{SF2}（tools/bgm/README.md の準備）')
    OUT.mkdir(parents=True, exist_ok=True)
    if a.wav:
        os.makedirs(a.wav, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='bgm-') as d:
        for nm in a.names or SONGS:
            render(nm, Path(d), a.wav)

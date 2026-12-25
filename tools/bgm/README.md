# BGM の作り方（tools/bgm）

## いまある曲（media/bgm/）
| ファイル | 曲 | 調・テンポ | 1ループ | 大きさ |
| --- | --- | --- | --- | --- |
| title.mp3 | ホーム・待合・リザルト：のんびりの3拍子（たて笛・フルート・オルゴール・ファゴットの返事・ピチカート・ベース・小さい打楽器） | ヘ長調・100BPM・3拍子16小節 | 28.8秒 | 226KB |
| play.mp3 | お絵描きバトル：しのび足（マリンバ・ファゴット・たて笛・ピチカート・ベース・小さい打楽器） | ニ短調・120BPM・4拍子16小節（少しはねる） | 32.0秒 | 250KB |
| hockey.mp3 | お絵描きホッケー：ラリーのかけあい（ブラス・シンセ・木琴・ピチカート・ベース・ドラム） | ヘ長調・150BPM・4拍子16小節 | 25.6秒 | 200KB |

どれも A（8小節）＋B（8小節）・1ループぶんだけ・モノラル・64kbps・約 -18.4 LUFS（3曲でそろえてある）。

## 作り方
1. 楽譜を `songs.py` に書く（拍が合わない小節があると止まる）
2. `SF2=<FluidR3_GM.sf2> FLUIDSYNTH=<fluidsynth> python3 tools/bgm/make_bgm.py [曲の名前…]` で media/bgm/ の mp3 を作りなおす（`--wav <フォルダ>` で点検用の wav と MIDI も）
   - 2回まわした2回目から1ループを切り出す（はじめに1回目の余韻が入る＝くり返してもつながる）。強さのゆらぎは毎回同じなので、同じ道具なら同じファイルになる
   - 1ループはサンプルの数（44100Hz）で割りきれるテンポにする（割りきれないと止まる）
3. `node tools/build.mjs`
- 新しい曲は `songs.py` に関数を足して SONGS に入れ、`src/data/media.js` に1行
- Claude は耳で聞けない。しょーくんに聞いてもらって直す

## 準備（はじめの1回・リポジトリに入れない）
- `pip install --break-system-packages midiutil`・ffmpeg（libmp3lame つき）
- 楽器の音：`curl -L -o FluidR3_GM.sf2 https://github.com/pianobooster/fluid-soundfont/releases/download/v3.1/FluidR3_GM.sf2`（約148MB）
- 鳴らす道具：FluidSynth。いまの3曲は GitHub のソース v2.4.7 をビルドして作った
  - `git clone --depth 1 -b v2.4.7 https://github.com/FluidSynth/fluidsynth && cmake -S fluidsynth -B build -DCMAKE_BUILD_TYPE=Release && cmake --build build -j8` → `build/src/fluidsynth`
  - なければ `pip install --break-system-packages --no-deps tinysoundfont` でも鳴る（ひびきが少しちがう）

## ゲームで鳴らすとき
- Web Audio（decodeAudioData → loop）で鳴らす。mp3 に LAME の情報が入っているので、Chromium では長さが1ループちょうどになる（ずれ 0ms・44100Hz と 48000Hz で確かめた）。iPhone・iPad の Safari は未確認

## 権利（claude/game-art-rule.md の「音」）
- 曲はコードで作った物（C）。楽器の音 FluidR3_GM は MIT ライセンス（Frank Wen）

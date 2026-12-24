// コードで作る音（C・ファイルなし）。同じ名前の音のファイルが media.js にあれば、そちらを鳴らす
// 効果音：notes＝[[高さ Hz, 始まり秒, 長さ秒], …]
export const SFX = {
  tap: { wave: 'triangle', vol: 0.25, notes: [[660, 0, 0.05]] },
  go: { wave: 'triangle', vol: 0.28, notes: [[523, 0, 0.07], [784, 0.07, 0.12]] },                       // セットの始まり
  ok: { wave: 'square', vol: 0.1, notes: [[1047, 0, 0.05], [1319, 0.05, 0.05], [1568, 0.1, 0.12]] },     // 正解
  slam: { wave: 'triangle', vol: 0.5, notes: [[170, 0, 0.05], [95, 0.025, 0.11]] },                      // 答えの札をたたきつける
  ng: { wave: 'sawtooth', vol: 0.08, notes: [[196, 0, 0.1], [175, 0.1, 0.12]] },                         // まちがい
  star: { wave: 'square', vol: 0.1, notes: [[988, 0, 0.05], [1319, 0.05, 0.09]] },                       // 星をおくる
  end: { wave: 'triangle', vol: 0.3, notes: [[784, 0, 0.1], [659, 0.1, 0.1], [523, 0.2, 0.25]] },        // 試合の終わり
};

// BGM：1ループぶん。steps＝16分音符の数・parts の notes＝[[何こま目, MIDI の高さ, 何こま], …]
const arp = (chords, every, len) => chords.flatMap((c, i) => c.map((m, j) => [i * c.length * every + j * every, m, len]));
const bass = (roots, each) => roots.map((m, i) => [i * each, m, each - 1]);
const CHORDS = [[60, 64, 67, 72], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]];

export const MUSIC = {
  title: { bpm: 92, steps: 32, parts: [
    { wave: 'triangle', vol: 0.16, notes: arp(CHORDS, 2, 2) },
    { wave: 'sine', vol: 0.2, notes: bass([48, 45, 41, 43], 8) },
  ] },
  play: { bpm: 128, steps: 32, parts: [
    { wave: 'square', vol: 0.05, notes: arp(CHORDS, 2, 1) },
    { wave: 'triangle', vol: 0.2, notes: bass([36, 33, 29, 31], 8) },
  ] },
};

// お題の表を小さく持つ（12/27・お題 3,002こ × 9言語で index.html が重くなったので）
// - 日本語のほかの言語は、WORDS の順にならべた1本の字（1行に「名前|別の言い方|…」）で持つ＝id のくり返しを書かない
// - words（id → 名前）と alt（id → 別の言い方のならび）は、その言語を はじめて使うときに作る（使わない言語は作らない）
import { WORDS } from '../words.js';

export function unpack(raw) {
  const words = {}, alt = {};
  raw.split('\n').forEach((line, i) => {
    const id = WORDS[i];
    if (!line || !id) return;
    const list = line.split('|');
    if (list[0]) words[id] = list[0];
    if (list.length > 1) alt[id] = list.slice(1);
  });
  return { words, alt };
}

// 言語の表（画面の字）に、words と alt を足して返す
export function withWords(table, raw) {
  let got = null;
  const open = () => got || (got = unpack(raw));
  Object.defineProperty(table, 'words', { enumerable: true, get: () => open().words });
  Object.defineProperty(table, 'alt', { enumerable: true, get: () => open().alt });
  return table;
}

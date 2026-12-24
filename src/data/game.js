// 見本のゲームの数字と字（新しいゲームは src/game/ といっしょに、ここを書きかえる）
import { CONFIG } from './config.js';

export const ROUND_SEC = 20;          // 1回の長さ
export const SPAWN_SEC = 0.55;        // 玉が出る間
export const BALL = { r: 26, life: 2.4, goldRate: 0.1, gold: 5 };
export const SWIPE_COOL = 3;          // スワイプ（オンのときだけ）で全部取ったあと、次まで
export const STICK_SPEED = 240;       // スティック（オンのときだけ）で動く速さ（px／秒）
export const COLORS = { red: '#d9553f', blue: '#3f78d9', gold: '#d9a93f' };

export const ITEMS = [
  { id: 'red', name: '赤い玉', price: 0 },
  { id: 'blue', name: '青い玉', price: 30 },
  { id: 'gold', name: '金の玉', price: 120 },
];

// 実績の id（docs/kobo/gamecenter.json と同じ。頭は記号）
export const ACH = { first: `${CONFIG.id}_first`, coin50: `${CONFIG.id}_coin50`, shop: `${CONFIG.id}_shop` };
export const REVIEW_AT = 3;           // この回数あそんだ結果で、レビューのお願い

export const TEXT = {
  howto: '出てくる玉をタップしてコインを集めよう。金の玉は5コイン。20秒で終わり。',
  tutorial: '玉をタップしてね',
  quit: 'やめてタイトルにもどる？このラウンドのコインはもらえないよ',
  reset: 'セーブを消して最初からにする？音の設定は残るよ',
  resetDone: 'セーブを消しました',
  short: 'コインが足りないよ',
  best: 'さいこう記録',
};
export const shareText = (n) => `${CONFIG.name}で ${n} コイン集めたよ`;
export const boughtText = (name) => `${name}を買いました`;

export const CREDITS = [
  '字：端末の字',
  '音：コードで作った音',
  '絵：コードで描いた絵',
];

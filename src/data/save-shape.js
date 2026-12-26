// セーブの形（型・範囲・既定の値）。ここにない項目は読みこむときに捨てる
// 項目を足すだけなら版はそのまま（前のセーブには既定の値で入る）。名前や意味を変える・消すときは config.js の saveVersion を1つ上げ、
// save-migrate.js に移しかえを足し、tests/fixtures に前の版のセーブを置く
import { CONFIG } from './config.js';
import { int, bool, str, map } from '../core/shape.js';

export const SAVE_SHAPE = {
  wallet: { coin: int(0, 999999999) },   // お金（wallet.js だけが足し引きする）
  got: map(int(0, 1), CONFIG.grantMax),  // ずっと1回だけのごほうびの印（wallet.grant・消さない）
  runs: map(int(0, 1), CONFIG.runKeep),  // 1回の遊びの結果の印（wallet.grantRun・新しい方だけ残す）
  ach: map(int(0, 1), 100),              // 取った実績（app.achieve）
  best: int(0, 999999999),               // 最高記録
  plays: int(0, 999999999),              // 遊んだ回数
  items: map(int(0, 99), 200),           // 持っている物
  color: str(16, 'red', ['red', 'blue', 'gold']),   // 見本：玉の色
  tutorial: bool(false),                 // 案内を見たか
  seatKey: str(64, ''),                  // 席の合鍵（この端末のしるし。部屋にもどるときに使う・サーバーは外に出さない）
  room: str(8, ''),                      // いま入っている部屋のコード（もどるため）
  roomAt: int(0, 9999999999999),         // その部屋に入った時刻
  wins: int(0, 999999999),               // 対戦で勝った回数
  gcHit: int(0, 999999999),              // ともだちの絵を当てた合計（Game Center の実績・src/game/gc.js）
  gcGot: int(0, 999999999),              // 自分の絵を当ててもらった合計
  gcPair: int(0, 999999999),             // ともだちと さいごまで遊んだ試合の合計
  lastAt: int(0, 9999999999999),         // 前にセーブした時刻（留守の時間を数える）
};

// 設定（「最初から」で消さない・別のキー <id>.opt）
export const OPT_SHAPE = {
  mute: bool(false),
  bgm: int(0, 100, 60),
  se: int(0, 100, 80),
  seat: str(64, ''),                     // 席の合鍵（この端末のしるし。「最初から」でも変えない＝ブロックがはずれないように）
  lang: str(12, ''),                     // 言語（''＝端末の言語）
  agree: int(0, 999, 0),                 // 同意した利用規約の版（data/game.js の LEGAL.ver。0＝まだ。「最初から」でも消さない）
};

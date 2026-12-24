// 通信の数字。ver：きまり・お題の表・便りの形を変えたら上げる（ちがう版どうしは同じ部屋に入れない）
export const NET = {
  ver: 'k1',
  api: 'https://kakiate-api.juice-juice-0402.workers.dev',   // 部屋のサーバー（server/）。このページ自体がそこから出ているときは、同じ所を使う
  sendMs: 5000,        // 絵を送る間（約5秒ごと＝守るルール）
  pingMs: 5000,        // つながっているかの便り
  deadMs: 12000,       // この間 何も届かなければ つなぎ直す
  giveUpMs: 90000,     // つなぎ直しをあきらめるまで
  roomKeepMs: 15 * 60e3,   // 「対戦にもどる」を出しておく間
};

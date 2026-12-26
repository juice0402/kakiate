// Game Center の実績（実績だけ・ランキングなし）。id は docs/kobo/gamecenter.json と同じ＝一度 App Store に出したら変えない・使い回さない
// - 数えるのは、ともだちとの対戦（部屋）だけ。ひとり練習は「さいごまで遊んだ」の1つだけ
// - 見るのは「変わったしゅんかん」（前の知らせ → いまの知らせ）。入り直したあとの最初の知らせ・見本の画面（demo）では数えない
// - 送るのは core/app.js の achieve（アプリの中だけで動く・ブラウザでは印をセーブに残すだけ）
import { data, markDirty } from '../core/save.js';
import { achieve } from '../core/app.js';
import { RULE } from '../rules/match.js';
import { ICE } from '../rules/hockey.js';

export const GC = { hitMany: 100, gotMany: 50, pairMany: 30 };   // 名探偵・画伯・常連さん

const st = { g: 0, both: new Set() };   // いまの試合で、2人とも当てたセットの番号（以心伝心）

function take(k) { const id = `kakiate_${k}`; if (data.ach[id] !== 1) achieve(id); }
function bump(k) { data[k] = (data[k] || 0) + 1; markDirty(); return data[k]; }
function pairDone() { take('pair_first'); if (bump('gcPair') >= GC.pairMany) take('pair_30'); }

export function gcReset() { st.g = 0; st.both.clear(); }

// kind：'solo' か 'net'／prev：前の知らせ（なければ null）／v：いまの知らせ
export function gcTrack(kind, prev, v) {
  if (!v) return;
  const g = v.g || 1;
  if (st.g !== g) { st.g = g; st.both.clear(); }
  if (!prev || (prev.g || 1) !== g) return;
  const net = kind === 'net';
  if (v.ice) {
    // ホッケー：点で決まった試合だけ（切断や退出で終わった試合は数えない）
    if (!net || !prev.ice || prev.phase !== 'hockey' || v.phase !== 'done') return;
    const me = v.ice.score[v.i] || 0, you = v.ice.score[1 - v.i] || 0;
    if (Math.max(me, you) < ICE.points) return;
    take('hockey_first');
    if (bump('gcPair') >= GC.pairMany) take('pair_30');
    if (me >= ICE.points) { take('hockey_win'); if (you === 0) take('hockey_shutout'); }
    return;
  }
  if (prev.ice || prev.round !== v.round) return;
  if (!net) {
    if (kind === 'solo' && prev.phase !== 'done' && v.phase === 'done' && v.loser == null && v.round >= RULE.rounds) take('solo_first');
    return;
  }
  if (!prev.hit && v.hit) {
    take('hit_first');
    if (!v.miss) take('hit_clean');
    if (bump('gcHit') >= GC.hitMany) take('hit_100');
  }
  if (!prev.solved && v.solved) {
    take('got_first');
    if (bump('gcGot') >= GC.gotMany) take('got_50');
  }
  if (prev.phase === 'play' && v.phase !== 'play') {
    if (v.hit && v.solved && v.loser == null) st.both.add(v.round);
    if (v.phase === 'judge') {   // 5セットをさいごまで
      pairDone();
      if (st.both.size >= RULE.rounds) take('all_both');
    }
  }
}

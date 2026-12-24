// 送信済みの線は手元のペンが書き足しても変わらないように持つ。
// 描きかけの線が伸びたら、増えた座標だけを送る。消したときはその線から置き換える。
export function applyArt(prev, { keep, add, tail }) {
  const lines = prev.slice(0, keep).concat(add);
  if (tail) lines[keep - 1] = prev[keep - 1].concat(tail);
  return lines;
}

export function artSender() {
  let round = 0, rev = 0, prev = [], retry = false;
  function reset(r, lines, n) {
    round = r; rev = n; prev = lines.map(l => l.slice()); retry = false;
  }
  function common(lines) {
    let k = 0;
    while (k < prev.length && k < lines.length && prev[k].length === lines[k].length &&
      prev[k].every((v, j) => v === lines[k][j])) k++;
    return k;
  }
  return {
    reset,
    retry(r, n) {
      if (r !== round) return false;
      reset(r, [], n); retry = true;
      return true;
    },
    draw(r, lines, tx) {
      if (round !== r) reset(r, [], 0);
      let keep = common(lines);
      if (!retry && keep === prev.length && keep === lines.length) return true;
      const a = prev[keep], b = lines[keep];
      let tail;
      if (a && b && b.length > a.length && a.every((v, j) => v === b[j])) {
        tail = b.slice(a.length); keep++;
      }
      const add = lines.slice(keep);
      if (!tx({ t: 'draw', r, base: rev, keep, add, tail })) return false;
      prev = applyArt(prev, { keep, add: add.map(l => l.slice()), tail });
      rev++; retry = false;
      return true;
    },
    final(r, lines, confirmed, tx) {
      // 結果と一緒に受け取った版で確認。行き違い・未送信の線があれば丸ごと補う。
      if (round === r && !retry && confirmed === rev && prev.length === lines.length && common(lines) === lines.length) return true;
      return tx({ t: 'fin', r, lines });
    },
  };
}

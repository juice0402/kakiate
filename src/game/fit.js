// 字を箱に合わせる（言語で言葉の長さがちがう所用・12/25 codex-irai #44）。
// 決まり：字が変わったとき・画面の大きさが変わったときだけ呼ぶ（毎こま呼ばない＝大きさをはかるので重い）

// 箱からはみ出す間、字を少しずつ小さくする（min＝もとの何倍まで）。箱は、幅か高さが決まっていること
export function fitText(el, min = 0.7) {
  el.style.fontSize = '';
  if (!el.clientWidth) return;
  const over = () => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
  if (!over()) return;
  const base = parseFloat(getComputedStyle(el).fontSize);
  for (let k = 0.94; k > min - 0.01 && over(); k -= 0.06) el.style.fontSize = `${(base * k).toFixed(2)}px`;
}

// 入力例（placeholder）が欄に入らないとき、入力例の字だけ小さくする（CSS の --ph）。打つ字の大きさは変えない
// rem・weight＝入力例の字の大きさと太さ（CSS の ::placeholder と同じ数を渡す）
let pen = null;
export function fitPh(input, rem, weight = 400, min = 0.72) {
  input.style.removeProperty('--ph');
  const box = getComputedStyle(input), room = input.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight);
  if (room <= 0 || !input.placeholder) return;
  const px = rem * parseFloat(getComputedStyle(document.documentElement).fontSize);
  pen = pen || document.createElement('canvas').getContext('2d');
  pen.font = `${weight} ${px}px ${box.fontFamily}`;
  const need = pen.measureText(input.placeholder).width + 2;
  if (need > room) input.style.setProperty('--ph', `${Math.max(px * min, px * room / need).toFixed(2)}px`);
}

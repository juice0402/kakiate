// App Store のスクショ（#shot=）用の決め打ち：お題のならびと、自分の紙に出す絵
// deck＝セットごとに「自分のお題・相手のお題」の順（相手の絵は words.js の SAMPLES）。絵は 480×300 の中・「色 x y x y …」を | でつなぐ
import { SAMPLES } from './words.js';

export const SHOT = {
  deck: ['sun', 'ship', 'apple', 'house', 'cat', 'fish', 'star', 'mountain', 'umbrella', 'letter'],
  art: {
    sun: '4 298 150 290 179 269 200 240 208 211 200 190 179 182 150 190 121 211 100 240 92 269 100 290 121 298 150|1 316 150 344 150|1 294 204 314 224|1 240 226 240 254|1 186 204 166 224|1 164 150 136 150|1 186 96 166 76|1 240 74 240 46|1 294 96 314 76',
    apple: '1 240 112 270 96 305 104 326 134 328 174 310 214 280 240 240 232 200 240 170 214 152 174 154 134 175 104 210 96 240 112|0 240 112 246 84 258 66|3 250 84 276 66 298 74 274 90 250 84',
  },
  color: { cat: 0, star: 4, umbrella: 2 },   // SAMPLES の絵を自分の紙に出すときの色
};

// お題（words.js の名前）の絵を、線のならび [色, x, y, …] にする
export function shotLines(word) {
  const own = SHOT.art[word];
  if (own) return own.split('|').map((a) => a.split(' ').map(Number));
  const s = SAMPLES[word] || '';
  return s ? s.split('|').map((a) => [SHOT.color[word] || 0, ...a.split(' ').map(Number)]) : [];
}

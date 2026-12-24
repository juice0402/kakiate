// お題の表。通信では番号（この順）で送り、名前は言葉の表（src/data/lang/）から引く＝言語がちがう2人でも遊べる
// 順番を変える・消すと、版のちがう人と番号がずれる → 変えたら src/data/net.js の NET.ver を上げる。足すのは最後に（RULE.words も）
export const WORDS = [
  'cat', 'dog', 'rabbit', 'elephant', 'giraffe', 'pig', 'fish', 'octopus', 'crab', 'penguin',
  'snake', 'turtle', 'butterfly', 'whale', 'chick', 'apple', 'watermelon', 'banana', 'strawberry', 'carrot',
  'onigiri', 'pudding', 'icecream', 'donut', 'mushroom', 'pizza', 'friedegg', 'cherry', 'car', 'train',
  'ship', 'airplane', 'rocket', 'bicycle', 'umbrella', 'scissors', 'clock', 'glasses', 'pencil', 'shoe',
  'hat', 'bag', 'house', 'castle', 'mountain', 'sun', 'moon', 'star', 'rainbow', 'snowman',
  'lightning', 'ghost', 'flower', 'tree', 'cake', 'guitar', 'tv', 'balloon', 'letter', 'key',
];

// ひとり練習の見本の絵（コードで書いた線＝C。GPT の試作から）。線は「x y x y …」を | で区切る・色は黒
export const SAMPLES = {
  house: '110 135 240 34 370 135 110 135 145 135 145 265 335 265 335 135|212 265 212 188 268 188 268 265',
  star: '240 19 278 110 382 110 300 172 329 269 240 210 151 269 180 172 98 110 202 110 240 19',
  fish: '322 150 276 95 200 78 130 102 75 150 130 198 200 222 276 205 322 150 390 94 390 206 322 150|144 135 148 135|180 91 200 150 180 209',
  umbrella: '68 143 98 92 150 59 240 40 330 59 382 92 412 143 68 143|240 20 240 244 225 264 202 264 187 244',
  ship: '65 180 415 180 360 246 120 246 65 180|225 180 225 22 352 154 225 154|52 270 109 258 166 270 223 258 280 270 337 258 394 270',
  letter: '75 58 405 58 405 242 75 242 75 58 240 174 405 58|75 242 201 148|405 242 279 148',
  mountain: '45 245 204 44 370 245 45 245|152 112 187 142 214 106 236 139 268 122',
  cat: '125 130 130 40 192 90 288 90 350 40 355 130 368 194 320 245 240 262 160 245 112 194 125 130|182 151 186 151|294 151 298 151|220 193 240 206 260 193|150 184 64 164|330 184 416 164',
};

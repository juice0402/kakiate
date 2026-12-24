// 絵・音・字の表。ここにないファイルはビルドが入れない（使っていない物が混ざらない）
// kind：A＝AI で作った絵（Codex・Canva の AI）／C＝コード・手描き・CC0 など（claude/game-art-rule.md）。B は入れない
// note：A はプロンプトか依頼書のパス、C は出どころ（配布元・ライセンス）
// 使い方：絵は art.img('<name>')、音は sound.se('<name>')・sound.bgm('<name>')、字は CSS の url(media:<name>)
export const MEDIA = [
  // { name: 'hero', file: 'media/art/hero.webp', kind: 'A', tool: 'Codex', date: '2026-12-20', note: 'art-irai requests/<記号>/hero.md' },
  // { name: 'coin', file: 'media/sfx/coin.mp3', kind: 'C', tool: 'コード', date: '2026-12-20', note: 'tools/sfx で作った音' },
];

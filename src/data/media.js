// 絵・音・字の表。ここにないファイルはビルドが入れない（使っていない物が混ざらない）
// kind：A＝AI で作った絵（Codex・Canva の AI）／C＝コード・手描き・CC0 など（claude/game-art-rule.md）。B は入れない
// note：A はプロンプトか依頼書のパス、C は出どころ（配布元・ライセンス）
// 使い方：絵は art.img('<name>')、音は sound.se('<name>')・sound.bgm('<name>')、字は CSS の url(media:<name>)
export const MEDIA = [
  { name: 'hanpen-title', file: 'media/art/hanpen-title.webp', kind: 'A', tool: 'Codex', date: '2026-12-25', note: 'art-irai requests/kakiate/hanpen-title.md（タイトル画面・元の絵 sources/kakiate/hanpen.png＝ねりもんの はんぺん）' },
  { name: 'hanpen-oekaki', file: 'media/art/hanpen-oekaki.webp', kind: 'A', tool: 'Codex', date: '2026-12-25', note: 'art-irai requests/kakiate/hanpen-oekaki.md（遊びの札：お絵描きバトル・元の絵 sources/kakiate/hanpen.png＝ねりもんの はんぺん）' },
  { name: 'hanpen-hockey', file: 'media/art/hanpen-hockey.webp', kind: 'A', tool: 'Codex', date: '2026-12-25', note: 'art-irai requests/kakiate/hanpen-hockey.md（遊びの札：お絵描きホッケー・元の絵 sources/kakiate/hanpen.png＝ねりもんの はんぺん）' },
  { name: 'asobi-kobo-logo', file: 'media/art/asobi-kobo-logo.svg', kind: 'C', tool: 'コード', date: '2026-12-26', note: 'あそび工房のロゴ（顔と字だけの版）。asobi-talk の public/img/brand/asobi-kobo-logo-compact.svg の写し（司令塔がコードで描いた物・docs/brand/make.py・字は Zen Maru Gothic〔OFL 1.1〕を形にしてある）。形・色・比を変えない（asobi-talk の docs/brand/README.md・連絡板 B8）' },
  // { name: 'hero', file: 'media/art/hero.webp', kind: 'A', tool: 'Codex', date: '2026-12-20', note: 'art-irai requests/<記号>/hero.md' },
  // { name: 'coin', file: 'media/sfx/coin.mp3', kind: 'C', tool: 'コード', date: '2026-12-20', note: 'tools/sfx で作った音' },
  { name: 'title', file: 'media/bgm/title.mp3', kind: 'C', tool: 'コード', date: '2026-12-25', note: 'tools/bgm/make_bgm.py で作った曲・楽器の音 FluidR3_GM（Frank Wen・MIT）' },
  { name: 'play', file: 'media/bgm/play.mp3', kind: 'C', tool: 'コード', date: '2026-12-25', note: 'tools/bgm/make_bgm.py で作った曲・楽器の音 FluidR3_GM（Frank Wen・MIT）' },
  { name: 'hockey', file: 'media/bgm/hockey.mp3', kind: 'C', tool: 'コード', date: '2026-12-25', note: 'tools/bgm/make_bgm.py で作った曲・楽器の音 FluidR3_GM（Frank Wen・MIT）' },
];

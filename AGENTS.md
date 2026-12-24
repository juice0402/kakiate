# AGENTS.md（Codex がデバッグで読む）

このリポジトリは、あそび工房のゲーム「かきあて！お絵描きバトル」（ひな形 v1.2 から）。デバッグの頼みは art-irai の DEBUG.md の決まりで動く（見つける係。ここのコードは直さない）。

- まず docs/MAP.md（地図）。読むのは src/ と tools/ と tests/。index.html と assets/ は自動で作るファイルなので中身を読まない（大きさだけ数える）。`<script type="text/x-b64"` の行は埋めこんだ絵と音
- 確かめ：`npm test`（ブラウザなし）・`node tools/build.mjs --check`・`python3 tools/shot.py --sizes all`（playwright があるとき）
- 開く所：`index.html?scene=title`（title・play・result・shop・settings。セーブを読まない・書かない）。`?dev=1` は調べる道具
- 道具とページの約束は window.__hina（docs/MAP.md の「道具との約束」）
- 連打の守りは src/core/guard.js（act・busy）・お金とごほうびは src/core/wallet.js（spend・grant・grantRun）・場面の切りかえは src/core/scene.js（go）。これを通らない所を見つけたら報告する
- 決まり：絵と音は src/data/media.js の表から（A か C）・お金はゲームの中で遊んでためる物だけ（運で増えるしくみなし）・ほかのゲームの名前や「〇〇風」を書かない

# かきあて！お絵描きバトル（kakiate）

**作業の前に docs/WORK.md を読み、開いている PR の一覧を見る**（GPT との共同の作業場＝プロジェクトの claude/code-rules.md の I。持ち場と受けわたしは PR の題・本文の「さわるファイル」「受けわたし」で見る・作業を始めたら早めに PR を出す・WORK.md には PR ごとに書かない。大事な所は docs/GUARD.md）。

担当のチャットは【kakiate】。ひな形 v1.2 から作った（juice0402/game-hinagata）。企画と決まりはプロジェクトの資料（claude/kakiate-game-idea.md）。

## まず読む
- docs/MAP.md（地図）→ 検索 → その範囲だけ読む → Edit で変わる所だけ（プロジェクトの claude/code-rules.md）

## 作りの決まり
- 直すのは src/ と media/。index.html（と assets/）は `node tools/build.mjs` が作る（手で直さない・読まない）
- 中身を足すだけの直しは src/data/ だけで。src/core はひな形の部品（直したら【hinagata】に1行で伝える）
- 書き方はビルドの決まり（docs/MAP.md）。1ファイル400行まで。base64 を src に書かない
- 連打の守り（審査の人は iPad で連打する）：ボタンは act・お金は wallet（spend・grant・grantRun）・場面は go・案内は guide（画面をふさがない）
- セーブのキー kakiate.v1。項目を足すだけなら版はそのまま。名前や意味を変える・消すときは config.js の saveVersion を上げ、save-migrate.js と tests/fixtures/save-v<前の版>.json
- 絵と音は src/data/media.js の表から（A か C・claude/game-art-rule.md）。ゲームの中の絵は Codex（art-irai）
- 対戦のきまりは src/rules/match.js（サーバー server/ とひとり練習が同じ物を使う）。きまり・お題の表・便りの形を変えたら src/data/net.js の NET.ver を上げる
- 画面の字は src/data/lang/ja.js（コードに直書きしない・data-t か t()）。ほかの8言語は i18n/<言語>.json と i18n/<言語>-words.json を直して `node tools/lang.mjs`（src/data/lang/<言語>.js は自動で作る・手で直さない）。日本語に字を足したら codex-irai の【翻訳】（docs/MAP.md の「言葉」）
- **人の字を届けない**：利用者が自由に打った字・声・文を、ほかの利用者にそのまま届けるしくみ（チャット・名前の自由入力・定型文やスタンプも）は、作る前に司令塔へ（docs/MAP.md の「人の字を届けない」）
- App Store の材料は docs/kobo/IOS.md。利用規約とプライバシーポリシーの文は docs/kobo/online.json（サーバーが持つ物・相手に見える物を変えたら、ここも直して【ios】に知らせる）
- サーバーは main に入ると出る（.github/workflows/server.yml）。2台でためすページ https://kakiate-api.juice-juice-0402.workers.dev
- 確かめ：`npm test`・`python3 tools/shot.py --sizes all`（9つの大きさ）・`python3 tools/solocheck.py`・通信は docs/MAP.md の「確かめ」
- 公開・ライセンスなし。ほかのゲームの名前や「〇〇風」を、コード・コメント・issue・PR に書かない

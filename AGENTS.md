# GPT（Codex）へ：かきあて！お絵描きバトル（記号 kakiate）
このリポジトリは Claude（ぽぽち）と GPT の共同の作業場。作るのはどちらでもよい。決めるのはしょーくん。
1. 作業の前に docs/WORK.md を読む（いまのリーダー・役わり・決まり）。開いている PR の一覧（題・本文の「さわるファイル」）を見る
2. 作業を始めたら早めに PR を出す（とちゅうでもよい・題に何をするか・本文に「さわるファイル」）。開いているほかの PR の「さわるファイル」はさわらない（必要なら自分の PR の本文に書いて止まる）。docs/WORK.md には PR ごとに書かない（同時の PR がぶつかるため）
3. 枝は gpt/<話題>。始める前に最新の main から切る。main に直接 push しない。PR まで。マージは、しょーくんが Claude のチャット【kakiate】で「ここでマージして」と言ったとき（自動のマージの係はまだない）。docs/GUARD.md の大事な所をさわった PR は、Claude が見てから
3b. ふだんの役割：Claude＝土台・設計・新しいしくみの実装・デバッグ／GPT＝作り込み・数の多い改修。しばりではない（入れかわるときは PR の本文に1行書けば、どちらも全部してよい）
4. 終わったら PR の本文に「受けわたし：<次に見てほしいこと>」を書く
5. 守る決まり：docs/MAP.md（地図）→ 検索 → その範囲だけ読む・index.html は自動で作るファイル（読まない・手で直さない・src を直したら `node tools/build.mjs`）・セーブのキーと形を変えない・出口（index.html の場所）を変えない・お金で運をまわす形を入れない・ほかのゲームの名前や「〇〇風」を書かない
6. きまりを変えたら：対戦のきまりは src/rules/match.js（数字は RULE）。お題の表・便りの形・きまりを変えたら src/data/net.js の NET.ver を上げる。画面の字は src/data/lang/ja.js に（コードに直書きしない）
7. 確かめ（どれも通してから PR）：`npm test`・`node tools/build.mjs --check`・`python3 tools/shot.py --sizes all`・`python3 tools/solocheck.py`。通信をさわったら、`cd server && npm i && npm run public && npx wrangler dev --port 8799` を動かして `node tools/roomtest.mjs`・`python3 tools/paircheck.py`
8. 迷ったら作らずに、PR の本文かチャットでしょーくんに聞く

## デバッグの頼み（codex-irai の【デバッグ】）で読むとき
- 開く所：`index.html?scene=title`（title・wait・play・result・settings。セーブを読まない・書かない・通信しない）。`?dev=1` は調べる道具・`?lang=<言語>`
- 道具とページの約束は window.__hina（docs/MAP.md）。`__hina.kaki()` で試合のようす
- 動かすコマンド：`npm test`・`python3 tools/mash.py 20`・`python3 tools/savecheck.py`・`python3 tools/perf.py`・`python3 tools/solocheck.py`

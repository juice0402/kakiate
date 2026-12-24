# 地図（かきあて！お絵描きバトル）

読み方：この地図 → 検索（grep -n）→ その範囲だけ読む → Edit で変わる所だけ（claude/code-rules.md の A）。行は目安。

## 出口と作り方
- 出口：index.html（config.js の exit が 'assets' なら index.html＋assets/）。**自動で作るファイル・読まない・手で直さない**
- 作る：`node tools/build.mjs`／確かめ：`node tools/build.mjs --check`／試しのページ：`node tools/build.mjs --artifact <出力.html>`
- index.html の `<script type="text/x-b64" …>` の行は埋めこんだ絵と音（読まない）

## 書き方の決まり（ビルドが止める）
- import と export は行の頭から1行で。import は `{ a, b as c }` か `* as X`、パスは './〜.js' か '../〜.js'
- export するのは function・const・class・`{ }` だけ（let・var・default は使わない。変わる値は関数かオブジェクトで渡す）
- import がまわらない・`import( )` は使わない・テンプレート文字列の外で ` を字として使わない
- src/core はトップレベルで DOM をさわらない（npm test で読めるように）

## ファイル
| ファイル | 役目 |
| --- | --- |
| src/index.html | ページの元。場面の `<section class="scene" id="sc-…">`（タイトルだけ hidden なし）・部品（#rotate・#toast・#dialog・#bootfail）・起動の見張り・`<!-- @style -->` などの印 |
| src/main.js（63） | はじまり。?scene= ?dev=1 ?seed= #shot= ・隠れたときの止め・場面へ |
| src/core/log.js（22） | エラーの記録（50件）・safe・catchAll |
| src/core/loop.js（43） | ゲームの時間（1/60秒・1回0.1秒まで）・pause・freeze・step |
| src/core/scene.js（44） | 場面：addScene・go（1つずつ）・sinceChange |
| src/core/guard.js（53） | 連打の守り：act（ボタン）・busy（5秒でほどける） |
| src/core/wallet.js（66） | お金：add・spend・grant（ずっと1回だけ・印は消さない）・grantRun（1回の遊びの結果・新しい50こだけ） |
| src/core/save.js（114） | セーブ：load・markDirty・flush・saveNow・saveOpt・resetAll・snap・awayMs |
| src/core/shape.js（38） | セーブの形の道具：int・num・bool・str・list・map・clean・fresh |
| src/core/input.js（103） | 操作：bindInput（tap・stick・swipe）・classify・releaseAll |
| src/core/screen.js（68） | 画面：initScreen・onResize・fitCanvas・reducedMotion・「縦にしてね」の札 |
| src/core/sound.js（171） | 音：initSound・unlock・se・bgm・setMute・setVolume（もどったら鳴らしなおす） |
| src/core/art.js（55） | 絵と音のファイル：img・mediaBuffer・hasMedia（使うときに1枚ずつ） |
| src/core/app.js（64） | アプリのつなぎ：haptic・share・review・score・achieve・openRanking・notify・data-gc |
| src/core/ui.js（42） | toast・ask（確かめの窓）・closeAsk |
| src/core/guide.js（38） | 案内：point・clearGuide（画面をふさがない） |
| src/core/hooks.js（14） | 道具との約束 window.__hina（下） |
| src/core/dev.js（47） | ?dev=1 の道具 |
| src/core/base.css（94） | 見た目の土台（:root の変数・ボタン・部品）。大きさは rem（iPad は html.is-tablet で 19px） |
| src/data/config.js | 設定：id・name・saveVersion・orientation・input・exit・css・start・maxWidth など |
| src/data/save-shape.js | セーブの形（SAVE_SHAPE）と設定の形（OPT_SHAPE） |
| src/data/save-migrate.js | セーブの移しかえ（MIGRATE[n]＝版 n → n+1） |
| src/data/media.js | 絵・音・字の表（A か C・道具・日・プロンプトか出どころ） |
| src/data/sounds.js | コードの音（SFX）と曲（MUSIC） |
| src/data/game.js | 見本の数字と字（ROUND_SEC・ITEMS・ACH・TEXT・CREDITS） |
| src/game/index.js（39） | 見本：setupGame（タイトルとボタン・場面を足す）・shotSave（スクショのセーブ） |
| src/game/play.js（138） | 見本：遊ぶ（玉・タップ・スティック・スワイプ・案内・やめる） |
| src/game/result.js・shop.js・settings.js | 見本：結果（grant）・お店（spend）・設定（音・権利表記・最初から） |
| src/game/game.css | 見本の見た目 |
| tools/build.mjs（197） | ビルド |
| tools/shot.py（132） | スクショと見た目の点検（道具の見本・serve・launch・open_page・page_errors をほかの道具も使う） |
| tools/mash.py | 連打：でたらめにさわる → 動いているか・セーブの数・最初の場面にもどれるか（`python3 tools/mash.py 20`） |
| tools/savecheck.py | セーブ：開きなおし・前の版（tests/fixtures）・こわれたセーブ |
| tools/perf.py | 重さ：場面ごとの起動・fps・長い処理・DOM の数・出口の大きさ |
| tools/new-game.mjs | 新しいゲームの名前の入れかえ |
| tools/release/tag_releases.py | RELEASES.md の版にタグ |
| tests/*.test.mjs | npm test（shape・save・wallet・guard・input・build・78こ）。tests/helpers.mjs はにせの localStorage とボタン |
| tests/fixtures/save-v1.json | 前の版のセーブ（移しかえの確かめ） |
| docs/kobo/ | App Store 用の見本：app.sample.json（【ios】が写す）・gamecenter.sample.json |

## 道具との約束（window.__hina・src/core/hooks.js）
ready・bootMs（起動の時間）・cfg（{ id, saveVersion, start }）・scenes()・scene()・go(名前, params)・freeze(true/false)・step(こま数)・fps()・snap()・saveNow()・saveStatus()・errors()
- 開き方：`index.html?scene=<場面>&seed=7`（セーブを読まない・書かない）→ ready を待つ → freeze(true) → step(n)＝いつも同じ絵
- 切りかえの直後 0.25 秒はボタンを受けない（連打の守り）。道具でボタンを押すときは、ready のあと 0.3 秒待つ

## 場面（見本）
title・play・result（params：got・runId）・shop・settings

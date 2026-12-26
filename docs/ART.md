# 絵・音・字の一覧

- 表は src/data/media.js（名前・ファイル・A か C・道具・作った日・プロンプトか依頼書のパスか出どころ）。ビルドは表にない物を入れない
- 決まりはプロジェクトの資料 claude/game-art-rule.md（A＝AI で作った絵・C＝コード・手描き・CC0 など。B＝Canva のライブラリの素材は入れない）
- ゲームの中の絵は Codex（art-irai）・宣伝の絵は Canva・コードで描ける物はコード。音は CC0・コードの音・koe-irai（Lyria・VOICEVOX・Gemini）
- 絵は WebP（品質78・アルファ60・UI 82）。かけた絵は media/slim.json に記録（2回かけない）。もとの PNG は art-irai の art/ の枝に残す

## いまの物（見本）
- 絵：対戦の画面はコード（C・src/game/play.js の canvas）。キャラの絵は Codex（A・12/25・しょーくん「はんぺんだけ」「これだからよくみてね」）＝ねりもんの はんぺん：タイトル画面 hanpen-title・遊びの札 hanpen-oekaki と hanpen-hockey（media/art/*.webp・依頼書 art-irai requests/kakiate/・元の絵 sources/kakiate/hanpen.png・もとの PNG は codex-irai の枝 art/33）。アプリのアイコン docs/kobo/app-icon.png（1024・Codex・枝 art/43・ゲームには埋めこまない＝【ios】用）。「人が描いた」と書かない
- 幕（セットのはじめの10秒、相手の側をかくす赤い幕）：コード（C・12/24・Claude）。src/game/game.css の `.curtain`＝色のしま模様と金のふちを CSS で描いた物（絵のファイルなし）。しょーくんの注文（12/24「最初の10秒は相手のエリアは赤い劇の垂れ幕みたいなので隠して」）
- ロゴ「ギスるバトル」：コード（C・12/24・Claude）。src/index.html の `<h1 class="logo">` の中の SVG＝線の形を手で作った物（字のファイルなし・AI の絵なし）。「ギス」は赤でぷんぷん（怒りのマークと湯気）・「る」は小さく・「バトル」はななめに黄色の影。しょーくんの注文（12/24「雷のマークはいらん・あとはいい感じ」）。動きは mobile.css（3回ゆれて止まる・動きをへらす設定では止まったまま）。**日本語のほかの言語**は、題の字で作るロゴ（C・game.css の .logo-text・1語目が赤・のこりは紺に黄色の影・src/game/index.js の setLogo）
- 音：効果音はぜんぶコード（C・src/data/sounds.js）。BGM の3曲（title・play・hockey）は C・コードで作った曲・tools/bgm/make_bgm.py・楽器の音 FluidR3_GM〔Frank Wen・MIT〕
- Game Center のバッジ12まい：コード（C・12/26・Claude）。tools/badges.py（Pillow で形を描く・AI なし・字なし）→ docs/kobo/achievements/<id>.png。クリームの地と方眼・かたむいた白い札・紺の線・赤と黄＝ロゴと同じ色。ふちの輪は点の段（10 みどり・25 黄・50 赤・100 紺に黄の点）。しょーくんが実績12こに OK（12/26）
- あそび工房のロゴ（設定のいちばん下）：コード（C・12/26・司令塔）。media/art/asobi-kobo-logo.svg＝asobi-talk の public/img/brand/asobi-kobo-logo-compact.svg の写し（外から読みこまない）。**形・色・たてよこの比を変えない**（決まりは asobi-talk の docs/brand/README.md・連絡板 B8）。字は Zen Maru Gothic（OFL 1.1）を形にしてある＝字のファイルは入っていない
- 字：端末の字（同梱なし）。字を入れるときは OFL などアプリに入れてよい物を media/fonts に置き、CSS で url(media:<名前>)・権利表記に1行

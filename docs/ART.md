# 絵・音・字の一覧

- 表は src/data/media.js（名前・ファイル・A か C・道具・作った日・プロンプトか依頼書のパスか出どころ）。ビルドは表にない物を入れない
- 決まりはプロジェクトの資料 claude/game-art-rule.md（A＝AI で作った絵・C＝コード・手描き・CC0 など。B＝Canva のライブラリの素材は入れない）
- ゲームの中の絵は Codex（art-irai）・宣伝の絵は Canva・コードで描ける物はコード。音は CC0・コードの音・koe-irai（Lyria・VOICEVOX・Gemini）
- 絵は WebP（品質78・アルファ60・UI 82）。かけた絵は media/slim.json に記録（2回かけない）。もとの PNG は art-irai の art/ の枝に残す

## いまの物（見本）
- 絵：ぜんぶコード（C・src/game/play.js の canvas）
- 音：ぜんぶコード（C・src/data/sounds.js）
- 字：端末の字（同梱なし）。字を入れるときは OFL などアプリに入れてよい物を media/fonts に置き、CSS で url(media:<名前>)・権利表記に1行

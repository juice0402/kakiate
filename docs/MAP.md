# 地図（ギスるバトル・もとの名前「かきあて！お絵描きバトル」・記号とリポジトリは kakiate のまま）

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
| src/main.js（63） | はじまり。?scene= ?dev=1 ?seed= #shot=（App Store のスクショ：title・play・result・hockey・wait。play と result は、お題と絵を決め打ち＝flow.js の demo(scene, true) と src/data/shot.js）・隠れたときの止め・場面へ |
| src/core/log.js（22） | エラーの記録（50件）・safe・catchAll |
| src/core/loop.js | 自動更新（ホーム・設定は停止、待合・結果100ms、対戦33ms。描線は指のイベントで即時反映、手動stepは1/60秒）・pause・freeze・step |
| src/core/scene.js（44） | 場面：addScene・go（1つずつ）・sinceChange |
| src/core/guard.js（53） | 連打の守り：act（ボタン）・busy（5秒でほどける） |
| src/core/wallet.js（66） | お金：add・spend・grant（ずっと1回だけ・印は消さない）・grantRun（1回の遊びの結果・新しい50こだけ） |
| src/core/save.js（114） | セーブ：load・markDirty・flush・saveNow・saveOpt・resetAll・snap・awayMs |
| src/core/shape.js（38） | セーブの形の道具：int・num・bool・str・list・map・clean・fresh |
| src/core/input.js（103） | 操作：bindInput（tap・stick・swipe）・classify・releaseAll |
| src/core/screen.js（102） | 画面：initScreen（字を打つ欄〔どの欄でも〕にいる間は、幅が同じなら高さを固定＝document の focusin・focusout で見る。確認は python3 tests/keyboard.py）・onResize・fitCanvas・reducedMotion・「縦にしてね」の札。**キーボードで向きを変えない**（12/27 iPhone のブラウザ：キーボードでページの高さが幅より小さくなり、札が出て打てなかった）＝指でさわる端末は、高さだけが ちぢんでも縦のまま・回すと幅が変わるので そのときに決めなおす。確認は `python3 tests/muki.py`（CI には入っていない） |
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
| src/data/game.js | ゲームの数字（ペンの色 PEN・ひとり練習 SOLO・幕 STAGE・答えの札 FUDA・利用規約とプライバシーポリシーの住所と版 LEGAL） |
| src/data/shot.js | App Store のスクショ用の決め打ち（お題のならび・自分の紙に出す絵） |
| src/data/net.js | 通信の数字と版（NET.ver・サーバーの場所・絵を送る間） |
| src/data/words.js | お題の表（12/24 に 60 → 938・**12/27 に 938 → 3,002**＝段1 1,183・段2 1,098・段3 721。足した分は いちばん下の3つのかたまり。「ばいおりん」は入れない＝テストと確かめの道具が「表にない言葉」として使う）：かたまり BLOCKS［段, id のならび］→ WORDS（通信では番号）・WORD_LV（番号 → 段。1＝見てすぐ描ける 362・2＝動き・しごと・場所・行事 351・3＝気持ちや概念 225）と、ひとり練習の見本の絵 SAMPLES。**足すときは いちばん下に新しいかたまり**（とちゅうに入れない）→ lang/ja-words.js に名前 → NET.ver を上げる |
| src/data/lang/ja.js・index.js | 言葉の表（日本語がもと）と、言語のならび LANGS（9つ：ja・en・de・fr・es・pt-BR・ko・zh-Hans・zh-Hant） |
| src/data/lang/pack.js | **お題の表を小さく持つ**（12/27・お題 3,002こ で index.html が 2,422KB になった → 1,890KB）：日本語のほかの言語は、WORDS の順にならべた1本の字（<言語>-words.js の `<ID>_RAW`＝1行に「名前\|別の言い方\|…」・id は書かない）で持ち、withWords が words・alt を はじめて使うときに作る（使わない言語は作らない）。日本語（ja-words.js）は手で直す元なので、今までどおり id つき |
| src/data/lang/<言語>.js・<言語>-words.js | **自動で作るファイル・手で直さない**（元は i18n/<言語>.json と i18n/<言語>-words.json・`node tools/lang.mjs`）。読むのは i18n/ のほう |
| i18n/ | 言葉の表の元（日本語のほか）と、翻訳の係に見せる日本語の写し ja.json・ja-words.json。お題の値は「名前 \| 別の言い方 \| …」 |
| tools/lang.mjs | 言葉の表の道具：作りなおす・`--check`（npm test の前に）・`--report`（足りない字・{0} の数・同じ答えのお題・打てない字）・`--take <フォルダ>`（翻訳の係の <言語>.json を取りこむ） |
| src/data/lang/ja-words.js | お題の名前 JA_WORDS（画面に出る・正解）と別の言い方 JA_ALT（これも正解）。かなで書く・同じ音を2つのお題に書かない（npm test が止める）。確かめの道具が「表にない言葉」に使う字（ばいおりん・ひみつのことば・ぽぽちのえ）は足さない |
| src/rules/match.js（約215） | **対戦のきまり**（通信も保存もしない）：RULE（数字。roundLv＝セットごとのお題の段［1,1,2,2,3］・2人は同じ段）・MATCH_V（試合の形の版）・newMatch(rand, used)・dealWords（お題をくばる：段ごとに2つずつ・M.used＝この部屋で出たお題は出しきるまで出さない。「もう一度」と遊びの切りかえ〔server の R.used〕でも持ちこす・ホッケーではくばらない）・startRound・finishRound（作品）・advance（次へ）・here（いるよ）・button（ローカル操作）・reveal（答え合わせ）・tick（切断・ヒントの段）・draw（絵）・finalArt・answer（字で答える）・vote（星・点は変わらない）・again・forfeit・view。サーバーとひとり練習が同じ物を使う |
| src/rules/art-sync.js | **絵の差分の送り**（12/24 #17）：applyArt（keep＝前と同じ線の数・add＝足す線・tail＝さいごの線にのびた座標）・artSender（端末の送り手：送った絵と版 rev をおぼえて、変わった分だけ送る・retry でまるごと送りなおす・final は結果の版と手元が同じなら fin を省く） |
| src/rules/answer.js | **字の答えの判定（言語ごと・12/25）**：readAnswer(字, 言語)＝日本語は かな・韓国語はハングル・中国語は漢字・ほかはラテン文字（小文字・アクセントの印をとる・頭の冠詞をとる）。その言語の字でなければ null。answerKey（日本語は音の形 soundKey）・isHit（当たりか。同じ言葉のお題が2つあってもよい・複数形の s とドイツ語の ae はゆるく・中国語は簡体と繁体のどちらでも）・wordOf・answerText・hintOf・cleanLang。席の言語は hello の lang（server の seat.lang）→ match.js の answer と view に渡す |
| src/rules/hockey.js | **お絵描きホッケーのきまり**（12/24 #19・GPT）：ICE（数字）・newIce・simulateIce（8ms きざみ・サーバーと両端末が同じ計算。長さは len＝＋・×・Math.sqrt だけ。Math.hypot は使わない＝ブラウザごとに さいごの1けたが ちがう）・scoreIce（得点はサーバーだけが決める）・iceLine（線の形の確かめ）・placeIce（線を置く・0.3秒あける） |
| src/rules/code.js | 招待コード（5字・makeCode・cleanCode・validCode） |
| src/game/index.js | ホーム（部屋をつくる・参加・練習・遊び方）と setupGame（場面を足す）・shotSave |
| src/game/flow.js | 試合の流れ：game（届いた物を1か所に）・startSolo・hostRoom・enterRoom・leaveGame・send〜・場面の切りかえ（route）・demo（?scene= の絵）・debugState・cancelEnter（ホームからの入り方〔つくる・参加〕は1つだけ。練習・設定・別の参加で、前の頼みをやめる＝おそい返事で場面が飛ばない）・席の合鍵は形を確かめる（こわれていたら作りなおす） |
| src/game/solo.js | ひとり練習（きまりをこの端末で動かす・相手は見本の絵） |
| src/game/link.js | 部屋とのつなぎ（WebSocket・つなぎ直し・apiBase・createRoom）・whyDown（つながらなかったわけ：入口 /v1/health が答えれば errBusy＝部屋が止まっている・答えなければ errNet＝電波）・入るときは部屋の知らせ（room）が10秒来なければあきらめる |
| src/game/pad.js | 描く所（makePad：指の追従・通信量の保護。消しゴムの線は描いた量に数えない）と、絵を描く showArt・fitBox・onLetGo（隠れた・ほかへ行った・向きが変わったら指をはなす。ホッケーも使う） |
| src/game/hockey.js | お絵描きホッケーの場面（自分はいつも下・指をはなした線だけ送る・パックは端末で動かす・ゴールに着いたら goal で時計の確かめをたのむ） |
| src/game/play.js | 対戦の場面（上＝相手の絵と答えの欄・下＝自分の絵・約2秒ごとの送り）。答えは、返事が来るまで（長くても ANS_WAIT 2.6秒）次を送らない。返事（○✕）は送った順に札へむすびつける（s.q）。入力中も mobile.css で両方の紙をそのまま表示。キーボードは下の紙に重なる。`?kb=280` でキーボードのふり |。**横にひろい画面（幅900px より広く・横長＝iPad の横）では、相手の絵と自分の紙を左右にならべる**（mobile.css のさいご・答えの欄は絵の上＝キーボードにかくれない）。**幕**：セットのはじめの10秒（data/game.js の STAGE.curtainMs・見た目だけ）は相手の側を赤い幕でかくし、答えの欄も使えない（入り直しで絵がもう届いていたら出さない）。**まちがえた答えは ならべない**（音・絵の上のひとこと・欄のひとゆれだけ＝高さが変わらない。相手のまちがいは、自分の紙の札で見せる。**自分の紙の下の行は 12/27 になくした**（しょーくん「相手の答えは消そう、その分レイアウトを広々と」）＝つなぎ直し・相手が切れた・答え合わせの待ち・絵の上限の知らせは、相手の絵の上の行（data-status）に出す）。**変換のとちゅうで「答える」（clearBox）**：ふつうの端末＝欄から出て入りなおす／**iPhone・iPad のブラウザ（two()）＝2段**：「答える」に指がふれたとき（touchstart）に欄から出る → 端末が変換を終わらせる → はなしたとき（click）に同じ欄へ入りなおす（iPad はキーボードが一瞬ちらつく）／**App Store のアプリの中（APP_PLATFORM）＝もう1つの答えの欄へ移る（swapBox）**。わけ＝12/27 しょーくんの iPhone と iPad mini（iOS 18.7 の Safari）で やり方を8つ ためした：変換のとちゅうに ほかの欄へ移す形は Safari では どれも キーボードが出たまま字が届かない（アプリの中の iPad では動く＝12/26 TestFlight）・空にするだけは 候補の行が残る・2段は iPhone でも iPad でも打てた。確かめ `python3 tests/renzoku.py`（アプリの中のふり ?apple=1・ブラウザのふり ?apple=2・ふつう）。**iPhone のアプリは実機で だれも見ていない。iPhone・iPad のキーボードまわりは、作業場のふりでは分からない＝やり方を切りかえられる ためし用のページで しょーくんの実機の結果を見てから入れる**
| src/game/kb.js | **キーボードの間の画面**（12/25 しょーくん「キーボードによっては画面がずれる・ブラウザは完全固定できないかな」）：ブラウザまかせの画面送りをやめる。lift(場面, 欄の行, 見える高さ, ブラウザが送った量)＝欄の下のふちがキーボードの 8px 上に出る いちばん小さい量だけ場面を上げ（かくれないときは 0）、ブラウザが送った分（visualViewport.offsetTop）は もどす／drop／pinField（ホームの招待コードの欄）／calm（紙とリンクで iOS のルーペを出さない＝touchstart を止める。pointer はそのまま届く）。対戦の場面は play.js の kbShow から。ページの頭に interactive-widget は書かない（WebKit が知らない字として注意を出し、自動の点検が落ちる。Chrome はもとから ページの大きさを変えない）。確かめは `python3 tests/keyboard.py`（見える高さと offsetTop のふり。本物のキーボードは実機で）。**続けて答える（12/26 しょーくん・iPad mini「キーボードを出したまま連投すると字が入らない」）**：変換のとちゅうで「答える」を押したときの play.js の clearBox。iPhone・iPad（APPLE）は、**答えの欄を2つ持って入れかえる**（index.html の data-ans と data-ans-twin・play.js の swapBox＝もう1つの欄へ移って、そちらを使いつづける。見えている欄はいつも1つで、data-ans がついているほう＝ui.ans。入力欄から次の入力欄へ進むのと同じ動きなので、キーボードは出たまま・変換は端末が終わらせる）。だめだった形（画面収録 2本）＝同じ欄から出て入りなおす／見えない欄へ移ってすぐもどる（#39：字がどこにも入らない）・欄を空にするだけ（#32：キーボードに変換のとちゅうの字が残り、次の字が欄に出ない）。ほかの端末は今までどおり出て入りなおす。本物の iPad のキーボードは作業場では出せない＝実機で見る。確かめ `python3 tests/renzoku.py`（?apple=1 でふり・CI には入っていない・本物の iPad のキーボードは作業場でためせない） |
| src/game/fuda.js | **答えの札**（12/25・見た目だけ）：makeFuda → slam（打った答えを相手の絵にたたきつける・場所は左上か右上・かたむきも毎回ちがう・絵の大きさに合わせる）→ judge（返事が来たら、札が着いてから ○〔赤〕か ✕〔青〕をかぶせる。音とひとことはその瞬間）。まちがいの札は少しして落ちる・正解の札はセットの終わりまで・返事が来なければ印なしで落ちる。**相手の答えの札**も同じ部品で自分の紙に出る（play.js の fudaMine・conf＝FUDA_MINE：四すみのどこか・小さめ・紙はゆらさない。字は お題の表にある言葉だけ・ほかは「？？？」＝打った字そのものは届かない。きっかけは view の peerMiss と solved）。○ は札をぐるっと囲む形。数字は data/game.js の FUDA・見た目は game.css の .fuda・音は sounds.js の slam。札を見せている間は flow.js の holdScene で結果へ進むのを待つ（長くても1.6秒。さいごの絵は待たずに送る＝play.js の finish） |
| src/game/fit.js | **字を箱に合わせる**（12/25・言葉の長い言語用）：fitText(el, min)＝箱（幅か高さが決まっている）からはみ出す間、字を小さく／fitPh(input, rem, 太さ)＝入力例（placeholder）だけ小さく（CSS の --ph）。**字が変わったとき・画面の大きさが変わったときだけ呼ぶ**（毎こま呼ばない）。使っている所：ホームのロゴ・下の2つのボタン・招待コードの欄（index.js の fitTitle）／待合のひとこと・2人の札・準備のボタン（wait.js）／対戦のヒントの行・相手の答えの行・答えの欄（play.js）／結果の題・見出し・絵の中の名前・ひとこと・2人の札・ボタン（result.js） |
| src/game/result.js | 結果の場面（途中結果・最終審査・終わり・作品のならび）。12/25 の形：上の帯（左「ホーム」・題と進みぐあいの点・右「通報」）→ まん中に作品 → 下の箱（ひとこと1行・2人の札・ボタン1段＝**どの場面でも同じ高さ**。左が大きいボタン・右に小さいボタン〔見送る／ホッケー〕。えらんだあともボタンは同じ場所に残す）。「ホーム」はいつも左上（途中は data-exit＝確かめてから・終わりは data-home）。途中結果は見出しにお題（自分「○○」・相手「○○」） |
| src/game/wait.js・settings.js | 待合・設定。待合は12/25 の形：上の帯（左「部屋を出る」・相手が来たら右に小さい部屋のコード）→ 相手が来る前は招待（大きいコード・QR・送る）が主役／来たら遊びの札（絵・名前・ひとこと・えらんだ札にチェック）→ 2人の準備の札 →「準備OK」。相手が遊びを変えたら toast |
| src/game/agree.js | **同意の窓**（12/26・#agree）：はじめてオンライン（つくる・参加・もどる・招待）を使う前に1回。needAgree＝「同意して始める」を押すまで何も送らない（index.js の online）・同意は設定の agree（LEGAL.ver・「最初から」でも残る）・showLegal＝設定の「利用規約・プライバシー」（読むだけ）。自動で動かすブラウザは同意ずみとして進む（窓を見るときは `?agree=ask`） |
| src/game/index.js の storeChip | **アプリ版のお知らせ**（12/26・ホームの右上の小さい札「アプリ版もあるよ ›」＝`<a data-store>`）：ウェブ版を iPhone・iPad で開いた人にだけ・アプリの中（APP_PLATFORM）では出さない・**data/game.js の STORE.open が true になるまで出さない**（いまは false＝お店のページが開けるのはリリースのあと。true にするときは RELEASES.md に版）。住所は STORE.url（Apple ID 6852297286）。重ねて置く＝ほかの物の場所は動かさない・ホームだけ（部屋に入るとちゅうでは出さない＝待っている相手を置いていかない）。見た目の確かめは `?store=ask`（どの端末でも出る） |
| src/game/gc.js | **Game Center の実績**（12/26・実績だけ12こ・ランキングなし・しょーくん OK）：gcTrack(kind, 前の知らせ, いまの知らせ)＝flow.js の view から呼ぶ。「変わったしゅんかん」だけ数える（入り直したあとの最初の知らせ・試合の番号 g がちがう・見本 demo は数えない）。**数えるのは ともだちとの対戦（部屋）だけ**・ひとり練習は「さいごまで」の1つ。id＝`kakiate_`＋solo_first・pair_first（5セットをさいごまで＝judge になった）・hit_first・got_first・hit_clean（まちがい0で当てた）・all_both（5セットとも2人が当てた。数えるのはメモリの中＝とちゅうで読みこみ直した試合では取れない）・hit_100・got_50・pair_30（お絵描きとホッケーの合計）・hockey_first・hockey_win・hockey_shutout（点で決まった試合だけ）。数はセーブの gcHit・gcGot・gcPair（足しただけ・saveVersion はそのまま）。送るのは core/app.js の achieve（アプリの中だけ動く・開いたときと 'app-gamecenter' で送りなおす）。**id は一度 App Store に出したら変えない・使い回さない**。足すときは gc.js・docs/kobo/gamecenter.json・tools/badges.py・tests/gc.test.mjs をそろえて、しょーくんに表で OK をもらう |
| docs/kobo/gamecenter.json・achievements/ | アプリ側（ios-kobo の scripts/gamecenter.py）が読む実績の表（ja・en-US）とバッジの絵（1024・RGB・字なし）。絵は `python3 tools/badges.py`（コードの絵・`--sheet <出力.png>` で丸く切りぬいた12まいを1枚に） |
| src/game/room.css | 待合とリザルトの見た目（12/25・mobile.css のあとに読む＝config.js の css の順）。遊びの札 .modecard・2人の札 .lobby-pair（.mini はリザルト用）・上の帯 .roombar・下の箱 .res-foot |
| src/game/qr.js | QR コードを作る（計算だけ・qrSvg）。world-reroll の game/qr.js と同じ物 |
| src/game/i18n.js | 言葉：t・wordName・applyText（data-t）・?lang= |
| src/game/game.css | 見た目（スケッチブックと文具・色は :root の変数） |
| server/src/index.js | サーバーの入口（/v1/health・POST /v1/rooms・/v1/rooms/<コード>/ws・/v1/admin/〜＝管理・ほかはゲームのページと管理ページ /admin/） |
| server/src/room.js | 部屋（Durable Object）：通信と保存だけ。便りの前にかならず時計を進める・目ざまし（alarm・arm）・保存（save・saveArt＝変わった行だけ） |
| server/src/logic.js | 部屋のきまり（席・入る・切れる・出る・通報・片づけ）・evidence（通報の証拠の絵：同じ絵を2回入れない・大きすぎたら古いセットから外して見張り番の上限に入れる） |
| server/src/guard.js | 見張り番（Durable Object・全体で1つ・SQLite）：通報の記録・ブロック・部屋を作る回数の上限。片づけの目ざまし（1時間ごと）は、期限のある記録が残っている間だけ |
| server/admin/index.html | **管理ページ**（/admin/・合言葉 ADMIN_KEY を入れるまで何も見えない）：通報の一覧 → 絵を見る → この端末を出入り止め・とく・記録を消す。お題の名前とペンの色は data.json（server/tools/public.mjs が作る） |
| .github/workflows/mihari.yml | **通報の見張り**（3時間ごと）：新しい通報があれば、数だけを issue「【通報】…（#番号 まで）」で知らせる。中身は公開の issue に書かない。秘密 ADMIN_KEY がなければお休み |
| server/src/hash.js | 合鍵や IP を、もとにもどせない短い字にする |
| server/tools/public.mjs・wrangler.toml | ゲームの index.html を server/public に写す・サーバーの設定（kakiate-api） |
| tools/build.mjs（197） | ビルド |
| tools/shot.py（132） | スクショと見た目の点検（道具の見本・serve・launch・open_page・page_errors をほかの道具も使う） |
| tools/langlook.py | **言語ごとの見た目の点検**（12/25・codex-irai #44 の 14こを数字で見る形にした物）：9つの言語 × 大きさで、いちばん長いお題を入れた ホーム・2人の待合（準備の組み合わせ5つ）・対戦（長いお題・長いヒント・相手の答え3つ）・結果（12の場面）・設定 を作り、はみ出し・字の切れ・場面ごとの高さやボタンの場所のずれを数える。ラテン文字の言語は、答えの判定（長い字の末尾が落ちない）も。`python3 tools/langlook.py`（360x640・390x844・約2分）／`--sizes`・`--lang`・`--scene`・`--shots <フォルダ>`。ページの中で src/ の場面をもう1つ作って状態を入れかえる（2人の場面は ふつうの見本では出ないため） |
| tools/mash.py | 連打：でたらめにさわる → 動いているか・セーブの数・最初の場面にもどれるか（`python3 tools/mash.py 20`） |
| tools/savecheck.py | セーブ：開きなおし・前の版（tests/fixtures）・こわれたセーブ |
| tools/perf.py | 重さ：場面ごとの起動・fps・長い処理・DOM の数・出口の大きさ |
| tools/loadcheck.py | 対戦の画面の重さ：ひとり練習で「何もしない間」と「描きつづける間」の、毎こまの書きこみ・スタイル計算・CPU（`--strict`＝何もしない間に毎秒5回より多く書きかえていたら NG・`--tablet`）。12/24 の数：何もしない間の書きこみ 毎秒 32 → 1・CPU スマホ 13% → 3%・iPad 34% → 4% |
| tools/hockeycheck.py | お絵描きホッケーの2つの画面の確かめ（手元のサーバーがいる：`python3 tools/hockeycheck.py http://127.0.0.1:8799`・`--webkit`）。自動の点検（CI）には まだ入っていない |
| tools/servercost.mjs | サーバーの使用を数える：1試合・放置・電波が切れたふり・眠ったあとの入り直し（リクエストと書きこみ） |
| tools/bgm/ | BGM の3曲を作る道具（songs.py＝楽譜・make_bgm.py＝鳴らして media/bgm/ の mp3 に）。準備と曲の表は README.md |
| tools/new-game.mjs | 新しいゲームの名前の入れかえ |
| tools/release/tag_releases.py | RELEASES.md の版にタグ |
| tests/*.test.mjs | npm test（shape・save・wallet・guard・input・build・78こ）。tests/helpers.mjs はにせの localStorage とボタン |
| tests/fixtures/save-v1.json | 前の版のセーブ（移しかえの確かめ） |
| docs/kobo/ | App Store 用：**IOS.md**（【ios】に渡す材料＝スクショの場面・お店の文の下書き・審査のメモの材料）・**online.json**（利用規約とプライバシーポリシーの文 ja・en＝ios-kobo の pages.py が読む。変えたら date を直し、大きく変えたら LEGAL.ver を上げる）・app.sample.json・pages.sample.json（【ios】が写す）・gamecenter.sample.json（ひな形のまま・使っていない） |
| docs/kobo/*.png・tools/kobo.py | 工房（あそびトーク）に出す絵：cover.png（表紙 800x1200＝はんぺんとロゴ）・shot1〜3.png（480x720＝練習の対戦・結果・ホッケー）・icon.png（app-icon.png の写し）。作り方 `python3 tools/kobo.py`。工房の記号は gisuru-battle。「ゲーム工房にもどる」は設定のいちばん下（settings.js：index.html に `window.KOBO_HOME='/kobo/gisuru-battle'` があるときだけ出る・アプリでは出ない。確かめ `python3 tools/kobo.py --back`） |

## 道具との約束（window.__hina・src/core/hooks.js）
ready・bootMs（起動の時間）・kaki()（試合のようす）・cfg（{ id, saveVersion, start }）・scenes()・scene()・go(名前, params)・freeze(true/false)・step(こま数)・fps()・snap()・saveNow()・saveStatus()・errors()
- 開き方：`index.html?scene=<場面>&seed=7`（セーブを読まない・書かない）→ ready を待つ → freeze(true) → step(n)＝いつも同じ絵
- 切りかえの直後 0.25 秒はボタンを受けない（連打の守り）。道具でボタンを押すときは、ready のあと 0.3 秒待つ

## 場面
title（ホーム）・wait（待合・遊びをえらぶ）・play（お絵描きバトル）・hockey（お絵描きホッケー）・result（途中結果・最終審査・終わり）・settings
- 試合のようすは flow.js の game に入り、場面は毎こま game.rev を見て描きなおす。場面の切りかえは flow.js の route（届いた phase で決まる）
- `?scene=play` などで開くと、通信なしの見本の試合（flow.js の demo）を見せる。`?scene=hockey` は、サーブの前の止まった盤面（時計は進めない）
- **試合の番号 g（k13〜）**：部屋の中で何回目の試合か（match.js の newMatch・「もう一度」でふえる・view に入る）。端末は試合の便り（draw・fin・ans・reveal・next・vote）に g をつけ、サーバーは g がちがう便りを受けとらない（前の試合の線が、次の試合の1セット目に入らない）
- **見張り番が答えないとき**：room.js の ask が1回だけ聞きなおす。入るときにブロックを確かめられなければ 2人を合わせない（err busy →「いまは対戦の部屋が使えないみたい」）
- 道具との約束に足した物：`__hina.kaki()`（試合のようす。ひとり練習のときだけ answer＝見本のお題の字。myText＝自分のお題の字）

## 通信（WORLD REROLL と同じ形：Cloudflare Workers＋Durable Objects）
- サーバーは server/（Worker「kakiate-api」）。main に入ると .github/workflows/server.yml が出す（秘密 CLOUDFLARE_API_TOKEN・CLOUDFLARE_ACCOUNT_ID）。2台でためすページ＝ https://kakiate-api.juice-juice-0402.workers.dev
- 進行はサーバー。ゲームは「見せる形」（match.js の view）を受けて描くだけ。プレイ時間とインク残量は制限しない。途中結果からは双方の了解で進む
- 便り（JSON）：受ける room・s・art（相手の絵：足した線だけ keep・add・tail／入り直しは full と mine と rev）・artRetry（版ずれ・間隔不足で受けとらなかった＝次はまるごと送りなおす）・gal（作品）・err／送る hello（合鍵と版）・ping・draw（前から変わった分だけ＝base〔版〕・keep・add・tail・約2秒ごと。サーバーは base が自分の版と同じときだけ受けとる）・fin（セットの終わりの絵）・ans（x＝打った字。かなにそろえて送る）・here（いるよ）・button（ローカル操作）・reveal（答えを見る）・next（次へ）・vote・again・leave
- **人の字を届けない（12/26・k15・しょーくん「そこはバージョン1に戻そう！」）**：利用者が自由に打った字・声・文を、ほかの利用者にそのまま届けるしくみは入れない（オンラインゲームの利用者間のチャットは、電気通信事業の届出が要る物）。相手のまちがいは、お題の表にある言葉の番号だけ（match.js の tries → view の peerTries・表にない言葉は -1＝「？？？」）。打った字はサーバーが当たりを見るのに使い、打った本人にだけ返す（said）。通報の証拠にも字は入れない（絵だけ）。えらぶだけの定型文・スタンプも、作る前に司令塔へ（claude/games-board.md の B7）。v1.1（k14）は字のまま届けていた → v1.2 でやめた
- 招待：待合に QR（中身は link.js の inviteUrl＝`<遊ぶページ>?room=<コード>`）。その住所で開くと、1回だけそのまま部屋に入り、住所から ?room= を外す（index.js）
- **通報とブロック**：対戦の画面の旗と、結果の「この相手を通報」→ 確かめの窓 → report の便り。サーバーは通報された人の絵だけを見張り番に残し、2人の合鍵のハッシュの組をブロックにして、試合を終える（match.js の walkout＝勝ち負けなし）。通報した人はホームへ・された人には「相手は部屋を出たよ」だけ。ブロックの2人は、どちらの部屋でもいっしょにならない（入ろうとすると「いっぱい」）。通報は90日で消す
- **部屋が止まっているとき（12/25・連絡板 B5＝Cloudflare の使用料の上限など）**：サーバーの入口は、部屋（Durable Objects）が答えないとき 落ちずに 503。ゲームは「いまは対戦の部屋が使えないみたい。ひとりで練習はできるよ」（errBusy）と出してホームにいる（電波がないときは errNet）。通報の返事 reported は ok（ブロックできたか）と saved（通報の記録が残ったか）つき：ok でなければ reportWeak（「もう同じ部屋にならない」と約束しない）・saved でなければ reportBlock（「通報したよ」と言わない）。入るときのブロックの照会は、見張り番が答えなければ通す（止めると、見張り番の不調でだれも入れなくなるため）
- **部屋を作る回数**：1つの IP から1分に30・1日に300まで（こえると 429 →「部屋をつくりすぎたみたい」）。wrangler.toml の vars ROOMS_PER_MIN・ROOMS_PER_DAY で変えられる
- 管理の入口（ヘッダー Authorization: Bearer <Worker の秘密 ADMIN_KEY>・秘密を入れるまで閉じている＝404）：GET /v1/admin/reports（一覧と出入り止めのならび・?id= で1件と絵・?count=1 で数だけ）・POST /v1/admin/ban（{h, on}＝端末を出入り止め・とく）・POST /v1/admin/forget（{id}＝記録を消す）。管理ページは /admin/。**合言葉は GitHub の秘密 ADMIN_KEY に入れる**（server.yml が出すときに Worker の秘密にも入れる・mihari.yml も同じ物を使う）
- **出入り止め**（見張り番の bans）：運営が止めた端末は、だれとも同じ部屋にならない（ブロックの照会 /blocked でいっしょに見る＝リクエストはふえない。入ろうとした人には「いっぱい」）
- 席の合鍵は設定（opt.seat。「最初から」でも変わらない）。部屋のコードもセーブ（room・15分）→ リロードしても「対戦にもどる」
- 保存は4つ（room・art0・art1・gal）に分ける。変わった行だけ書く：絵のたびに書くのは その席の art の行だけ（絵・版 rev・次に受けとる時刻・さいごの動きの時刻・セット番号と開始時刻）・gal はセットの終わりと fin だけ。読むときは、セット番号と開始時刻がいまとちがう絵は使わない（前のセットの絵が出てこない）。絵は届くたびに書く（まとめない＝眠っても通報の証拠の絵が欠けない）
- **サーバーの使用（12/24・しょーくん「できるだけ、サーバーの使用を最小に」）**：数えるのは `node tools/servercost.mjs`（にせの時計で部屋をそのまま動かす・眠ったあとの入り直しも見る）。直したら前とあとをくらべる。Cloudflare の数え方＝リクエスト（つなぐ＋便り÷20＋目ざまし1回ごと・月100万まで込み）と書きこみ（保存の行＋目ざましをかける1回ごと・月5,000万行まで込み）。足りなくなるのはリクエストが先
  - 目ざまし（room.js の arm）：試合の区切り（ヒント・切れた席の20秒）・部屋の期限・**試合中だけ30秒ごとの見回り**（LIMIT.pollMs）。待合と終わったあとは見回らない（便りが来たついでに silent を見る）。かかっている目ざましが同じか60秒までの早さなら、かけなおさない（this.alarmAt はメモリ・消したら wipe で忘れる）
  - ボタンの「動いている」の知らせ（button）は、端末が30秒に1回だけ送る（NET.actMs）。サーバーも、時刻だけならすぐには書かない
  - 絵の保存をまとめる（10秒に1回など）のは**しない**：部屋が眠ると さいごの数秒の絵がサーバーから消えて、通報の証拠の絵が欠ける。やるなら、端末が描きおわりを知らせる便りを足してから
  - 数（12/24・ふつうの1試合 約7分）：リクエスト 48 → 37 → 36・書きこみ 864行 → 414行 → 385行・絵の上り 473KB → 42KB（#17 の差分の送り）。待合に1人で放置（閉じるまで）：リクエスト 21 → 2。対戦中に2人とも放置：22 → 8
- つながっているかは ping（5秒ごと・サーバーは部屋を起こさずに自動で返事）。12秒来ていない席は「切れた」にしてつなぎを閉じる（4008・生きていればつなぎ直してくる）。電波が切れても閉じる知らせは来ないことがあるため（room.js の silent）。見るのは、便りが来たときと、試合中の30秒ごとの見回り＝電波がぷつっと切れたときは「切れた」まで12〜42秒（さいごの便りから20秒をこえていたら、その場で終了）。アプリやタブを閉じたときは、閉じる知らせですぐ
- 同じ席にほかの画面が入ると、古いつなぎは 4009 で切られ、古い画面はつなぎ直さずにホームへ（席の取り合いをしない・部屋のコードは消さない）
- 点検の道具のページ（localhost＋webdriver）はサーバーにつなぎに行かない。手元でためすときは `?api=http://127.0.0.1:8799`。同じブラウザの2つのタブでためすときは `?p=2`

## 遊び（モード）：部屋は共通・遊びは足していく（12/24 しょーくん「合流後にお絵描きバトルかお絵描きホッケーを選べる感じ」「アプデ重ねまくって」）
- 共通の物（どの遊びでも同じ）：部屋・コードと QR・席と入り直し・準備OK・放置の守り（3分＋30秒）・1試合60分・通報とブロック・もう一度
- 遊びは room.mode（'draw'＝お絵描きバトル・'hockey'）。待合でどちらの人も変えられる（mode の便り・logic.js の chooseMode・変えるたびに準備OK はリセット）。2人の準備OK で match.js の beginGame(M, t, rand, mode) が その遊びを始める。終わったあと、2人とも「べつの遊び」をえらぶと同じ部屋の待合にもどる（swap の便り・logic.js の swapGame）
- **遊びを足すとき**：きまりは src/rules/<遊び>.js（通信も保存もしない・サーバーと端末が同じ物を使う）・画面は src/game/<遊び>.js と場面・match.js の beginGame・tick・view に その遊びの枝・room.js に便りの枝・chooseMode の表に名前・ja.js に字・servercost.mjs に その遊びの数え方。ほかの遊びのファイルは さわらない形に
- **ホッケーの通信**（サーバーを使わない作り）：送る stroke（指をはなした線の4つの数・id と turn つき）・goal（時計を進めて、の合図だけ。どちらが点を取ったかは送らない）／受ける bar（採用された線と採用の時刻。2人に同じ物）・s（得点やつなぎの変化のとき、盤面まるごと）。パックの位置は送らない。線のたびに保存しない：いちばん新しい盤面は、送った人のつなぎの付けたし（serializeAttachment）に持ち、部屋が眠ったら そこから読む（seq が大きいほう）
- ホッケーの数（servercost・5点ぶん・線25本）：リクエスト 5・書きこみ 14行（お絵描きバトルは 36・385行）

## 試作（GPT の public/game.js）から変えた所
- 1秒ごとの問い合わせ → つなぎっぱなしの部屋（サーバーから知らせる）・コード6字 → 5字
- お題は番号で送る（言語がちがう2人でも遊べる）・絵はサーバーが「足した線だけ」を相手へ
- 1セット目だけ始まる前に「よーい」3秒（RULE.leadMs）
- はじめの絵は、描きはじめて1秒＋描線量55から（NET.firstMs）。そのあと約2秒ごと（NET.sendMs。はじめは5秒・12/24 しょーくんが2秒に。サーバーは1.8秒あけて受けとる）
- セットが終わった直後の2秒、さいごの絵を1回受けとる（作品のならび用・点は変わらない＝RULE.finMs）
- 入室だけでは始まらない。両者が待合で準備OKを押すと第1セットのよーいが始まる。開始前は取り消し可。切断や入り直しで双方の準備を解除し、古い待合の通知を無視する。ホストが待合で「やめる」と部屋は閉じる
- 試合中に自分で出ると、20秒待たずに終了。途中結果で、そのセットの2人の絵を見せる
- 切れても同じ席にもどれる（まちがい・絵ももどる）
- 通信k8（試合の形の版 4）。全5セット。得点・勝敗・時間切れ・未描画の失格・インク消費上限は廃止。描画データは通信保護のため360本・8000数値以内。かな入力、誤答3回目以降の2秒待ち、45秒・60秒のヒントは継続。
- 1試合は始まってから60分まで（LIMIT.lifetimeMs・room.from。待合は部屋を作ってから）。「もう一度」で数えなおす（友だちと何試合も遊ぶのは止めない）・再接続や直前の操作では延びない。最後の操作から3分（RULE.idleAskMs）で「まだいる？」、さらに30秒（RULE.idleGraceMs）で閉鎖。どちらかの有効操作で無操作の時計だけをリセット。自動ヒント・接続確認は対象外。練習には適用しない。
- 双方が正解するか、双方が「答えを見る」に同意すると作品を表示。次セットは双方のOKを待つ。両操作は成立前に取り消せる。切断で同意を解除。20秒の切断や退出で終了。練習は自分だけで進める。最後に星を贈るか見送り、双方の再戦希望で新しい試合。

## 言葉（9つの言語・12/25〜・claude/code-rules.md の G）
- 言語は `?lang=<言語>` → 設定の「ことば」（opt.lang・変えると読みこみ直す）→ 端末の言語 → 日本語 の順（src/game/i18n.js。中国語は 台湾・香港・マカオと Hant が繁体）
- お題は番号で送るので、言語がちがう2人でも遊べる。答えは自分の言語で打つ（席の言語は hello の lang・通信 k11）。打った字は、そのまま相手へは行かない（前と同じ）
- 日本語に字を足したら：ja.js（お題は words.js と ja-words.js）→ `node tools/lang.mjs`（写し i18n/ja*.json）→ 枝を push → codex-irai に【翻訳】（画面の字は「元 i18n/ja.json・先 i18n/{lang}.json」で8言語まとめて／お題は「元 i18n/ja-words.json・先 i18n/{lang}-words.json」で**言語ごとに1本**・本文に「- 枝：<枝>」。ねらいの文は codex-irai の #34・#35 が見本）→ 枝 honyaku/<番号> の <言語>.json を `node tools/lang.mjs --take <フォルダ>` → `--report` を見て直す → `node tools/lang.mjs` → ビルド
- 題（言語ごと）は i18n/<言語>.json の title と shareText（しょーくんと決める）。日本語のほかは字のロゴ（1語目が赤）
- 見た目：長いお題は お題の行を1行に入るまで小さく（play.js の fitTopic・それでも入らなければ「お題：」をやめて名前だけ・幅が変わったら はかりなおす）・長い答えの札は字を小さく ○ を横にのばす（fuda.js の long）。`python3 tools/shot.py --lang de --sizes all` で はみ出しを見る
- **言葉の長い言語の決まり（12/25・codex-irai #44）**：箱の高さとボタンの場所は言語でも場面でも変えない → 字のほうを箱に合わせる（src/game/fit.js）。1行の所（ヒントの行・相手の答えの行・2人の札・結果の題と見出し）は nowrap＋fitText／ボタンは高さを決め打ち（room.css）にして、入らない字だけ小さく／結果のひとことは、英・独・仏・西・葡だけ いつも2行ぶん（room.css の `html:not(:lang(ja)):not(:lang(ko)):not(:lang(zh))`）・待合のひとことも同じ／絵の中の名前は絵の幅の中（result.js の fitCap：1行で小さく → 2行 → 語のとちゅうで折る → それでも入らなければ1行で「…」）／2人の札は高さを決め打ち／遊びの札のひとことは、ふつうの字と太字の両方の行数ぶんを取っておく（wait.js が `<i>` と data-txt を入れる）。**言葉や見た目を足したら `python3 tools/langlook.py`**
- 答えの欄：**maxlength はつけない**（貼りつけた字の末尾をブラウザが切ると、区切りの字だけ残って ちがう答えが当たりになる）。60字より長ければ送らない（play.js の ANS_RAW）。ほかの言語は、確かめる字・送る字は 打った全部で、札に出すときだけ 32字で切る（ANS_SHOWN）
- 確かめの道具は日本語の端末として開く（locale ja-JP）。ほかの言語は `--lang`（shot.py）か URL の `?lang=`

## 確かめ
- `npm test`（きまり・部屋・招待コード・ひな形の部品・総点検の直し tests/v1-fixes.test.mjs）・`node tools/build.mjs --check`
- `python3 tools/shot.py --sizes all`・`python3 tools/mash.py 20`・`python3 tools/savecheck.py`・`python3 tools/perf.py`
- `python3 tools/langlook.py`：9つの言語の見た目（長い言葉・2人の場面・約2分。まだ CI には入れていない）
- `python3 tools/solocheck.py`：ひとり練習の通し（約1分）
- `python3 tools/agreecheck.py`：同意の窓（同意するまでサーバーに何も送らない・やめる・招待の住所・ひとり練習では出ない・設定から読むだけ。手元の部屋のサーバーがいる）
- `python3 tools/gccheck.py`：Game Center の実績（アプリのふりをして、2人で5セットを通す → 送った id・セーブの数・設定の「Game Center」の行〔ログインしている人にだけ出る〕・設定のいちばん下のロゴ。手元のサーバーが要る・約90秒・CI には入れていない）。きまりだけの確かめは tests/gc.test.mjs（npm test）
- `python3 tools/fixcheck.py`：総点検（codex-irai #46）と たしかめの回（#48）で直した所の確かめ 14こ（手元の部屋のサーバーがいる・約6分〔reconnect が約2分〕。名前をならべると、その確かめだけ。main〔a49809a〕では はじめの11こ とも起きる。つなぎの間に入って おくらせる・切るのは boot_proxy。にせのつなぎ〔route_web_socket〕は、かけたあとにページを開きなおしてから効く）
- 通信：`cd server && npm i && npm run public && npx wrangler dev --port 8799`（run_in_background で・ゲームを直したら npm run public をもう一度）→ `node tools/roomtest.mjs`（約1分。手元のサーバーを `--var ADMIN_KEY:devkey` つきで動かすと管理の入口も見る。`--slow` をつけると、75秒経過後の答え・大きな絵の通信の量・電波が切れたふり・部屋を作る回数の上限も＝約3分。そのあと1分は部屋を作れない）・`python3 tools/paircheck.py`（2つの画面）

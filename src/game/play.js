// 対戦の場面：上に相手の絵（かなで打って当てる）・下に自分の絵（描く）。試合のようすは flow.js の game から読む
// キーボードが出ている間は、画面の位置を固定（自分の紙に重なる）
import { RULE } from '../rules/match.js';
import { readAnswer, answerKey } from '../rules/answer.js';
import { PEN, STAGE, FUDA_MINE } from '../data/game.js';
import { NET } from '../data/net.js';
import { go } from '../core/scene.js';
import { act } from '../core/guard.js';
import { onResize } from '../core/screen.js';
import { se, bgm } from '../core/sound.js';
import { haptic, keepAwake } from '../core/app.js';
import { ask, closeAsk, toast } from '../core/ui.js';
import { t, wordName, lang } from './i18n.js';
import { makePad, showArt, fitBox } from './pad.js';
import { makeFuda } from './fuda.js';
import { fitText, fitPh } from './fit.js';
import { game, lockLeft, leadLeft, sendDraw, sendFinal, sendAnswer, sendReveal, leaveGame, reportPeer, demo, holdScene } from './flow.js';
import { lift, drop, calm } from './kb.js';

const ANS_SHOWN = 32;   // ほかの言語の答え：札に出す長さ（こえた分は「…」。送る字と確かめる字は、打った全部）
// iPhone・iPad（iPad は Mac と名のることがある → 指でさわれる Mac も入れる）。?apple=1 は確かめ用
const APPLE = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) || /[?&]apple=[12]/.test(location.search);
// iPhone（画面の短い辺が 600 より小さい Apple の端末＝パソコン用の表示にした iPhone も入る）。?apple=2 は確かめ用
const PHONE = /iP(hone|od)/.test(navigator.userAgent) || /[?&]apple=2/.test(location.search)
  || (APPLE && !/[?&]apple=1/.test(location.search) && Math.min(screen.width, screen.height) < 600);
const ANS_WAIT = 2600;   // 答えを送ったあと、返事（○✕）を待つ間。この間は次の答えを送らない（返事が来ればすぐ解ける・来なくても この長さで解ける＝FUDA.waitMs と同じ。そのあとに来た返事は judge が送った順にむすびつける）
const ANS_RAW = 60;     // 打った字がこれより長ければ送らない。欄に maxlength はつけない（貼りつけた字の末尾をブラウザが切ると、ちがう答えが当たりになる）

export function playScene(el) {
  const q = (k) => el.querySelector(`[data-${k}]`);
  const ui = { set: q('set'), reveal: q('reveal'), topic: q('topic'), status: q('status'), hint: q('hint'),
    ready: q('ready'), report: q('report'), tools: q('tools'), form: q('answer'), ans: q('ans'), send: q('send'), curtain: q('curtain'), count: q('count'), other: q('other'), boxMine: el.querySelector('[data-box="mine"]'), boxOther: el.querySelector('[data-box="other"]') };
  const s = { q: [], rev: -1, peerRev: -1, mineRev: -1, round: 0, dirty: false, sentAt: -1e9, sentOnce: false, ow: 80, oh: 50, txt: {}, full: false, asking: 0, began: 0, net: 'ok',
    hit: false, miss: 0, veilEnd: 0, veil: null, flash: '', flashEnd: 0, focus: false, composing: false, baseH: 0, kbTimer: 0, blurTimer: 0 };
  const vv = window.visualViewport;
  const fakeKb = Number(new URLSearchParams(location.search).get('kb')) || 0;   // 確かめ用：キーボードの高さのふり（?kb=280）
  const pad = makePad(q('mine'), { onChange: () => { if (!s.began) s.began = performance.now(); s.dirty = true; s.full = false; }, onFull: () => { s.full = true; } });

  // 字は、変わったときだけ書く（毎こま DOM をさわらない）
  const put = (name, node, text) => { if (s.txt[name] === text) return false; s.txt[name] = text; node.textContent = text; return true; };
  // お題の行：長い名前（2語のお題がある言語）は、1行に入るまで字を小さくする（行がふえて絵の大きさが変わらないように）
  // それでも入らなければ、頭の「お題：」と えんぴつの印をやめて名前だけに。幅が変わったら はかりなおす（size から）
  const fitTopic = () => {
    const b = ui.topic, room = () => b.parentElement.clientWidth;
    const shrink = () => { b.style.fontSize = ''; for (let n = 1; n <= 6 && b.scrollWidth > room(); n++) b.style.fontSize = `${1.0625 - n * 0.07}rem`; return b.scrollWidth <= room(); };
    s.topicW = room(); b.style.whiteSpace = 'nowrap'; b.classList.remove('bare');
    if (s.txt.topic !== undefined) b.textContent = s.txt.topic;
    if (shrink() || !s.topicWord) return;
    b.classList.add('bare'); b.textContent = s.topicWord;
    if (!shrink()) b.style.whiteSpace = '';
  };

  // ペン：色6つ（5は消しゴム）
  PEN.colors.forEach((col, c) => {
    const b = document.createElement('button');
    b.className = 'pen'; b.style.setProperty('--pen', col);
    b.setAttribute('aria-label', t('colorNames')[c]);
    if (c === RULE.colors - 1) { b.classList.add('eraser'); b.textContent = t('eraser'); }
    act(b, () => { pad.setColor(c); pens(); }, { gap: 0, anyTime: true });
    ui.tools.append(b);
  });
  const pens = () => { [...ui.tools.children].forEach((b, c) => b.setAttribute('aria-pressed', String(c === pad.color()))); };
  act(q('undo'), () => pad.undo(), { gap: 0, anyTime: true });
  act(q('clear'), () => pad.clear(), { gap: 0, anyTime: true });

  // キーボードが出ているか：答えの欄にいて、見えている高さが ふだんより 120px 以上せまい。出たらすぐ・ひっこんだら少し待ってから切りかえる
  // 出ている間：答えの欄がキーボードにかくれる分だけ、場面を上へ送る（kb.js の lift。ブラウザまかせにすると、キーボードの高さで ずれ方が変わる）
  const kbShow = (on, h, top) => {
    if (on) { el.style.setProperty('--kb-h', `${h}px`); el.style.setProperty('--kb-top', `${top}px`); lift(el, ui.form, h, top); } else drop(el);
    if (el.classList.contains('typing') !== on) el.classList.toggle('typing', on);
  };
  const fitKb = () => {
    if (!s.focus) s.baseH = innerHeight;
    const h = fakeKb && s.focus ? Math.min(innerHeight, s.baseH - fakeKb) : vv ? vv.height : innerHeight;   // ふり：はじめの高さから fakeKb ぶんが かくれる（ページの高さごと ちぢむ端末のふりと重ねても、2回ひかない）
    const on = !el.hidden && s.focus && s.baseH - h > 120;
    clearTimeout(s.kbTimer);
    if (on) kbShow(true, h, vv && !fakeKb ? vv.offsetTop : 0);
    else if (el.classList.contains('typing')) s.kbTimer = setTimeout(() => kbShow(false), 350);
  };
  if (vv) { vv.addEventListener('resize', fitKb); vv.addEventListener('scroll', fitKb); }
  // 答えの欄は2つある（見えているのは1つ＝ui.ans・data-ans がついているほう）。もう1つ（data-ans-twin）は、iPhone・iPad の入れかえ用（下の swapBox）
  const boxes = [ui.ans, el.querySelector('[data-ans-twin]')];
  for (const b of boxes) {
    b.addEventListener('focus', () => { clearTimeout(s.blurTimer); s.focus = true; fitKb(); });
    b.addEventListener('blur', () => { s.blurTimer = setTimeout(() => { s.focus = false; fitKb(); }, 200); });
    b.lang = lang(); b.removeAttribute('maxlength');   // 答えの欄：キーボードの言語の手がかり。長さは submit で見る（ANS_RAW）
    b.addEventListener('compositionstart', () => { if (b === ui.ans) s.composing = true; });
    b.addEventListener('compositionend', () => { if (b === ui.ans) s.composing = false; });
  }

  // 札：打った答えを相手の絵にたたきつけ、返事が来たら ○ か ✕ をかぶせる。音とひとこと（miss）は、印がのった瞬間に
  calm(ui.boxMine); calm(ui.boxOther);   // 紙の上では iOS のルーペを出さない
  const fuda = makeFuda(ui.boxOther, q('fuda'), { onMark: (ok) => { if (ok) se('ok'); else miss(); } });
  // 相手の答えの札：自分の紙（四すみのどこか・小さめ）にたたきつけられる。字は、お題の表にある言葉だけ（ほかは「？？？」＝打った字そのものは届かない）
  const fudaMine = makeFuda(ui.boxMine, q('fuda-mine'), { conf: FUDA_MINE });
  const size = () => {
    if (el.hidden) return;
    fitKb();
    const a = ui.boxMine.getBoundingClientRect(), b = ui.boxOther.getBoundingClientRect();
    const [mw, mh] = fitBox(a.width, a.height);
    pad.size(mw, mh);
    ui.ready.style.width = `${mw}px`; ui.ready.style.height = `${mh}px`;   // 「よーい…」の札は、紙と同じ大きさ・同じ場所（始まったあとと紙の大きさがちがって見えないように）
    [s.ow, s.oh] = fitBox(b.width, b.height);
    showArt(ui.other, game.peer, s.ow, s.oh);
    fuda.place(); fudaMine.place();
    // 幅が変わったら、字の合わせなおし（お題・ヒントの行・相手の答えの行・入力例）
    if (ui.topic.parentElement.clientWidth !== s.topicW) { fitTopic(); s.txt.status = s.txt.hint = undefined; fitPh(ui.ans, 1.0625, 700); }
  };
  onResize(size);
  // 択やひとことの行数で箱の高さが変わったら、絵の大きさを合わせなおす
  if (window.ResizeObserver) { const ro = new ResizeObserver(size); ro.observe(ui.boxMine); ro.observe(ui.boxOther); }

  // 答える：かなにそろえて送る（変換しないままでよい）。かなでない字・もう答えた言葉は送らずに知らせる
  const flash = (key) => { s.flash = t(key); s.flashEnd = performance.now() + 1600; };
  // 欄を空にする。変換のとちゅうなら、いちど欄から出て入りなおす（とちゅうの字がキーボードに残らないように）
  // iPhone・iPad（12/26 しょーくんの iPad mini の画面収録 2本）で だめだった形：
  // - 同じ欄から出てすぐ入りなおす／見えない欄へ移ってすぐ もどる → キーボードは出たままなのに、打った字がどこにも入らない
  // - 欄を空にするだけ → キーボードの中に変換のとちゅうの字（候補の行）が残り、次に打った字が欄に出ない
  // → もどらない：もう1つの答えの欄へ移って、そちらを使いつづける（入力欄から次の入力欄へ進むのと同じ動き＝キーボードは出たまま・変換は端末が終わらせる）
  // iPhone（12/27 しょーくんの iPhone・iOS 18.7 の Safari・かなのフリックで、やり方を8つ ためした）：
  // - 変換のとちゅうに ほかの欄へ移る（上の入れかえ・毎回あたらしい欄・古い欄を消さない・種類を変える）→ キーボードは出たままなのに、キーを押しても何も届かない
  // - 欄を空にするだけ → 候補の行に前の字が残り、打てない
  // → 2段：「答える」に指がふれたとき（touchstart）に欄から出る＝端末が変換を終わらせる → 指をはなしたとき（click・人の操作の中）に同じ欄へ入りなおす（下の twoStep）
  const swapBox = () => {
    const old = ui.ans, next = old === boxes[0] ? boxes[1] : boxes[0];
    next.value = ''; next.disabled = false; next.style.cssText = old.style.cssText;   // 入力例の字の大きさ（--ph）も写す
    next.hidden = false;
    next.focus({ preventScroll: true });
    old.hidden = true; old.value = '';
    old.removeAttribute('data-ans'); old.setAttribute('data-ans-twin', '');
    next.removeAttribute('data-ans-twin'); next.setAttribute('data-ans', '');
    ui.ans = next; s.composing = false;
  };
  const clearBox = () => {
    s.clearedAt = performance.now();
    if (!s.composing) { ui.ans.value = ''; return; }
    if (!APPLE) { ui.ans.blur(); ui.ans.value = ''; ui.ans.focus(); return; }
    // iPhone で 2段の前半が来なかった（指でない押し方 など）：欄から出て終わらせる（キーボードは閉じる → 欄をタップして続き）
    if (PHONE) { ui.ans.blur(); ui.ans.value = ''; s.composing = false; return; }
    swapBox();
  };
  const submit = () => {
    const v = game.view, raw = ui.ans.value || (s.two ? s.twoRaw : '');   // 2段のとちゅうで、端末が字を入れなおす前に指がはなれたら、ふれたときの字で
    if (!v || v.phase !== 'play' || !raw.trim() || v.hit || leadLeft() > 0 || game.net !== 'ok') return;
    if (!v.available) { flash('stWait'); return; }
    if (lockLeft() > 0) return;   // 待ちの間：字は残しておく
    if (s.q.length && performance.now() - s.q[s.q.length - 1].at < ANS_WAIT) return;   // 前の答えの返事を待つ間：字は残しておく
    if (raw.length > ANS_RAW) { flash('ansLong'); se('ng'); return; }   // 長すぎる：字は残す（短く直せるように）
    // ほかの言語：確かめる字・送る字は同じ（打った全部）。札に出すときだけ短くする（前は送る字も切っていて、長い字の末尾が落ちて ちがう答えが当たりになった）
    const L = lang(), typed = L === 'ja' ? raw : raw.normalize('NFKC').trim().replace(/\s+/g, ' ');
    const kana = readAnswer(typed, L);   // そろえた字（日本語は かな）
    if (!kana) { flash('ansKana'); se('ng'); return; }
    clearBox();
    const key = answerKey(kana, L);
    if (v.said.some((x) => answerKey(x, L) === key)) { flash('ansDup'); return; }
    const sent = L === 'ja' ? kana : typed;   // 送る字（日本語は かな・ほかは打ったまま）
    const shown = [...sent].length > ANS_SHOWN ? `${[...sent].slice(0, ANS_SHOWN - 1).join('')}…` : sent;
    s.q.push({ key, shown, at: performance.now() });   // 返事待ちの列（返事は送った順に来る → judge でむすびつける）
    sendAnswer(sent);
    holdScene(fuda.slam(shown));   // 札をたたきつける（○✕ は、返事が来てから judge で）
  };
  // ここだけ act を使わない（Enter でも送るので form の submit で受ける）。連打は、欄が空になることとサーバーの待ちで止まる
  ui.form.addEventListener('submit', (ev) => {
    ev.preventDefault(); submit();
    // 2段のあと半分：同じ欄へ入りなおす（送らなかったとき＝待ちの間 なども。字は残っている）
    if (s.two) {
      const now = performance.now();
      s.two = false; clearTimeout(s.twoTimer); s.twoAt = now;
      s.twoGuard = now - (s.clearedAt || 0) < 50 ? s.twoRaw : '';   // 送って欄を空にしたときだけ、下の「おくれて もどった字」を見はる
      ui.ans.focus({ preventScroll: true });
    }
  });
  // 2段のまえ半分（iPhone だけ）：変換のとちゅうで「答える」に指がふれたら、欄から出る（端末が変換を終わらせる）。指がそれて click が来なければ、何もしない
  if (PHONE) {
    ui.send.addEventListener('touchstart', () => {
      if (!s.composing || ui.send.disabled) return;
      s.two = true; s.twoRaw = ui.ans.value; s.composing = false; ui.ans.blur();
      clearTimeout(s.twoTimer); s.twoTimer = setTimeout(() => { s.two = false; }, 1500);
    }, { passive: true });
    // 送って欄を空にしたあとに、端末が おくれて前の字を入れなおしたら 消す（送った字と同じ字が 0.4秒より前に もどってきたときだけ）
    for (const b of boxes) b.addEventListener('compositionend', () => {
      if (b === ui.ans && s.twoGuard && b.value === s.twoGuard && performance.now() - s.twoAt < 400) b.value = '';
      s.twoGuard = '';
    });
  }
  // 「答える」を押しても、欄から出ない（キーボードを閉じない）
  for (const ev of ['pointerdown', 'mousedown']) ui.send.addEventListener(ev, (e) => e.preventDefault());

  // まちがい：音と、絵の上のひとことと、欄のひとゆれ（答えた言葉はならべない＝高さが変わらない）
  const miss = () => { se('ng'); flash('stLock'); ui.form.classList.remove('ng'); void ui.form.offsetWidth; ui.form.classList.add('ng'); };
  // 当たった・まちがえた：札に印をのせる（その間は、結果へ進むのを少し待つ）
  const judge = (v) => {
    // 返事は、送った順にむすびつける（返事がおそくて、もう次の答えを送っていても、ちがう札に ○✕ をつけない）
    if (v.miss > s.miss) {   // まちがい：さいごにまちがえた言葉（said の末尾）と同じ答えまでが、返事ずみ
      const k = v.said.length ? answerKey(v.said[v.said.length - 1], lang()) : '', n = s.q.findIndex((e) => e.key === k);
      if (n >= 0) s.q.splice(0, n + 1);
      if (n < 0 || !s.q.length) holdScene(fuda.judge(false)); else miss();   // いま出ている札の返事でなければ、札には印をつけない（音とひとことだけ）
    }
    if (v.hit && !s.hit) {   // 当たり：返事待ちの いちばん古い答え。いま出ている札とちがえば、その札を出しなおしてから ○
      const e = s.q[0], last = s.q[s.q.length - 1];
      ui.ans.value = ''; ui.ans.blur();
      if (e && e !== last) fuda.slam(e.shown);
      holdScene(fuda.judge(true));
      s.q = [];
    }
    s.hit = v.hit; s.miss = v.miss;
    // 相手が答えた：自分の紙に札 → ✕（まちがい）か ○（当てられた）
    const pm = v.peerMiss || 0;
    if (v.solved && !s.solved) { holdScene(fudaMine.slam(wordName(v.word))); holdScene(fudaMine.judge(true)); }
    else if (pm > s.peerMiss) { const w = v.peerTries[v.peerTries.length - 1]; holdScene(fudaMine.slam(w >= 0 ? wordName(w) : t('peerSaidOther'))); holdScene(fudaMine.judge(false)); }
    s.solved = v.solved; s.peerMiss = pm;
  };
  // セットが終わった（結果へ進む前）：描く所と欄を止め、約2秒ごとの送りの間に描いた分を、作品用に1回だけ送る
  const finish = () => {
    if (s.ended) return;
    s.ended = true;
    if (s.round && (s.sentOnce || pad.lines().length)) sendFinal(pad.lines());
    pad.enable(false); ui.ans.disabled = true; ui.send.disabled = true; ui.reveal.disabled = true;
  };
  const newRound = (v) => {
    s.retryRev = game.retryRev; s.round = v.round; s.dirty = false; s.sentAt = -1e9; s.sentOnce = false; s.full = false; s.began = 0;
    s.hit = v.hit; s.miss = v.miss; s.q = []; s.flashEnd = 0; ui.ans.value = ''; s.ended = false; fuda.clear(); fudaMine.clear();
    s.solved = v.solved; s.peerMiss = v.peerMiss || 0;
    // 幕：セットのはじめだけ（入り直しで、もう絵が届いている・答えたあとなら出さない）
    s.veilEnd = v.available || v.hit || v.miss ? 0 : performance.now() + leadLeft() + STAGE.curtainMs;
    pad.set([]);
    s.topicWord = wordName(v.word);
    put('topic', ui.topic, t('topic', s.topicWord));
    fitTopic();
    se('go');
  };

  const apply = (v) => {
    if (v.round !== s.round) newRound(v);
    judge(v);
    put('set', ui.set, t('setNo', v.round, RULE.rounds));
    put('reveal', ui.reveal, t(v.reveal ? 'cancelReveal' : v.peerReveal ? 'agreeReveal' : 'reveal'));
    ui.report.hidden = !!v.solo;
  };

  // 約2秒ごとに絵を送る。はじめの1回は「描いた」と数えるインクになって、描きはじめから1秒たってから
  const send = () => {
    const v = game.view, now = performance.now();
    if (!v || v.phase !== 'play' || !s.dirty || leadLeft() > 0 || now - s.sentAt < NET.sendMs) return;
    if (!s.sentOnce && (pad.ink() < RULE.firstInk || now - s.began < NET.firstMs)) return;
    if (!sendDraw(pad.lines())) return;
    s.dirty = false; s.sentAt = now; s.sentOnce = true;
  };

  act(ui.reveal, async () => {
    const v = game.view;
    if (v.reveal) { sendReveal(false); return; }
    const my = ++s.asking;
    const yes = await ask(t(v.solo ? 'soloReveal' : 'askReveal'), { ok: t('reveal'), cancel: t('quitNo') });
    if (yes && my === s.asking && game.view.phase === 'play' && v.round === game.view.round) sendReveal(true);
  });
  act(q('quit'), () => {
    const my = ++s.asking;
    const solo = game.kind === 'solo';
    ask(t(solo ? 'quitSolo' : 'quitAsk'), { ok: t('quitOk'), cancel: t('quitNo'), danger: !solo }).then((yes) => {
      if (my !== s.asking || !yes) return;
      leaveGame(); go('title');
    });
  }, { anyTime: true });

  // 通報：確かめてから。届いたらホームへ（相手には「部屋を出た」とだけ伝わる）
  act(ui.report, () => {
    const my = ++s.asking;
    ask(t('reportAsk'), { ok: t('reportOk'), cancel: t('cancel'), danger: true }).then(async (yes) => {
      if (my !== s.asking || !yes) return;
      const told = await reportPeer();
      if (told) go('title', { msg: told }); else toast(t('reportFail'), 2600);
    });
  }, { anyTime: true });

  return {
    el,
    enter(p) {
      if (!game.s && (p.fixed || p.shot)) demo('play', !!p.shot);
      if (!game.s) { go('title'); return; }
      s.rev = -1; s.peerRev = -1; s.round = 0; s.q = []; s.txt = {}; ui.ans.value = ''; s.veil = null; s.veilEnd = 0; ui.form.classList.remove('ng'); s.ended = false; fuda.clear(); fudaMine.clear();
      s.mineRev = -1;
      pens(); size(); keepAwake(true); bgm('play');
    },
    leave() {
      finish(); fuda.clear(); fudaMine.clear();
      closeAsk(); s.asking++; keepAwake(false);
      ui.curtain.classList.add('open'); ui.ans.blur(); clearTimeout(s.kbTimer); clearTimeout(s.blurTimer); s.focus = false; kbShow(false);
    },
    tick() {
      const v = game.view;
      if (!v) return;
      // セットが終わった：札の ○✕ を見せている間だけ、この場面にいる（flow.js の holdScene）
      if (v.phase !== 'play') {
        if (v.round === s.round && s.rev !== game.rev) { s.rev = game.rev; judge(v); if (v.hit && put('status', ui.status, t('stHitBoth'))) fitText(ui.status, 0.56); }   // 古い案内（つぎはあなたの番）を残さない
        if (s.round) finish();
        return;
      }
      if (s.rev !== game.rev) { s.rev = game.rev; apply(v); }
      // 入り直したとき：サーバーが持っている自分の絵をもどす（同じセットの絵だけ・もう描いていたら上書きしない）
      if (s.mineRev !== game.mineRev) {
        s.mineRev = game.mineRev;
        if (game.mine && game.mineRound === v.round) {
          if (s.sentOnce || pad.lines().length) s.dirty = true;
          else if (game.mine.length) { pad.set(game.mine); s.sentOnce = true; }
        }
      }
      if (s.retryRev !== game.retryRev) { s.retryRev = game.retryRev; s.dirty = true; }
      if (s.peerRev !== game.peerRev) { s.peerRev = game.peerRev; showArt(ui.other, game.peer, s.ow, s.oh); }
      // つなぎ直したあと：切れている間に送った絵は届いていないかもしれない → もう一度送る
      if (s.net !== game.net) { if (game.net === 'ok' && pad.lines().length) s.dirty = true; s.net = game.net; }
      const lead = leadLeft(), lock = lockLeft();
      if (ui.ready.hidden !== (lead <= 0)) ui.ready.hidden = lead <= 0;
      pad.enable(lead <= 0);
      const left = s.veilEnd - performance.now(), veil = left > 0;
      if (s.veil !== veil) { s.veil = veil; ui.curtain.classList.toggle('open', !veil); }
      if (veil) put('count', ui.count, String(Math.ceil(Math.min(left, STAGE.curtainMs) / 1000)));
      const can = lead <= 0 && !veil && !v.hit && v.available && lock <= 0 && game.net === 'ok';
      if (ui.send.disabled !== !can) ui.send.disabled = !can;
      const shut = lead > 0 || veil || v.hit;
      if (ui.ans.disabled !== shut) ui.ans.disabled = shut;
      const dot = t('hintDot'), hint = v.hint ? t('stHint', (v.hint.head || dot) + dot.repeat(Math.max(0, v.hint.n - 1))) : '';
      // ヒントの行は いつも1行（長いヒントは字を小さく＝紙の大きさを変えない）
      // 待ちの間は「あと○秒」（待てばよいと分かるように）。ひとり練習で当てたあと、自分の絵がまだなら「下の紙にも描いてね」（描くと次へ進む）
      const hitKey = !v.solo ? (v.solved ? 'stHitBoth' : 'stHit') : v.sent || pad.ink() >= RULE.firstInk ? 'stHitBoth' : 'stHitDraw';
      if (put('status', ui.status, lock > 0 && !v.hit ? t('stLockSec', Math.ceil(lock / 1000)) : performance.now() < s.flashEnd ? s.flash : v.hit ? t(hitKey) : !v.available ? t('stWait') : hint || (v.solved ? t('stSolved') : t('stGuess')))) fitText(ui.status, 0.56);
      const peerOff = game.kind === 'net' && game.room && game.room.on && game.room.on[1 - v.i] === false;
      const blocked = lead > 0 || game.net !== 'ok' || !!peerOff;
      if (ui.reveal.disabled !== blocked) ui.reveal.disabled = blocked;
      // 相手のまちがい（お題の表にある言葉だけ・ほかは「？？？」）：描いている人が見て、絵を足せる
      // この行も いつも1行：相手の答えは、新しいほうから入る数だけ出す。それでも長ければ字を小さく
      const tries = v.solved ? [] : v.peerTries.slice(-3).map((w) => (w < 0 ? t('peerSaidOther') : t('peerSaidWord', wordName(w))));
      const other = game.net === 'retry' ? t('netRetry') : peerOff ? t('peerOff') : v.reveal ? t('revealWait') : v.peerReveal ? t('revealPeer') : s.full ? t('hintFull') : '';
      if (put('hint', ui.hint, other || (tries.length ? t('peerSaid', tries.join(' ')) : ''))) {
        ui.hint.style.fontSize = '';
        if (!other) for (let n = tries.length - 1; n >= 1 && ui.hint.scrollWidth > ui.hint.clientWidth + 1; n--) ui.hint.textContent = t('peerSaid', tries.slice(-n).join(' '));
        fitText(ui.hint, 0.76);
      }
      send();
    },
  };
}

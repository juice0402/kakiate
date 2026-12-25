// 音（Web Audio だけ・<audio loop> は使わない）
// - 最初のタップ（pointerdown・touchend・click・keydown）で鳴らしはじめる
// - 隠れたら止め、もどったら何回かためして鳴らしなおす・時間が進まないときは止めて鳴らしなおす（iOS で もどったら無音、を起こさない）
// - se(名前)：同じ音は40ms以内に重ねない・同時に12まで／bgm(名前)：ループ・短いフェード（null で止める）
// - 音のファイル（media.js）がなければ src/data/sounds.js のコードの音。音が出なくてもゲームは止まらない
import { opt, saveOpt } from './save.js';
import { hasMedia, mediaBuffer } from './art.js';
import { SFX, MUSIC } from '../data/sounds.js';
import { note, safe } from './log.js';

const MIN_GAP = 0.04, MAX_VOICES = 12, RETRY = [60, 250, 700, 1500], CHECK = [900, 2200];
const st = { ctx: null, master: null, se: null, bg: null, bufs: {}, loading: {}, last: {}, voices: 0,
  want: null, playing: null, src: null, fade: null, wake: [], kicking: false, ready: false };

const vol = (v) => Math.pow(Math.max(0, Math.min(100, v)) / 100, 1.5);
function applyVol() {
  if (!st.ctx) return;
  st.master.gain.value = opt.mute ? 0 : 1;
  st.se.gain.value = vol(opt.se);
  st.bg.gain.value = vol(opt.bgm) * 0.7;
}

function resumeNow() {
  const c = st.ctx;
  if (!c || document.hidden || c.state === 'running' || c.state === 'closed') return;
  try { const r = c.resume(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* 何もしない */ }
}
function stallCheck() {
  const c = st.ctx;
  if (!c || document.hidden || c.state !== 'running' || st.kicking) return;
  const t0 = c.currentTime;
  setTimeout(() => {
    if (!st.ctx || document.hidden || c.state !== 'running' || st.kicking || c.currentTime !== t0) return;
    st.kicking = true;
    const done = () => { st.kicking = false; resumeNow(); };
    try { c.suspend().then(done, done); } catch (e) { st.kicking = false; }
  }, 500);
}
function away() {
  for (const t of st.wake) clearTimeout(t);
  st.wake = [];
  if (!st.ctx) return;
  if (document.hidden) { try { const r = st.ctx.suspend(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* 何もしない */ } }
  else st.wake = RETRY.map((ms) => setTimeout(resumeNow, ms)).concat(CHECK.map((ms) => setTimeout(stallCheck, ms)));
}

export function unlock() {
  try {
    if (!st.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const c = (st.ctx = new AC());
      st.master = c.createGain(); st.master.connect(c.destination);
      st.se = c.createGain(); st.se.connect(st.master);
      st.bg = c.createGain(); st.bg.connect(st.master);
      applyVol();
      document.addEventListener('visibilitychange', away);
      addEventListener('pageshow', away);
      addEventListener('focus', away);
      c.addEventListener('statechange', () => { if (!st.kicking && !document.hidden && c.state !== 'running' && c.state !== 'closed') away(); });
      for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) document.addEventListener(ev, resumeNow, { capture: true, passive: true });
      st.ready = true;
      if (st.want) startBgm(st.want);
    }
    resumeNow();
  } catch (e) { note('error', `音：${e && e.message}`); }
}

// main.js が1回呼ぶ：最初のタップで unlock
export function initSound() {
  const first = () => { for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) document.removeEventListener(ev, first, true); unlock(); };
  for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) document.addEventListener(ev, first, { capture: true, passive: true });
}

function wave(kind, x) {
  const f = x - Math.floor(x);
  if (kind === 'square') return f < 0.5 ? 1 : -1;
  if (kind === 'sawtooth') return 2 * f - 1;
  if (kind === 'triangle') return 1 - 4 * Math.abs(f - 0.5);
  return Math.sin(2 * Math.PI * x);
}
// BGM の1ループを作る（コードの曲）
function render(def) {
  const sr = st.ctx.sampleRate, step = 60 / def.bpm / 4, len = Math.round(def.steps * step * sr);
  const buf = st.ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  for (const part of def.parts) {
    for (const [s, midi, n] of part.notes) {
      const f = 440 * Math.pow(2, (midi - 69) / 12), t0 = Math.round(s * step * sr), t1 = Math.min(len, t0 + Math.round(n * step * sr));
      const dur = (t1 - t0) / sr;
      for (let i = t0; i < t1; i++) {
        const t = (i - t0) / sr, env = Math.min(1, t / 0.005) * Math.min(1, (dur - t) / 0.03) * Math.exp(-t * 3);
        d[i] += part.vol * env * wave(part.wave, f * t);
      }
    }
  }
  return buf;
}

async function bufferOf(name) {
  if (st.bufs[name]) return st.bufs[name];
  if (st.loading[name]) return st.loading[name];
  st.loading[name] = (async () => {
    const raw = await mediaBuffer(name);
    if (!raw || !st.ctx) return null;
    const b = await new Promise((ok) => { const p = st.ctx.decodeAudioData(raw, ok, () => ok(null)); if (p && p.then) p.then(ok, () => ok(null)); });
    st.bufs[name] = b;
    return b;
  })();
  return st.loading[name];
}

function synth(def, t0) {
  const c = st.ctx;
  for (const [f, at, dur] of def.notes) {
    const o = c.createOscillator(), g = c.createGain(), t = t0 + at;
    o.type = def.wave; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(def.vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(st.se); o.start(t); o.stop(t + dur + 0.02);
  }
}

export function se(name) {
  const c = st.ctx;
  if (!c || opt.mute || opt.se <= 0 || c.state !== 'running') return;
  safe(() => {
    const t = c.currentTime;
    if (t - (st.last[name] || -1) < MIN_GAP || st.voices >= MAX_VOICES) return;
    st.last[name] = t;
    if (hasMedia(name)) {
      const b = st.bufs[name];
      if (!b) { bufferOf(name); return; }
      const s = c.createBufferSource(); s.buffer = b; s.connect(st.se);
      st.voices++; s.onended = () => { st.voices--; };
      s.start();
    } else if (SFX[name]) {
      st.voices++;
      synth(SFX[name], t);
      setTimeout(() => { st.voices--; }, 300);
    } else note('error', `効果音がない：${name}`);
  }, 'se');
}

async function startBgm(name) {
  const c = st.ctx, my = st.bgmSeq = (st.bgmSeq || 0) + 1;   // 通し番号：曲を読みこむ間に 同じ曲がもう一度たのまれても、鳴らすのは いちばん新しい1本だけ
  st.playing = name;
  let b = null;
  if (hasMedia(name)) b = await bufferOf(name);
  else if (MUSIC[name]) b = st.bufs[name] || (st.bufs[name] = render(MUSIC[name]));
  if (!b || st.want !== name || my !== st.bgmSeq || !st.ctx) return;
  const s = c.createBufferSource(), g = c.createGain();
  s.buffer = b; s.loop = true; s.connect(g); g.connect(st.bg);
  g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(1, c.currentTime + 0.4);
  s.start();
  st.src = s; st.fade = g;
}

export function bgm(name) {
  if (st.want === name) return;
  st.want = name || null;
  if (!st.ctx) return;
  safe(() => {
    const c = st.ctx, old = st.src, g = st.fade;
    if (old) { g.gain.cancelScheduledValues(c.currentTime); g.gain.setValueAtTime(g.gain.value, c.currentTime); g.gain.linearRampToValueAtTime(0, c.currentTime + 0.3); old.stop(c.currentTime + 0.32); }
    st.src = null; st.fade = null; st.playing = null;
    if (name) startBgm(name);
  }, 'bgm');
}

export function setMute(on) { opt.mute = !!on; saveOpt(); applyVol(); }
export function setVolume(kind, v) { if (kind === 'bgm' || kind === 'se') { opt[kind] = Math.round(Math.max(0, Math.min(100, Number(v) || 0))); saveOpt(); applyVol(); } }
export function soundState() { return { ready: st.ready, state: st.ctx ? st.ctx.state : 'none', bgm: st.playing, voices: st.voices }; }

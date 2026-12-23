import { paletteFromCover } from './palette.js';
import { DemoSource } from './demo.js';
import * as spotify from './spotify.js?v=2';

const POLL_PLAYING = 6000; // Spotify does not publish its request quota, so stay modest
const POLL_IDLE = 15000;
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// The Android app adds window.Phone and phone.js; on the web this is null.
const PhoneSource = window.Phone ? (await import('./phone.js')).PhoneSource : null;
const OFFLINE = PhoneSource ? 'Open Spotify first, then try again.' : 'Can’t reach Spotify. Check your internet connection.';

let source, state = null, stateAt = 0;
let pollTimer, pollId = 0, busy = false;

/* ---------- Record and tonearm ---------- */
const spin = $('disc').animate([{ transform: 'rotate(0turn)' }, { transform: 'rotate(1turn)' }], { duration: 1800, iterations: Infinity }); // 33⅓ rpm
spin.pause();
let speed = 0, target = 0, ramping = false;
function setSpinning(on) {
  target = on && !calm.matches ? 1 : 0;
  if (ramping) return;
  ramping = true;
  let last = performance.now();
  const step = (now) => {
    const change = (now - last) / (target ? 700 : 1300); last = now;
    speed = target ? Math.min(1, speed + change) : Math.max(0, speed - change);
    if (speed > 0) { spin.playbackRate = speed; if (spin.playState !== 'running') spin.play(); } else spin.pause();
    if (speed !== target) requestAnimationFrame(step); else ramping = false;
  };
  requestAnimationFrame(step);
}

// Needle radius -> arm angle. Units match the SVG: record radius 50, pivot (58,-46), arm length 66.
const PIVOT = { x: 58, y: -46 }, ARM = 66, REACH = Math.hypot(PIVOT.x, PIVOT.y);
function armAngle(radius) {
  const toCentre = Math.atan2(-PIVOT.y, -PIVOT.x);
  return (toCentre - Math.acos((REACH ** 2 + ARM ** 2 - radius ** 2) / (2 * REACH * ARM))) * 180 / Math.PI;
}
const placeArm = (fraction) => { $('arm').style.transform = `rotate(${fraction === null ? armAngle(60) : armAngle(46 - 25 * fraction)}deg)`; };

/* ---------- Drawing ---------- */
const clockText = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const mmss = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const progress = () => Math.min(state.duration, state.progress + (state.playing ? Date.now() - stateAt : 0));
let shownId, changing = false;

function drawTime() {
  $('clock').textContent = shownId === null ? '' : clockText();
  if (shownId === null) $('title').textContent = clockText();
  if (!state || changing || shownId !== state.id) return;
  const p = progress(), fraction = state.duration ? p / state.duration : 0;
  $('elapsed').textContent = mmss(p);
  $('total').textContent = mmss(state.duration);
  $('bar').style.transform = `scaleX(${fraction})`;
  placeArm(state.playing ? fraction : null);
}

function drawControls() {
  if (!state) return;
  $('toggle').disabled = !state.canToggle; $('next').disabled = !state.canNext; $('prev').disabled = !state.canPrev;
  $('toggle').setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
  $('toggle').firstElementChild.className = `bi bi-${state.playing ? 'pause' : 'play'}-fill`;
}

function drawSong(song, colours) {
  shownId = song?.id ?? null;
  for (const [name, value] of Object.entries(colours)) root.style.setProperty(`--${name}`, value);
  const title = song?.title ?? clockText();
  $('title').textContent = title; $('title').title = song ? title : '';
  $('title').classList.toggle('long', title.length > 22 && title.length <= 50);
  $('title').classList.toggle('very-long', title.length > 50);
  $('artist').textContent = song?.artist ?? `Nothing is playing. Start a song in Spotify${PhoneSource ? '' : ' on any device'}.`;
  $('player').hidden = !song;
  $('cover').hidden = !song?.cover;
  if (song?.cover) { $('cover').src = song.cover; $('cover').alt = `Cover of ${song.album}`; } else $('cover').removeAttribute('src');
  $('open').hidden = !song?.link;
  if (song?.link) $('open').href = song.link;
  document.title = song ? `${song.title} by ${song.artist}` : 'Now playing';
}

// Lift the needle, slide the record in, swap the sleeve, slide the next record out.
async function render() {
  drawControls();
  if (changing) return; // the running change picks up the newest state itself
  if ((state?.id ?? null) !== shownId) {
    changing = true;
    const first = shownId === undefined;
    while ((state?.id ?? null) !== shownId) {
      const song = state;
      placeArm(null); setSpinning(false);
      const colours = Promise.race([paletteFromCover(song?.cover), wait(3000).then(() => ({}))]);
      if (!first) await wait(calm.matches ? 0 : 450);
      $('stage').classList.add('tucked');
      if (!first) await wait(calm.matches ? 0 : 700);
      drawSong(song, await colours);
      if (first) { await Promise.race([drawQueue(), wait(3000)]); document.body.classList.remove('loading'); }
      if (song) { $('stage').classList.remove('tucked'); await wait(calm.matches ? 0 : 750); }
      if (!first) drawQueue();
    }
    changing = false;
    drawControls();
  }
  setSpinning(Boolean(state?.playing));
  drawTime();
}

let queueFor;
async function drawQueue() {
  const from = source, id = shownId;
  if (id === null) { $('upnext').hidden = true; queueFor = null; return; }
  queueFor = id;
  let songs = [];
  try { songs = await from.getQueue(); } catch { /* the queue is optional; playback polling reports errors */ }
  if (from !== source || queueFor !== id) return;
  $('upnext').hidden = !songs.length;
  $('queue').replaceChildren(...songs.map((song) => {
    const li = document.createElement('li');
    li.className = 'col-md-4 d-flex align-items-center gap-3';
    if (song.thumb) li.append(Object.assign(new Image(48, 48), { src: song.thumb, alt: '', className: 'q-art' }));
    const text = document.createElement('div'); text.className = 'min-w-0 overflow-hidden';
    for (const key of ['title', 'artist']) text.append(Object.assign(document.createElement('div'), { className: `q-${key} text-truncate`, textContent: song[key], title: song[key] }));
    li.append(text);
    return li;
  }));
}

/* ---------- Polling and commands ---------- */
function say(message) { $('toast-text').textContent = message; bootstrap.Toast.getOrCreateInstance($('toast')).show(); }
let lastError = '';

async function poll() {
  clearTimeout(pollTimer);
  const id = ++pollId;
  let next = POLL_IDLE;
  try {
    const fresh = await source.getState();
    if (id !== pollId) return; // a newer poll or a button press replaced this one
    state = fresh; stateAt = Date.now(); lastError = '';
    render();
    if (state?.playing) next = Math.min(POLL_PLAYING, Math.max(1000, state.duration - state.progress + 500));
  } catch (error) {
    if (id !== pollId) return;
    if (error.loggedOut) { useSource(); say(error.message); return; }
    const message = error instanceof spotify.SpotifyError ? error.message : OFFLINE;
    if (message !== lastError) say(message);
    lastError = message;
    if (shownId === undefined) render(); // failed on the first try: show the idle screen, not a blank one
    if (error.retryAfter) next = Math.min(error.retryAfter * 1000, 2 ** 31 - 1);
  }
  if (document.hidden) next = Math.max(next, POLL_IDLE);
  pollTimer = setTimeout(poll, next);
}

async function command(name) {
  if (busy || !state) return;
  busy = true; pollId++; clearTimeout(pollTimer);
  if (name === 'play' || name === 'pause') { // respond at once, then confirm with Spotify
    state = { ...state, progress: progress(), playing: name === 'play' }; stateAt = Date.now();
    render();
  }
  let delay = source instanceof DemoSource ? 0 : 800;
  try { await source[name](); } catch (error) {
    if (error.loggedOut) { busy = false; useSource(); say(error.message); return; }
    say(error instanceof spotify.SpotifyError ? error.message : OFFLINE);
    if (error.retryAfter) delay = Math.min(error.retryAfter * 1000, 2 ** 31 - 1);
  }
  busy = false;
  pollTimer = setTimeout(poll, delay);
}
const toggle = () => { if (state?.canToggle) command(state.playing ? 'pause' : 'play'); };
const skip = () => { if (state?.canNext) command('next'); };
const back = () => { if (state?.canPrev) command('previous'); };
$('toggle').onclick = toggle; $('next').onclick = skip; $('prev').onclick = back;

/* ---------- Lighting ---------- */
const lookForHour = (h) => (h < 6 || h >= 22 ? 'night' : h < 11 ? 'morning' : h < 17 ? 'afternoon' : 'evening');
const LOOKS = ['auto', 'morning', 'afternoon', 'evening', 'night'];
let look = LOOKS.includes(localStorage.getItem('now-playing.look')) ? localStorage.getItem('now-playing.look') : 'auto';
function applyLook() {
  root.dataset.look = look === 'auto' ? lookForHour(new Date().getHours()) : look;
  for (const b of document.querySelectorAll('[data-set-look]')) {
    b.classList.toggle('active', b.dataset.setLook === look);
    b.setAttribute('aria-current', String(b.dataset.setLook === look));
  }
}
function setLook(value) { look = value; localStorage.setItem('now-playing.look', value); applyLook(); }
$('look-menu').onclick = (e) => { const b = e.target.closest('[data-set-look]'); if (b) setLook(b.dataset.setLook); };

/* ---------- Full screen, awake, idle, keys ---------- */
const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.())?.catch(() => {});
$('fullscreen').onclick = fullscreen;
const stayAwake = () => { if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) { stayAwake(); if (!lastError) poll(); } });

let restTimer;
function wake() { document.body.classList.remove('resting'); clearTimeout(restTimer); restTimer = setTimeout(() => document.body.classList.add('resting'), 5000); }
for (const type of ['pointermove', 'pointerdown', 'keydown']) addEventListener(type, wake);

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || document.querySelector('.modal.show, .dropdown-menu.show')) return;
  if (e.key === ' ' && !e.target.closest('button, a')) { e.preventDefault(); toggle(); }
  else if (e.key === 'ArrowRight') skip();
  else if (e.key === 'ArrowLeft') back();
  else if (e.key.toLowerCase() === 'n') setLook(root.dataset.look === 'night' ? (lookForHour(new Date().getHours()) === 'night' ? 'evening' : 'auto') : 'night');
  else if (e.key.toLowerCase() === 'f') fullscreen();
});

/* ---------- Connecting ---------- */
function useSource() {
  if (PhoneSource) {
    document.body.classList.add('in-app');
    source = new PhoneSource();
    window.phoneChanged = () => { if (!busy) poll(); };
    poll();
    return;
  }
  const on = spotify.isConnected();
  source = on ? new spotify.SpotifySource() : new DemoSource();
  $('connect-text').textContent = on ? 'Connected' : innerWidth < 576 ? 'Connect' : 'Connect Spotify';
  document.body.classList.toggle('connected', on);
  $('setup-steps').hidden = on; $('login').hidden = on;
  $('connected-note').hidden = !on; $('disconnect').hidden = !on;
  pollId++; poll();
}
$('redirect').textContent = spotify.redirectUri();
$('client-id').value = spotify.savedClientId();
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('redirect').textContent); $('copy').textContent = 'Copied'; }
  catch { getSelection().selectAllChildren($('redirect')); }
};
$('setup-form').onsubmit = (e) => {
  e.preventDefault();
  if (spotify.isConnected()) return;
  const id = $('client-id').value.trim(), valid = /^[0-9a-f]{32}$/i.test(id);
  $('client-id').classList.toggle('is-invalid', !valid);
  if (valid) spotify.login(id); else $('client-id').focus();
};
$('disconnect').onclick = () => { spotify.disconnect(); bootstrap.Modal.getInstance($('setup')).hide(); useSource(); };

/* ---------- Start ---------- */
if (location.hostname === 'localhost') location.replace(spotify.redirectUri()); // Spotify only accepts 127.0.0.1
applyLook(); wake(); stayAwake(); placeArm(null);
try { await spotify.finishLogin(); } catch (error) { say(error.message ?? 'Spotify login failed.'); }
useSource();
setInterval(() => { drawTime(); applyLook(); }, 1000);

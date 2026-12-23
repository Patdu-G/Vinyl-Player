import { paletteFromCover } from './palette.js?v=2';
import { DemoSource } from './demo.js?v=3';
import * as spotify from './spotify.js?v=5';
import { createMini } from './mini.js?v=1';
import { setUpOutput } from './output.js?v=1';
import { setUpLibrary } from './library.js?v=2';

const POLL_PLAYING = 6000; // Spotify does not publish its request quota, so stay modest
const POLL_IDLE = 15000;
const $ = (id) => document.getElementById(id);
const root = document.documentElement;

// Browsers slow down timers in covered tabs. While the mini player is open, its window keeps time as well.
let mini = null;
function later(run, ms) {
  let done = false;
  const once = () => { if (!done) { done = true; run(); } };
  const own = setTimeout(once, ms), other = mini?.window, extra = other?.setTimeout(once, ms);
  return () => { done = true; clearTimeout(own); other?.clearTimeout(extra); };
}
const wait = (ms) => new Promise((r) => later(r, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// The Android app adds window.Phone and phone.js; on the web this is null.
const PhoneSource = window.Phone ? (await import('./phone.js')).PhoneSource : null;
const OFFLINE = PhoneSource ? 'Open Spotify first, then try again.' : 'Can’t reach Spotify. Check your internet connection.';

let source, state = null, stateAt = 0;
let cancelPoll = () => {}, pollId = 0, busy = false;

/* ---------- Record and tonearm ---------- */
const spins = [$('disc'), $('platter')].map((el) => el.animate([{ transform: 'rotate(0turn)' }, { transform: 'rotate(1turn)' }], { duration: 1800, iterations: Infinity })); // 33⅓ rpm
spins.forEach((s) => s.pause());
let speed = 0, target = 0, ramping = false;
function setSpinning(on) {
  target = on && !calm.matches ? 1 : 0;
  if (ramping) return;
  ramping = true;
  let last = performance.now();
  const step = (now) => {
    const change = (now - last) / (target ? 700 : 1300); last = now;
    speed = target ? Math.min(1, speed + change) : Math.max(0, speed - change);
    for (const s of spins) if (speed > 0) { s.playbackRate = speed; if (s.playState !== 'running') s.play(); } else s.pause();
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

/* ---------- Record label ---------- */
// The title curves along the top of the label and the artist along the bottom. Long names shrink, then end in "…".
const pen = document.createElement('canvas').getContext('2d');
function curve(id, text, size, smallest, room) {
  const path = $(id), style = getComputedStyle(path.parentNode);
  pen.font = `${style.fontWeight} 100px ${style.fontFamily}`;
  const width = (t) => pen.measureText(t).width / 100; // at 1px
  const fitted = Math.max(smallest, Math.min(size, room / width(text)));
  let shown = text;
  if (width(text) * fitted > room) {
    const letters = [...text];
    while (letters.length > 1 && width(shown) * fitted > room) { letters.pop(); shown = `${letters.join('').trimEnd()}…`; }
  }
  path.parentNode.style.fontSize = `${fitted}px`; path.textContent = shown;
}
let labelSong = null;
function drawLabel(song = labelSong) {
  labelSong = song;
  curve('label-title', song?.title || 'Side A', 3.1, 2.4, 35);
  curve('label-artist', song?.artist || '33⅓ rpm', 2.5, 2, 30);
}
document.fonts.addEventListener('loadingdone', () => { if (shownId !== undefined) drawLabel(); }); // measure again with the real letters

/* ---------- Drawing ---------- */
const clockText = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const mmss = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const progress = () => Math.min(state.duration, state.progress + (state.playing ? Date.now() - stateAt : 0));
let shownId, changing = false;
let drag = null, dragSong; // where the pointer holds the progress bar, in ms
const tip = (at) => { $('scrub').style.setProperty('--tip', at); $('seek-time').textContent = mmss(at * (state?.duration ?? 0)); };

function drawTime() {
  $('clock').textContent = shownId === null ? '' : clockText();
  $('rest-clock').textContent = clockText();
  if (shownId === null) $('title').textContent = clockText();
  if (!state || changing || shownId !== state.id) return;
  if (drag !== null && dragSong !== state.id) drag = null; // the song ended under the pointer
  const p = drag ?? progress(), fraction = state.duration ? p / state.duration : 0;
  $('elapsed').textContent = mmss(p);
  $('total').textContent = mmss(state.duration);
  $('scrub').style.setProperty('--at', fraction);
  if (drag === null) { $('seek').max = state.duration; $('seek').value = p; }
  $('seek').setAttribute('aria-valuetext', `${mmss(p)} of ${mmss(state.duration)}`);
  if (drag !== null || !$('seek').matches(':hover')) tip(fraction);
  placeArm(state.playing ? fraction : null);
}

function drawControls() {
  if (!state) return;
  $('toggle').disabled = !state.canToggle; $('next').disabled = !state.canNext; $('prev').disabled = !state.canPrev;
  for (const id of ['rewind', 'forward']) { $(id).hidden = !source.seek; $(id).disabled = !state.canSeek; }
  $('seek').hidden = !source.seek || !state.canSeek;
  $('toggle').setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
  $('toggle').firstElementChild.className = `bi bi-${state.playing ? 'pause' : 'play'}-fill`;
}

function drawSong(song, colours) {
  shownId = song?.id ?? null;
  for (const [name, value] of Object.entries(colours)) root.style.setProperty(`--${name}`, value);
  const title = song?.title ?? clockText();
  $('title').textContent = title; $('title').title = song ? title : '';
  for (const id of ['title', 'rest-title']) {
    $(id).classList.toggle('long', title.length > 22 && title.length <= 50);
    $(id).classList.toggle('very-long', title.length > 50);
  }
  $('rest-title').textContent = song?.title ?? ''; $('rest-artist').textContent = song?.artist ?? '';
  document.body.classList.toggle('no-song', !song);
  drawLabel(song ?? null);
  $('artist').textContent = song?.artist ?? `Nothing is playing. Start a song in Spotify${PhoneSource ? '' : ' on any device'}.`;
  $('player').hidden = !song;
  for (const id of ['cover', 'cover-small', 'rest-cover']) {
    $(id).hidden = !song?.cover;
    if (song?.cover) $(id).src = song.cover; else $(id).removeAttribute('src');
  }
  if (song?.cover) $('cover').alt = $('cover-small').alt = `Cover of ${song.album}`;
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--bg');
  $('open').hidden = !song?.link;
  if (song?.link) $('open').href = song.link;
  document.title = song ? `${song.title} by ${song.artist}` : 'Now playing';
}

// Lift the needle, slide the record in, swap the sleeve, slide the next record out.
async function render() {
  drawControls(); mini?.draw(state); output.draw(state);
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
  $('upnext-title').textContent = songs[0]?.title ?? ''; $('upnext-artist').textContent = songs[0]?.artist ?? '';
  $('queue').replaceChildren(...songs.map((song) => {
    const li = document.createElement('li');
    li.className = 'd-flex align-items-center gap-3';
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
  cancelPoll();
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
  if (document.hidden && !mini) next = Math.max(next, POLL_IDLE);
  cancelPoll = later(poll, next);
}

async function command(name) {
  if (busy || !state) return;
  clearTimeout(seekTimer); busy = true; pollId++; cancelPoll();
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
  cancelPoll = later(poll, delay);
}
// For everything that isn't a simple button: volume, devices, shelf and search.
async function ask(run) {
  try { return await run(source); } catch (error) {
    if (error.loggedOut) useSource();
    say(error instanceof spotify.SpotifyError ? error.message : OFFLINE);
    return undefined;
  }
}
const refreshSoon = () => { pollId++; cancelPoll(); cancelPoll = later(poll, source instanceof DemoSource ? 0 : 900); };
// Move within the song: buttons, keys or dragging the bar. Quick presses add up to one request.
let seekTimer;
const jump = (seconds) => seekTo(progress() + seconds * 1000);
function seekTo(ms) {
  if (busy || changing || !state?.canSeek || !source.seek) return;
  const id = state.id;
  pollId++; cancelPoll(); clearTimeout(seekTimer);
  state = { ...state, progress: Math.max(0, Math.min(state.duration - 1000, ms)) }; stateAt = Date.now();
  drawTime();
  seekTimer = setTimeout(async () => {
    if (state?.id === id) await ask((s) => s.seek(Math.round(progress())));
    refreshSoon();
  }, 350);
}
$('seek').onpointerdown = () => { dragSong = state?.id; };
$('seek').onpointermove = (e) => { if (drag === null) { const r = $('seek').getBoundingClientRect(); tip(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); } };
$('seek').oninput = (e) => { if (dragSong === state?.id) { drag = Number(e.target.value); drawTime(); } };
$('seek').onchange = (e) => { const to = drag; drag = null; if (to !== null) seekTo(to); if (!e.target.matches(':focus-visible')) e.target.blur(); }; // so Space still plays and pauses
$('seek').onkeydown = (e) => {
  const by = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -15, PageUp: 15 }[e.key];
  if (by) { e.preventDefault(); jump(by); } else dragSong = state?.id; // Home and End use the slider itself
};
$('rewind').onclick = () => jump(-15); $('forward').onclick = () => jump(15);
const toggle = () => { if (state?.canToggle) command(state.playing ? 'pause' : 'play'); };
const skip = () => { if (state?.canNext) command('next'); };
const back = () => { if (state?.canPrev) command('previous'); };
$('toggle').onclick = toggle; $('next').onclick = skip; $('prev').onclick = back;

const output = setUpOutput({ ask, refreshSoon, can: () => Boolean(source?.setVolume) });
let cancelQueue = () => {};
const queueChanged = () => { cancelQueue(); cancelQueue = later(drawQueue, source instanceof DemoSource ? 0 : 900); };
$('upnext-button').addEventListener('show.bs.dropdown', drawQueue); // songs may have been added on another device
const library = setUpLibrary({ ask, refreshSoon, say, queueChanged, can: () => Boolean(source?.search), locked: () => source.shelfLocked, unlock: () => spotify.login(spotify.savedClientId()) });
$('queue-add').onclick = () => { bootstrap.Dropdown.getInstance($('upnext-button'))?.hide(); library.openSearch(); };
async function openMini() {
  if (mini) { mini.close(); return; }
  mini = await createMini({ toggle, skip, back, onClose: () => { mini = null; poll(); } });
  mini?.draw(state);
  if (mini) poll();
}
$('mini-open').hidden = !('documentPictureInPicture' in window);
$('mini-open').onclick = openMini;

/* ---------- Lighting ---------- */
const lookForHour = (h) => (h < 6 || h >= 22 ? 'night' : h < 11 ? 'morning' : h < 17 ? 'afternoon' : 'evening');
const PREFS = 'now-playing.prefs', CHOICES = {
  look: ['auto', 'morning', 'afternoon', 'evening', 'night'],
  view: ['sleeve', 'turntable'],
  vinyl: ['black', 'clear', 'marbled', 'cover'],
};
let prefs = { look: localStorage.getItem('now-playing.look') ?? 'auto', view: 'sleeve', vinyl: 'black', rest: true };
try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem(PREFS)) }; } catch { /* unreadable settings: use the defaults */ }
for (const [name, allowed] of Object.entries(CHOICES)) if (!allowed.includes(prefs[name])) prefs[name] = allowed[0];

function applyPrefs() {
  const look = prefs.look === 'auto' ? lookForHour(new Date().getHours()) : prefs.look;
  if (root.dataset.look !== look) root.dataset.look = look;
  root.dataset.view = prefs.view; root.dataset.vinyl = prefs.vinyl;
}
function setPref(name, value) {
  prefs[name] = value; localStorage.setItem(PREFS, JSON.stringify(prefs));
  applyPrefs(); showPrefs(); wake();
}
function showPrefs() {
  for (const name of Object.keys(CHOICES)) $(`${name}-${prefs[name]}`).checked = true;
  $('rest').checked = prefs.rest;
}
$('look-panel').onchange = (e) => setPref(e.target.name || 'rest', e.target.type === 'checkbox' ? e.target.checked : e.target.value);
$('look-panel').onsubmit = (e) => e.preventDefault();

/* ---------- Full screen, awake, idle, keys ---------- */
const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.())?.catch(() => {});
$('fullscreen').onclick = fullscreen;
const stayAwake = () => { if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) { stayAwake(); if (!lastError) poll(); } });

const OPEN = '.modal.show, .offcanvas.show, .dropdown-menu.show';
const REST_AFTER = 180000;
let hideTimer, restTimer, leaveTimer, restedAt = 0;
function wake() {
  document.body.classList.remove('resting', 'leaving', 'at-rest');
  clearTimeout(leaveTimer); clearTimeout(hideTimer); clearTimeout(restTimer);
  hideTimer = setTimeout(() => document.body.classList.add('resting'), 5000);
  if (prefs.rest) restTimer = setTimeout(goToRest, REST_AFTER);
}
function goToRest() {
  if (document.querySelector(OPEN)) { wake(); return; }
  document.activeElement?.blur();
  document.body.classList.add('resting', 'leaving'); restedAt = Date.now();
  clearTimeout(leaveTimer);
  leaveTimer = setTimeout(() => document.body.classList.add('at-rest'), calm.matches ? 0 : 350);
}
// Fading things moves what is under the pointer, so ignore the first moment after resting.
for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(type, () => { if (Date.now() - restedAt > 750) wake(); }, { passive: true });

addEventListener('wheel', (e) => {
  if (e.ctrlKey || !e.deltaY || document.querySelector(OPEN) || root.scrollHeight > innerHeight + 1) return;
  output.nudge(e.deltaY < 0 ? 4 : -4);
}, { passive: true });

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector(OPEN) || e.target.matches('input')) return;
  const key = e.key.toLowerCase();
  if (key === 'arrowup' || key === 'arrowdown') { e.preventDefault(); output.nudge(key === 'arrowup' ? 5 : -5); return; }
  if (e.shiftKey && (key === 'arrowleft' || key === 'arrowright')) { jump(key === 'arrowright' ? 15 : -15); return; }
  if (e.repeat) return;
  if (key === ' ' && !e.target.closest('button, a')) { e.preventDefault(); toggle(); }
  else if (key === 'arrowright') skip();
  else if (key === 'arrowleft') back();
  else if (key === 'n') setPref('look', root.dataset.look === 'night' ? (lookForHour(new Date().getHours()) === 'night' ? 'evening' : 'auto') : 'night');
  else if (key === 'f') fullscreen();
  else if (key === '/') { e.preventDefault(); library.openSearch(); }
  else if (key === 's') library.openShelf();
  else if (key === 'm' && !$('mini-open').hidden) openMini();
  else if (key === 'i') setTimeout(goToRest);
});

/* ---------- Installing as an app ---------- */
let installer;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installer = e; $('install').hidden = false; });
addEventListener('appinstalled', () => { $('install').hidden = true; });
$('install').onclick = async () => { await installer?.prompt(); $('install').hidden = true; };

/* ---------- Connecting ---------- */
function useSource() {
  if (PhoneSource) {
    document.body.classList.add('in-app'); $('mini-open').hidden = true;
    source = new PhoneSource();
    window.phoneChanged = () => { if (!busy) poll(); };
    poll();
    return;
  }
  const on = spotify.isConnected();
  source = on ? new spotify.SpotifySource() : new DemoSource();
  $('connect-text').textContent = on ? 'Connected' : 'Connect Spotify';
  $('connect').setAttribute('aria-label', on ? 'Connected to Spotify' : 'Connect Spotify');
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
applyPrefs(); showPrefs(); wake(); stayAwake(); placeArm(null);
try { await spotify.finishLogin(); } catch (error) { say(error.message ?? 'Spotify login failed.'); }
useSource();
setInterval(() => { drawTime(); applyPrefs(); }, 1000);

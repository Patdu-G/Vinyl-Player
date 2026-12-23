// Spotify login (Authorization Code with PKCE, no secret) and playback calls.
const AUTH = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1';
const PLAYER = '/me/player';
const RECENT = 'user-read-recently-played';
const SCOPES = `user-read-playback-state user-modify-playback-state ${RECENT}`;
const KEY = 'now-playing.spotify';
const PENDING = 'now-playing.login';

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };
const save = (patch) => localStorage.setItem(KEY, JSON.stringify({ ...load(), ...patch }));

export class SpotifyError extends Error {
  constructor(message, { status = 0, retryAfter = 0, loggedOut = false } = {}) {
    super(message); this.status = status; this.retryAfter = retryAfter; this.loggedOut = loggedOut;
  }
}

export const isConnected = () => Boolean(load().refresh);
export const canSeeRecent = () => (load().scope ?? '').split(' ').includes(RECENT);
export const savedClientId = () => load().clientId ?? '';
export const redirectUri = () => `http${location.protocol === 'https:' ? 's' : ''}://${location.host.replace(/^localhost/, '127.0.0.1')}${location.pathname.replace(/index\.html$/, '')}`;
export function disconnect() { const { clientId } = load(); localStorage.setItem(KEY, JSON.stringify({ clientId })); }

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(48)));

export async function login(clientId) {
  const verifier = random(), state = random();
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  save({ clientId });
  // localStorage, because Android may return from the login in a different window of the app.
  localStorage.setItem(PENDING, JSON.stringify({ verifier, state }));
  location.assign(`${AUTH}/authorize?` + new URLSearchParams({
    client_id: clientId, response_type: 'code', redirect_uri: redirectUri(), state,
    scope: SCOPES, code_challenge_method: 'S256', code_challenge: challenge,
  }));
}

async function requestToken(params) {
  const res = await fetch(`${AUTH}/api/token`, { method: 'POST', body: new URLSearchParams({ client_id: load().clientId, ...params }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (body.error === 'invalid_grant') { disconnect(); throw new SpotifyError('Your Spotify login has expired. Connect again.', { status: res.status, loggedOut: true }); }
    throw new SpotifyError('Spotify could not complete the login. Try again.', { status: res.status });
  }
  save({ access: body.access_token, expires: Date.now() + (body.expires_in - 60) * 1000, ...(body.refresh_token && { refresh: body.refresh_token }), ...(body.scope && { scope: body.scope }) });
}

// Call once on page load: completes the login if Spotify just sent us back.
export async function finishLogin() {
  const query = new URLSearchParams(location.search);
  if (!query.has('code') && !query.has('error')) return;
  history.replaceState(null, '', location.pathname);
  const pending = JSON.parse(localStorage.getItem(PENDING) ?? 'null');
  localStorage.removeItem(PENDING);
  if (query.has('error')) throw new SpotifyError('Spotify login was cancelled.');
  if (!pending || pending.state !== query.get('state')) throw new SpotifyError('That login link was not valid. Connect again.');
  await requestToken({ grant_type: 'authorization_code', code: query.get('code'), redirect_uri: redirectUri(), code_verifier: pending.verifier });
}

let refreshing = null;
const refresh = () => (refreshing ??= requestToken({ grant_type: 'refresh_token', refresh_token: load().refresh }).finally(() => { refreshing = null; }));

async function call(path, method = 'GET', body = null, retried = false) {
  if (!load().access || Date.now() > load().expires) await refresh();
  const res = await fetch(API + path, {
    method, body: body && JSON.stringify(body),
    headers: { Authorization: `Bearer ${load().access}`, ...(body && { 'Content-Type': 'application/json' }) },
  });
  if (res.status === 401 && !retried) { await refresh(); return call(path, method, body, true); }
  if (res.ok) return method === 'GET' && res.status !== 204 ? res.json() : null;
  const problem = await res.json().catch(() => ({}));
  const wait = Number(res.headers.get('Retry-After')) || 30;
  const messages = {
    403: method === 'GET' ? 'Spotify refused access. Check that the app owner has Premium.' : 'Spotify does not allow that right now.',
    404: 'No active device. Start a song in Spotify first.',
    429: problem.error?.reason === 'QUOTA_EXCEEDED' ? 'Spotify’s request limit is used up for now. Updates will resume later.' : 'Spotify asked for fewer requests. Updates will resume shortly.',
  };
  throw new SpotifyError(messages[res.status] ?? 'Spotify is not responding properly. Trying again.', { status: res.status, retryAfter: res.status === 429 ? wait : 0 });
}

const device = (d) => ({ id: d.id, name: d.name, type: (d.type ?? '').toLowerCase(), active: d.is_active, volume: d.volume_percent, canVolume: d.supports_volume !== false && typeof d.volume_percent === 'number' && !d.is_restricted });
const cover = (images, size) => ([...(images ?? [])].sort((a, b) => a.width - b.width).find((i) => i.width >= size) ?? images?.[0])?.url ?? null;

const normalise = (item) => ({
  title: item.name,
  artist: item.artists?.map((a) => a.name).join(', ') || item.show?.name || '',
  images: item.album?.images ?? item.images ?? item.show?.images ?? [],
});

export class SpotifySource {
  async getState() {
    const s = await call(`${PLAYER}?additional_types=track,episode`);
    if (!s?.item) return null;
    const { title, artist, images } = normalise(s.item);
    const no = s.actions?.disallows ?? {};
    const locked = Boolean(s.device?.is_restricted);
    return {
      id: s.item.uri, title, artist, album: s.item.album?.name ?? s.item.show?.name ?? title,
      cover: images[0]?.url ?? null, link: s.item.external_urls?.spotify ?? 'https://open.spotify.com',
      duration: s.item.duration_ms, progress: s.progress_ms ?? 0, playing: s.is_playing,
      canToggle: !locked && !(s.is_playing ? no.pausing : no.resuming), canNext: !locked && !no.skipping_next, canPrev: !locked && !no.skipping_prev, canSeek: !locked && !no.seeking,
      device: s.device && device(s.device),
    };
  }
  async getQueue() {
    const q = await call(`${PLAYER}/queue`);
    return (q?.queue ?? []).slice(0, 10).map((item) => {
      const { title, artist, images } = normalise(item);
      return { title, artist, thumb: images.at(-1)?.url ?? null };
    });
  }
  play() { return this.#start(null); }
  pause() { return call(`${PLAYER}/pause`, 'PUT'); }
  next() { return call(`${PLAYER}/next`, 'POST'); }
  previous() { return call(`${PLAYER}/previous`, 'POST'); }

  seek(ms) { return call(`${PLAYER}/seek?position_ms=${ms}`, 'PUT'); }

  // Spotify forgets the active device after a while, so fall back to one that is open.
  async #onDevice(method, path, params, body = null) {
    const url = (extra) => { const q = new URLSearchParams({ ...params, ...extra }).toString(); return PLAYER + path + (q && `?${q}`); };
    try { return await call(url(), method, body); } catch (error) {
      if (error.status !== 404) throw error;
      const devices = await this.getDevices();
      const pick = devices.find((d) => d.active) ?? devices.find((d) => d.type === 'computer') ?? devices[0];
      if (!pick) throw new SpotifyError('Open Spotify on your laptop or phone first, then try again.', { status: 404 });
      return call(url({ device_id: pick.id }), method, body);
    }
  }
  #start(body) { return this.#onDevice('PUT', '/play', {}, body); }
  addToQueue({ track }) { return this.#onDevice('POST', '/queue', { uri: track }); } // songs only; Spotify does not take albums here
  // Songs play inside their album, so the music carries on afterwards.
  playItem({ album, track }) { return this.#start(track ? { context_uri: album, offset: { uri: track } } : { context_uri: album }); }

  async getDevices() { return ((await call(`${PLAYER}/devices`))?.devices ?? []).filter((d) => d.id && !d.is_restricted).map(device); }
  useDevice(id) { return call(PLAYER, 'PUT', { device_ids: [id] }); }
  setVolume(percent) { return call(`${PLAYER}/volume?volume_percent=${percent}`, 'PUT'); }

  get shelfLocked() { return !canSeeRecent(); }
  async getShelf() {
    const albums = new Map();
    for (const { track } of (await call(`${PLAYER}/recently-played?limit=50`))?.items ?? []) {
      const a = track?.album;
      if (a?.uri && !albums.has(a.uri)) albums.set(a.uri, { title: a.name, artist: (a.artists ?? track.artists ?? []).map((x) => x.name).join(', '), cover: cover(a.images, 300), album: a.uri });
    }
    return [...albums.values()];
  }
  async search(text) {
    const r = await call(`/search?${new URLSearchParams({ q: text, type: 'track,album', limit: '5' })}`);
    const names = (list) => (list ?? []).map((x) => x.name).join(', ');
    return {
      songs: (r?.tracks?.items ?? []).filter((t) => t?.album).map((t) => ({ title: t.name, artist: names(t.artists), cover: cover(t.album.images, 64), album: t.album.uri, track: t.uri })),
      albums: (r?.albums?.items ?? []).filter(Boolean).map((a) => ({ title: a.name, artist: names(a.artists), cover: cover(a.images, 64), album: a.uri })),
    };
  }
}

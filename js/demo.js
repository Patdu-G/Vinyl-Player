// SAMPLE: invented songs, artists and covers, used until Spotify is connected.
const svg = (body) => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 64 64">${body}</svg>`);

const SONGS = [
  { title: 'Slow Ferry Home', artist: 'Marlow & the Tides', seconds: 214,
    cover: svg('<path fill="#f0a35a" d="M0 0h64v64H0z"/><circle cx="42" cy="26" r="13" fill="#fbe3b5"/><path fill="#174a5c" d="M0 38h64v26H0z"/><path fill="#f4c98a" d="M31 42h22v1.4H31zM34 46h16v1.4H34zM38 50h8v1.4h-8z"/><path fill="#0d2b36" d="M8 33h18l-3 7H11zM13 28h7v5h-7z"/>') },
  { title: 'Paper Lanterns', artist: 'Ines Okada', seconds: 187,
    cover: svg('<path fill="#2b1f4e" d="M0 0h64v64H0z"/><g fill="#ee5d6c"><ellipse cx="16" cy="22" rx="8" ry="10"/><ellipse cx="46" cy="34" rx="11" ry="14"/></g><ellipse cx="27" cy="48" rx="6" ry="7.5" fill="#f7b267"/><path stroke="#cbbdf0" stroke-width=".7" d="M16 0v12M46 0v20M27 0v40.500"/>') },
  { title: 'Greenhouse', artist: 'Tall Weather', seconds: 241,
    cover: svg('<path fill="#cfe3b4" d="M0 0h64v64H0z"/><g fill="#2f7a4b"><path d="M32 60C10 50 8 28 14 10c14 8 20 26 18 50z"/><path d="M32 60c-2-20 6-34 22-40 2 18-6 34-22 40z" fill="#4fa364"/></g><path fill="#e2578c" d="M50 8a6 6 0 1 1-.1 0z"/>') },
  { title: 'The Last Bus Doesn’t Stop Here Anymore', artist: 'Night Counter', seconds: 263,
    cover: svg('<path fill="#1c3fa8" d="M0 0h64v64H0z"/><path fill="#f5d33f" d="M0 44 64 20v8L0 52z"/><path fill="#f3efe4" d="M8 8h20v3H8zM8 14h13v3H8z"/>') },
  { title: 'Static', artist: 'Odd Hours', seconds: 172,
    cover: svg('<path fill="#e9e7e2" d="M0 0h64v64H0z"/><g fill="#1d1d1d"><path d="M10 10h6v44h-6zM21 18h6v36h-6zM32 10h6v30h-6zM43 26h6v28h-6zM54 10h3v44h-3z"/></g>') },
];

export class DemoSource {
  #index = 0; #progress = 48000; #at = Date.now(); #playing = true;
  #devices = [{ id: 'a', name: 'My laptop', type: 'computer', volume: 60 }, { id: 'b', name: 'My phone', type: 'smartphone', volume: 40 }, { id: 'c', name: 'Kitchen speaker', type: 'speaker', volume: 25 }];
  #device = 0; #queued = [];
  #now() { return this.#progress + (this.#playing ? Date.now() - this.#at : 0); }
  #set(index, progress) { this.#index = (index + SONGS.length) % SONGS.length; this.#progress = progress; this.#at = Date.now(); }
  #upcoming() { return this.#queued.shift() ?? this.#index + 1; }
  async getState() {
    while (this.#now() >= SONGS[this.#index].seconds * 1000) this.#set(this.#upcoming(), this.#now() - SONGS[this.#index].seconds * 1000);
    const s = SONGS[this.#index];
    return { id: 'demo-' + this.#index, title: s.title, artist: s.artist, album: s.title, cover: s.cover, link: null,
      duration: s.seconds * 1000, progress: this.#now(), playing: this.#playing, canToggle: true, canNext: true, canPrev: true, canSeek: true,
      device: { ...this.#devices[this.#device], active: true, canVolume: true } };
  }
  async getQueue() {
    return [...this.#queued, ...[1, 2, 3].map((n) => (this.#index + n) % SONGS.length)].map((i) => SONGS[i]).map((s) => ({ title: s.title, artist: s.artist, thumb: s.cover }));
  }
  async play() { this.#at = Date.now(); this.#playing = true; }
  async pause() { this.#progress = this.#now(); this.#playing = false; }
  async next() { this.#set(this.#upcoming(), 0); }
  async previous() { this.#set(this.#index - 1, 0); }
  async seek(ms) { this.#set(this.#index, ms); }
  async playItem({ album }) { this.#playing = true; this.#set(Number(album), 0); }
  async addToQueue({ track }) { this.#queued.push(Number(track)); }
  async getDevices() { return this.#devices.map((d, i) => ({ ...d, active: i === this.#device, canVolume: true })); }
  async useDevice(id) { this.#device = this.#devices.findIndex((d) => d.id === id); }
  async setVolume(percent) { this.#devices[this.#device].volume = percent; }
  async getShelf() { return SONGS.map((s, i) => ({ title: s.title, artist: s.artist, cover: s.cover, album: String(i) })); }
  async search(text) {
    const hits = (await this.getShelf()).filter((s) => `${s.title} ${s.artist}`.toLowerCase().includes(text.toLowerCase()));
    return { songs: hits.map((s) => ({ ...s, track: s.album })), albums: [] };
  }
}

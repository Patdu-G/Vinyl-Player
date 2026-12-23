// Record shelf and search.
const $ = (id) => document.getElementById(id);
const make = (tag, className, text) => { const el = document.createElement(tag); if (className) el.className = className; if (text) el.textContent = text; return el; };

export function setUpLibrary({ ask, refreshSoon, say, queueChanged, can, locked, unlock }) {
  const shelf = () => bootstrap.Offcanvas.getOrCreateInstance($('shelf'));
  const search = () => bootstrap.Modal.getOrCreateInstance($('search'));

  async function put(item, panel) {
    if (await ask(async (s) => { await s.playItem(item); return true; })) { panel().hide(); refreshSoon(); }
  }
  function picture(item, size) {
    const img = new Image(size, size);
    img.alt = ''; img.className = 'art'; img.loading = 'lazy';
    if (item.cover) img.src = item.cover;
    return img;
  }
  const button = (item, className, size, panel) => {
    const b = make('button', className); b.type = 'button';
    const text = make('span', 'names');
    text.append(make('span', 'name', item.title), make('span', 'by', item.artist));
    b.append(picture(item, size), text);
    b.setAttribute('aria-label', `Play ${item.title} by ${item.artist}`);
    b.title = `${item.title}, ${item.artist}`;
    b.onclick = () => put(item, panel);
    return b;
  };

  // A song to play, with a second button that adds it to the queue and leaves the search open.
  function songRow(item) {
    const row = make('div', 'result-row'), add = make('button', 'btn btn-line btn-square'), icon = make('i', 'bi bi-plus-lg');
    add.type = 'button'; add.title = 'Add to queue';
    add.setAttribute('aria-label', `Add ${item.title} by ${item.artist} to the queue`);
    icon.setAttribute('aria-hidden', 'true'); add.append(icon);
    let back;
    add.onclick = async () => {
      if (add.ariaBusy === 'true') return;
      add.ariaBusy = 'true';
      const added = await ask(async (s) => { await s.addToQueue(item); return true; });
      add.ariaBusy = 'false';
      if (!added) return;
      say(`Added to queue: ${item.title}`); queueChanged();
      icon.className = 'bi bi-check-lg'; clearTimeout(back);
      back = setTimeout(() => { icon.className = 'bi bi-plus-lg'; }, 2500);
    };
    row.append(button(item, 'result', 48, search), add);
    return row;
  }

  /* Shelf */
  function shelfNote(text, action) {
    $('shelf-note').hidden = !text; $('shelf-note').replaceChildren();
    if (text) $('shelf-note').append(make('p', action ? 'mb-3' : 'mb-0', text));
    if (action) { const b = make('button', 'btn btn-solid', 'Log in again'); b.type = 'button'; b.onclick = action; $('shelf-note').append(b); }
  }
  async function openShelf() {
    if (!can()) return;
    shelf().show();
    $('records').replaceChildren();
    if (locked()) { shelfNote('To fill the shelf, Spotify needs your OK to share what you played recently. Log in once more to allow it.', unlock); return; }
    shelfNote('Fetching your records…');
    const albums = await ask((s) => s.getShelf());
    shelfNote(albums ? (albums.length ? '' : 'Your shelf is empty. Albums appear here after you play them.') : 'Could not load your records. Close the shelf and try again.');
    $('records').replaceChildren(...(albums ?? []).map((a) => { const li = make('li'); li.append(button(a, 'sleeve-button', 176, shelf)); return li; }));
  }

  /* Search */
  let typing, latest = 0;
  const results = () => [...$('results').querySelectorAll('.result')];
  function note(text) { $('search-note').textContent = text; $('search-note').hidden = !text; }
  async function look() {
    const text = $('search-text').value.trim(), id = ++latest;
    if (text.length < 2) { $('results').replaceChildren(); note('Type at least two letters.'); return; }
    const found = await ask((s) => s.search(text));
    if (id !== latest) return; // a newer search replaced this one
    $('results').replaceChildren();
    if (!found) { note('Search did not work. Try again.'); return; }
    note(found.songs.length || found.albums.length ? '' : `Nothing found for “${text}”.`);
    for (const [heading, items] of [['Songs', found.songs], ['Albums', found.albums]]) {
      if (items.length) $('results').append(make('h2', 'results-heading', heading), ...items.map((x) => (x.track ? songRow(x) : button(x, 'result', 48, search))));
    }
  }
  $('search-text').oninput = () => { clearTimeout(typing); latest++; typing = setTimeout(look, 400); };
  $('search').addEventListener('keydown', (e) => {
    const list = results(), at = list.indexOf(document.activeElement);
    if (e.key === 'Enter' && e.target === $('search-text')) { e.preventDefault(); list[0]?.click(); }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const to = at + (e.key === 'ArrowDown' ? 1 : -1);
    (to < 0 ? $('search-text') : list[Math.min(to, list.length - 1)])?.focus();
  });
  $('search').addEventListener('shown.bs.modal', () => { $('search-text').focus(); $('search-text').select(); });

  const openSearch = () => { if (can()) search().show(); };
  $('shelf-open').onclick = openShelf; $('search-open').onclick = openSearch;
  return { openShelf, openSearch };
}

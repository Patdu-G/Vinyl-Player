// A small always-on-top window (Document Picture-in-Picture: Chrome and Edge).
export async function createMini({ toggle, skip, back, onClose }) {
  let win;
  try { win = await documentPictureInPicture.requestWindow({ width: 360, height: 150 }); } catch { return null; }
  const doc = win.document, main = document.documentElement;
  doc.documentElement.lang = 'en'; doc.title = 'Mini player';
  for (const link of document.querySelectorAll('link[rel=stylesheet]')) {
    if (!link.href.includes('/bootstrap.min.css')) doc.head.append(doc.importNode(link)); // resolved below: the new window has no address of its own
  }
  for (const link of doc.querySelectorAll('link')) link.href = new URL(link.getAttribute('href'), document.baseURI).href;

  doc.body.className = 'mini';
  doc.body.innerHTML = `
    <div class="mini-stage"><div class="mini-disc"></div><img class="mini-cover" alt="" width="104" height="104"></div>
    <div class="mini-text"><p class="mini-title"></p><p class="mini-artist"></p>
      <div class="mini-buttons">
        <button type="button" data-do="back" aria-label="Previous song"><i class="bi bi-skip-start-fill" aria-hidden="true"></i></button>
        <button type="button" data-do="toggle" class="mini-play"><i aria-hidden="true"></i></button>
        <button type="button" data-do="skip" aria-label="Next song"><i class="bi bi-skip-end-fill" aria-hidden="true"></i></button>
      </div></div>`;
  const disc = doc.importNode(document.getElementById('disc'), true);
  disc.removeAttribute('id'); disc.setAttribute('aria-hidden', 'true');
  const $ = (s) => doc.querySelector(s);
  $('.mini-disc').append(disc);

  const actions = { toggle, skip, back };
  doc.body.onclick = (e) => actions[e.target.closest('[data-do]')?.dataset.do]?.();
  doc.onkeydown = (e) => {
    if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); toggle(); }
    else if (e.key === 'ArrowRight') skip();
    else if (e.key === 'ArrowLeft') back();
  };

  const copyLook = () => { doc.documentElement.style.cssText = main.style.cssText; for (const k of ['look', 'vinyl']) doc.documentElement.dataset[k] = main.dataset[k]; };
  const watcher = new MutationObserver(copyLook);
  watcher.observe(main, { attributes: true, attributeFilter: ['style', 'data-look', 'data-vinyl'] });
  copyLook();
  win.addEventListener('pagehide', () => { watcher.disconnect(); onClose(); });

  return {
    window: win,
    close: () => win.close(),
    draw(state) {
      $('.mini-title').textContent = $('.mini-title').title = state?.title ?? 'Nothing is playing';
      $('.mini-artist').textContent = $('.mini-artist').title = state?.artist ?? 'Start a song in Spotify';
      const cover = $('.mini-cover');
      cover.hidden = !state?.cover;
      if (state?.cover && cover.src !== state.cover) cover.src = state.cover;
      doc.body.classList.toggle('mini-playing', Boolean(state?.playing));
      const play = $('.mini-play');
      play.setAttribute('aria-label', state?.playing ? 'Pause' : 'Play');
      play.firstElementChild.className = `bi bi-${state?.playing ? 'pause' : 'play'}-fill`;
      play.disabled = !state?.canToggle; $('[data-do=skip]').disabled = !state?.canNext; $('[data-do=back]').disabled = !state?.canPrev;
    },
  };
}

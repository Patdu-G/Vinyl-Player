// Volume and "where is it playing".
const $ = (id) => document.getElementById(id);
const ICONS = { computer: 'laptop', smartphone: 'phone', tablet: 'tablet', tv: 'tv' };
const icon = (type) => `bi bi-${ICONS[type] ?? 'speaker'}`;

export function setUpOutput({ ask, refreshSoon, can }) {
  let volume = null, usable = false, holdUntil = 0, sendTimer;

  function show(value) { volume = value; $('volume').value = value; $('volume').setAttribute('aria-valuetext', `${value}%`); }
  function set(value) {
    if (!usable) return;
    show(Math.max(0, Math.min(100, Math.round(value))));
    holdUntil = Date.now() + 2500; // Spotify reports the old volume for a moment
    clearTimeout(sendTimer);
    sendTimer = setTimeout(() => ask((s) => s.setVolume(volume)), 250); // one request per gesture, not per step
  }
  $('volume').oninput = (e) => set(Number(e.target.value));

  $('device').addEventListener('show.bs.dropdown', async () => {
    const note = (text) => { const li = document.createElement('li'); li.className = 'dropdown-item-text'; li.textContent = text; $('devices').replaceChildren(li); };
    note('Looking for devices…');
    const devices = await ask((s) => s.getDevices());
    if (!devices?.length) { note(devices ? 'No devices found. Open Spotify on one first.' : 'Could not load your devices.'); return; }
    $('devices').replaceChildren(...devices.map((d) => {
      const li = document.createElement('li'), b = document.createElement('button'), i = document.createElement('i');
      b.type = 'button'; b.className = `dropdown-item${d.active ? ' active' : ''}`;
      if (d.active) b.setAttribute('aria-current', 'true');
      i.className = `${icon(d.type)} me-2`; i.setAttribute('aria-hidden', 'true');
      b.append(i, d.name);
      b.onclick = async () => { if (!d.active && await ask(async (s) => { await s.useDevice(d.id); return true; })) { holdUntil = 0; refreshSoon(); } };
      li.append(b);
      return li;
    }));
    bootstrap.Dropdown.getInstance($('device'))?.update();
  });

  return {
    nudge(by) { if (volume !== null) set(volume + by); },
    draw(state) {
      const d = can() ? state?.device : null;
      $('output').hidden = !d;
      usable = Boolean(d?.canVolume);
      if (!d) { volume = null; return; }
      $('device-name').textContent = d.name;
      $('device').firstElementChild.className = icon(d.type);
      $('device').setAttribute('aria-label', `Playing on ${d.name}. Change device`);
      $('volume').disabled = !usable;
      $('volume').title = usable ? '' : 'Change the volume on the device itself';
      if (Date.now() > holdUntil) show(d.volume ?? 0);
    },
  };
}

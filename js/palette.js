// Reads the two strongest hues from a cover, in OKLCH.
const NEUTRAL = { h: 60, c: 0.012, h2: 60, c2: 0.03 };

function toOklab(r, g, b) {
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  r = lin(r); g = lin(g); b = lin(b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function paletteFromPixels(data) {
  const bins = Array.from({ length: 24 }, () => ({ weight: 0, a: 0, b: 0, n: 0 }));
  const pixels = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const [a, b] = toOklab(data[i], data[i + 1], data[i + 2]);
    const chroma = Math.hypot(a, b);
    if (chroma < 0.03) continue; // greys carry no useful hue
    const hue = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
    const bin = bins[Math.floor(hue / 15) % 24];
    bin.weight += chroma; bin.a += a; bin.b += b; bin.n++;
  }
  const ranked = bins.filter((x) => x.n > pixels * 0.01).sort((x, y) => y.weight - x.weight).map((x) => ({
    weight: x.weight,
    h: Math.round((Math.atan2(x.b, x.a) * 180 / Math.PI + 360) % 360),
    c: Math.hypot(x.a, x.b) / x.n,
  }));
  if (!ranked.length) return { ...NEUTRAL };
  const main = ranked[0];
  const apart = (h) => Math.min(Math.abs(h - main.h), 360 - Math.abs(h - main.h));
  const accent = ranked.find((x) => apart(x.h) >= 45 && x.weight > main.weight * 0.08) ?? main;
  const clamp = (c, max) => +Math.min(c, max).toFixed(3);
  return { h: main.h, c: clamp(main.c, 0.12), h2: accent.h, c2: clamp(Math.max(accent.c, 0.06), 0.14) };
}

export async function paletteFromCover(url) {
  if (!url) return { ...NEUTRAL };
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise((done, failed) => { img.onload = done; img.onerror = failed; img.src = url; }); // decode() can stall in a hidden tab
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 48;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 48, 48);
    return paletteFromPixels(ctx.getImageData(0, 0, 48, 48).data);
  } catch {
    return { ...NEUTRAL }; // unreadable cover: keep the page usable
  }
}

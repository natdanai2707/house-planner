// Procedural canvas textures. Each texture maps to `size` metres in world space (see geom.planarUV).
import * as THREE from 'three';

function rng(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function canvas(n = 512) { const c = document.createElement('canvas'); c.width = c.height = n; return [c, c.getContext('2d')!] as const; }
function shade(hex: string, f: number) {
  const c = new THREE.Color(hex); c.multiplyScalar(f); return '#' + c.getHexString();
}
function tex(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Floor / wall tiles with grout. tile = tile size in m within the 1 m texture square... returns texture covering `size` m. */
export function tileTexture(hex: string, tileMm: [number, number], grout = '#d8d2c8', seed = 1) {
  const [c, g] = canvas(512); const r = rng(seed);
  const size = 1.2; // metres per texture repeat
  const nx = Math.round((size * 1000) / tileMm[0]), ny = Math.round((size * 1000) / tileMm[1]);
  const tw = 512 / nx, th = 512 / ny;
  g.fillStyle = grout; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    g.fillStyle = shade(hex, 0.96 + r() * 0.08); g.fillRect(i * tw + 1.5, j * th + 1.5, tw - 3, th - 3);
    for (let k = 0; k < 40; k++) { // faint stone veining
      g.fillStyle = `rgba(0,0,0,${r() * 0.035})`; g.fillRect(i * tw + r() * tw, j * th + r() * th, 2 + r() * 10, 1 + r() * 2);
    }
  }
  return { map: tex(c), size };
}

/** Small square marble mosaic (site photo: balcony parapets), 48 mm chips with light grout. */
export function mosaicTexture(hex: string, seed = 31) {
  const [c, g] = canvas(512); const r = rng(seed);
  const size = 0.6, n = Math.round((size * 1000) / 48), t = 512 / n;
  g.fillStyle = '#e4e1dc'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    g.fillStyle = shade(hex, 0.82 + r() * 0.3); g.fillRect(i * t + 1.2, j * t + 1.2, t - 2.4, t - 2.4);
    for (let k = 0; k < 4; k++) { g.fillStyle = `rgba(90,90,95,${r() * 0.18})`; g.fillRect(i * t + r() * t * 0.8, j * t + r() * t, 1 + r() * t * 0.6, 1); }
  }
  return { map: tex(c), size };
}

export function woodPlankTexture(hex: string, plankMm: [number, number] = [1220, 180], seed = 2) {
  const [c, g] = canvas(1024); const r = rng(seed);
  const size = 2.44; const rows = Math.round((size * 1000) / plankMm[1]); const rh = 1024 / rows;
  const pl = (plankMm[0] / (size * 1000)) * 1024;
  for (let j = 0; j < rows; j++) {
    let x = -r() * pl;
    while (x < 1024) {
      const base = shade(hex, 0.9 + r() * 0.16); g.fillStyle = base; g.fillRect(x, j * rh, pl, rh);
      for (let k = 0; k < 18; k++) { // grain
        g.strokeStyle = `rgba(80,50,20,${0.03 + r() * 0.05})`; g.lineWidth = 0.6 + r();
        const yy = j * rh + r() * rh; g.beginPath(); g.moveTo(x, yy); g.bezierCurveTo(x + pl * 0.3, yy + (r() - 0.5) * 4, x + pl * 0.6, yy + (r() - 0.5) * 4, x + pl, yy); g.stroke();
      }
      g.fillStyle = 'rgba(60,40,20,0.35)'; g.fillRect(x, j * rh, 1.5, rh);
      x += pl;
    }
    g.fillStyle = 'rgba(60,40,20,0.3)'; g.fillRect(0, j * rh, 1024, 1.2);
  }
  return { map: tex(c), size };
}

/** Laminate wood grain (vertical grain, no planks). */
export function woodGrainTexture(hex: string, seed = 3) {
  const [c, g] = canvas(512); const r = rng(seed);
  g.fillStyle = hex; g.fillRect(0, 0, 512, 512);
  for (let k = 0; k < 220; k++) {
    g.strokeStyle = `rgba(90,60,30,${0.02 + r() * 0.05})`; g.lineWidth = 0.5 + r() * 1.5;
    const x = r() * 512; g.beginPath(); g.moveTo(x, 0);
    g.bezierCurveTo(x + (r() - 0.5) * 12, 170, x + (r() - 0.5) * 12, 340, x + (r() - 0.5) * 6, 512); g.stroke();
  }
  return { map: tex(c), size: 0.8 };
}

export function noiseTexture(hex: string, amp = 0.06, seed = 4, sizeM = 1) {
  const [c, g] = canvas(256); const r = rng(seed);
  g.fillStyle = hex; g.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 6000; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * amp})`; g.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2); }
  return { map: tex(c), size: sizeM };
}

export function grassTexture(seed = 5) {
  const [c, g] = canvas(256); const r = rng(seed);
  g.fillStyle = '#6f8a4e'; g.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 5000; k++) { g.fillStyle = `hsl(${80 + r() * 30},${30 + r() * 25}%,${25 + r() * 25}%)`; g.fillRect(r() * 256, r() * 256, 1, 2 + r() * 3); }
  return { map: tex(c), size: 1 };
}

/** Fluted (reeded) glass: alpha + bump stripes. Flutes are vertical, ~20 mm pitch. */
export function flutedTexture(hex: string) {
  const [c, g] = canvas(256);
  const flutes = 16; const w = 256 / flutes; // texture = 0.40 m wide, 25 mm flutes
  for (let i = 0; i < flutes; i++) {
    const grd = g.createLinearGradient(i * w, 0, (i + 1) * w, 0);
    grd.addColorStop(0, shade(hex, 0.78)); grd.addColorStop(0.5, shade(hex, 1.12)); grd.addColorStop(1, shade(hex, 0.78));
    g.fillStyle = grd; g.fillRect(i * w, 0, w, 256);
  }
  const [cb, gb] = canvas(256);
  for (let i = 0; i < flutes; i++) {
    const grd = gb.createLinearGradient(i * w, 0, (i + 1) * w, 0);
    grd.addColorStop(0, '#000'); grd.addColorStop(0.5, '#fff'); grd.addColorStop(1, '#000');
    gb.fillStyle = grd; gb.fillRect(i * w, 0, w, 256);
  }
  return { map: tex(c), bump: tex(cb, false), size: 0.4 };
}

/** Wall paint with slight trowel texture (renders show textured paint). */
export function paintTexture(hex: string, seed = 6) { return noiseTexture(hex, 0.035, seed, 1.5); }

/** Straight-grain laminate (photo 01/02: dark walnut-grey). Grain runs along texture v (vertical on walls). */
export function laminateTexture(hex: string, seed = 21) {
  const [c, g] = canvas(512); const r = rng(seed);
  g.fillStyle = hex; g.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 1 + r() * 3) {
    const dark = r() < 0.5;
    g.fillStyle = dark ? `rgba(20,12,8,${0.02 + r() * 0.05})` : `rgba(255,235,215,${0.015 + r() * 0.03})`;
    g.fillRect(x, 0, 0.6 + r() * 2.2, 512);
  }
  for (let k = 0; k < 30; k++) { // faint long figure
    g.fillStyle = `rgba(30,18,10,${0.03 + r() * 0.04})`; g.fillRect(r() * 512, 0, 4 + r() * 14, 512);
  }
  return { map: tex(c), size: 0.9 };
}

/** Light grey stone panel with wavy vertical veins (photo 01, beside the altar). */
export function veinStoneTexture(hex: string, seed = 22) {
  const [c, g] = canvas(512); const r = rng(seed);
  g.fillStyle = hex; g.fillRect(0, 0, 512, 512);
  for (let k = 0; k < 140; k++) {
    const light = r() < 0.55;
    g.strokeStyle = light ? `rgba(245,243,238,${0.15 + r() * 0.35})` : `rgba(80,72,64,${0.06 + r() * 0.12})`;
    g.lineWidth = 0.6 + r() * 2.4;
    let x = r() * 512; g.beginPath(); g.moveTo(x, 0);
    for (let y = 0; y <= 512; y += 16) { x += (r() - 0.5) * 7; g.lineTo(x, y); }
    g.stroke();
  }
  return { map: tex(c), size: 1.2 };
}

/** White marble floor tile with soft grey veins (FL1 site photos). */
export function marbleTileTexture(hex: string, tileMm: [number, number], seed = 23) {
  const [c, g] = canvas(1024); const r = rng(seed);
  const size = 1.6;
  const nx = Math.round((size * 1000) / tileMm[0]), ny = Math.round((size * 1000) / tileMm[1]);
  const tw = 1024 / nx, th = 1024 / ny;
  g.fillStyle = '#c9c7c2'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x0 = i * tw + 1, y0 = j * th + 1, w = tw - 2, h = th - 2;
    g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
    g.fillStyle = shade(hex, 0.97 + r() * 0.05); g.fillRect(x0, y0, w, h);
    const ang = r() * Math.PI;
    for (let k = 0; k < 9; k++) {
      g.strokeStyle = `rgba(110,110,112,${0.05 + r() * 0.12})`; g.lineWidth = 0.5 + r() * 2;
      let x = x0 + r() * w, y = y0 + r() * h; g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 14; s++) { x += Math.cos(ang) * 18 + (r() - 0.5) * 14; y += Math.sin(ang) * 18 + (r() - 0.5) * 14; g.lineTo(x, y); }
      g.stroke();
    }
    g.restore();
  }
  return { map: tex(c), size };
}

/** Normal map from the luminance of a texture canvas (grout lines, plank joints, grain) – PROMPT-2 phase B. */
export function normalFromCanvas(src: HTMLCanvasElement, strength = 1, maxSize = 512) {
  const s = Math.min(1, maxSize / Math.max(src.width, src.height));
  const w = Math.max(4, Math.round(src.width * s)), h = Math.max(4, Math.round(src.height * s));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!; g.drawImage(src, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) L[i] = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255;
  const out = g.createImageData(w, h);
  const at = (x: number, y: number) => L[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength * (w / 256), dy = (at(x, y + 1) - at(x, y - 1)) * strength * (h / 256);
    const n = 1 / Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    out.data[i] = (-dx * n * 0.5 + 0.5) * 255; out.data[i + 1] = (dy * n * 0.5 + 0.5) * 255; out.data[i + 2] = (n * 0.5 + 0.5) * 255; out.data[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  return tex(c, false);
}

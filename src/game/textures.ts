import * as THREE from 'three';

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createStarSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = createCanvas(size);
  const c = size / 2;

  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.14, 'rgba(255, 252, 240, 0.92)');
  grad.addColorStop(0.36, 'rgba(200, 225, 255, 0.34)');
  grad.addColorStop(0.7, 'rgba(130, 175, 255, 0.08)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createFlareSpriteTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);
  const c = size / 2;

  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0.0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.1, 'rgba(255,245,220,0.85)');
  grad.addColorStop(0.3, 'rgba(255,210,150,0.28)');
  grad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle cross diffraction spikes
  ctx.save();
  ctx.translate(c, c);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 2; i++) {
    ctx.rotate(Math.PI / 2);
    const spike = ctx.createLinearGradient(-c, 0, c, 0);
    spike.addColorStop(0, 'rgba(255,255,255,0)');
    spike.addColorStop(0.42, 'rgba(255,245,225,0.18)');
    spike.addColorStop(0.5, 'rgba(255,255,255,0.72)');
    spike.addColorStop(0.58, 'rgba(255,245,225,0.18)');
    spike.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = spike;
    ctx.fillRect(-c, -2.5, size, 5);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNebulaTexture(seed = 1): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);
  const c = size / 2;

  let s = seed * 9301 + 49297;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };

  for (let i = 0; i < 18; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = rand() * size * 0.24;
    const x = c + Math.cos(angle) * dist;
    const y = c + Math.sin(angle) * dist;
    const r = size * (0.18 + rand() * 0.28);
    const alpha = 0.09 + rand() * 0.14;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    g.addColorStop(0.5, `rgba(235, 240, 255, ${alpha * 0.42})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlanetTexture(colorA: string, colorB: string): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const cA = new THREE.Color(colorA);
  const cB = new THREE.Color(colorB);
  const mixed = new THREE.Color();

  // Horizontal atmospheric bands
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const wave =
      Math.sin(v * Math.PI * 10) * 0.35 +
      Math.sin(v * Math.PI * 23 + 1.2) * 0.2 +
      Math.cos(v * Math.PI * 6) * 0.15;
    const t = THREE.MathUtils.clamp(0.5 + wave, 0, 1);
    mixed.copy(cB).lerp(cA, t);
    ctx.fillStyle = `#${mixed.getHexString()}`;
    ctx.fillRect(0, y, w, 1);
  }

  // Soft swirling storm ovals
  for (let i = 0; i < 24; i++) {
    const x = Math.random() * w;
    const y = (0.14 + Math.random() * 0.72) * h;
    const rx = 24 + Math.random() * 68;
    const ry = 3 + Math.random() * 9;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,248,230,0.09)' : 'rgba(10,12,24,0.12)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle highlight bands
  for (let i = 0; i < 12; i++) {
    const y = Math.random() * h;
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(0, y, w, 1 + Math.random() * 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRingTexture(colorHex: string): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  const col = new THREE.Color(colorHex);
  const r = Math.round(col.r * 255);
  const g = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);

  for (let x = 0; x < size; x++) {
    const t = x / size;
    const edgeFade = Math.sin(t * Math.PI);
    const band =
      0.55 +
      0.3 * Math.sin(t * 90) +
      0.22 * Math.cos(t * 210 + 0.8) +
      0.15 * Math.sin(t * 42);
    const gap = t > 0.56 && t < 0.62 ? 0.14 : 1.0; // Cassini-style division
    const alpha = THREE.MathUtils.clamp(edgeFade * band * gap * 0.72, 0, 0.82);
    ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
    ctx.fillRect(x, 0, 1, 32);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createScaleBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);
  ctx.fillStyle = '#404040';
  ctx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 10;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let r = -1; r <= rows; r++) {
    for (let c = -1; c <= cols; c++) {
      const offsetX = r % 2 === 0 ? 0 : cellW * 0.5;
      const x = c * cellW + offsetX + cellW * 0.5;
      const y = r * cellH + cellH * 0.5;
      const rad = cellW * 0.62;
      const grad = ctx.createRadialGradient(x, y - 3, 2, x, y, rad);
      grad.addColorStop(0, '#f2f2f2');
      grad.addColorStop(0.68, '#9a9a9a');
      grad.addColorStop(1, '#262626');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

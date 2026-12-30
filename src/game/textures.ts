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

export interface ScaleTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * High-detail procedural overlapping diamond scale maps.
 * U wraps around the snake circumference (0.5 = dorsal spine, 0/1 = ventral belly),
 * V runs longitudinally along the body length.
 */
export function createRealisticScaleTextures(opts: {
  isJungle: boolean;
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
  bellyHex: string;
  patternHex: string;
}): ScaleTextureSet {
  const size = 512;
  const [albedoC, aCtx] = createCanvas(size);
  const [bumpC, bCtx] = createCanvas(size);
  const [roughC, rCtx] = createCanvas(size);

  const cPrimary = new THREE.Color(opts.primaryHex);
  const cSecondary = new THREE.Color(opts.secondaryHex);
  const cAccent = new THREE.Color(opts.accentHex);
  const cBelly = new THREE.Color(opts.bellyHex);
  const cPattern = new THREE.Color(opts.patternHex);
  const tmp = new THREE.Color();

  // 1. Base coat gradient around circumference (belly at U=0/1, rich dorsal at U=0.5)
  for (let x = 0; x < size; x++) {
    const u = x / size;
    const dorsal = Math.pow(Math.sin(u * Math.PI), 0.72); // 0 belly -> 1 spine
    tmp.copy(cBelly).lerp(cPrimary, THREE.MathUtils.smoothstep(dorsal, 0.14, 0.56));
    if (dorsal > 0.75) {
      tmp.lerp(cSecondary, (dorsal - 0.75) * 0.9);
    }
    aCtx.fillStyle = `#${tmp.getHexString()}`;
    aCtx.fillRect(x, 0, 1, size);
  }

  // 2. Organic saddle/diamond markings along V (classic emerald tree boa / python pattern!)
  if (opts.isJungle) {
    const saddleCount = 4;
    for (let s = 0; s < saddleCount; s++) {
      const cy = ((s + 0.5) / saddleCount) * size;
      const cx = size * 0.5;
      const rx = size * 0.24;
      const ry = size * 0.088;

      // Dark outer diamond saddle
      aCtx.save();
      aCtx.translate(cx, cy);
      aCtx.beginPath();
      aCtx.moveTo(0, -ry * 1.15);
      aCtx.quadraticCurveTo(rx * 0.85, -ry * 0.25, rx * 1.1, 0);
      aCtx.quadraticCurveTo(rx * 0.85, ry * 0.25, 0, ry * 1.15);
      aCtx.quadraticCurveTo(-rx * 0.85, ry * 0.25, -rx * 1.1, 0);
      aCtx.quadraticCurveTo(-rx * 0.85, -ry * 0.25, 0, -ry * 1.15);
      aCtx.closePath();
      aCtx.fillStyle = `rgba(${Math.round(cPattern.r * 255)},${Math.round(cPattern.g * 255)},${Math.round(cPattern.b * 255)},0.68)`;
      aCtx.fill();

      // Warm cream/gold inner chevron highlight (emerald tree boa white/yellow dorsal ticks)
      aCtx.beginPath();
      aCtx.moveTo(-rx * 0.52, -ry * 0.1);
      aCtx.quadraticCurveTo(0, -ry * 0.45, rx * 0.52, -ry * 0.1);
      aCtx.quadraticCurveTo(0, ry * 0.36, -rx * 0.52, -ry * 0.1);
      aCtx.closePath();
      aCtx.fillStyle = `rgba(${Math.round(cAccent.r * 255)},${Math.round(cAccent.g * 255)},${Math.round(cAccent.b * 255)},0.58)`;
      aCtx.fill();
      aCtx.restore();

      // Side blotches (flanks)
      [0.24, 0.76].forEach((fx) => {
        const bx = size * fx;
        const by = (cy + size / (saddleCount * 2)) % size;
        const g = aCtx.createRadialGradient(bx, by, 4, bx, by, size * 0.085);
        g.addColorStop(0, `rgba(${Math.round(cPattern.r * 255)},${Math.round(cPattern.g * 255)},${Math.round(cPattern.b * 255)},0.46)`);
        g.addColorStop(0.55, `rgba(${Math.round(cSecondary.r * 255)},${Math.round(cSecondary.g * 255)},${Math.round(cSecondary.b * 255)},0.25)`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        aCtx.fillStyle = g;
        aCtx.beginPath();
        aCtx.arc(bx, by, size * 0.085, 0, Math.PI * 2);
        aCtx.fill();
      });
    }
  } else {
    // Space iridescent diamond chevrons
    for (let s = 0; s < 5; s++) {
      const cy = ((s + 0.5) / 5) * size;
      aCtx.save();
      aCtx.translate(size * 0.5, cy);
      aCtx.beginPath();
      aCtx.moveTo(0, -34);
      aCtx.lineTo(118, 0);
      aCtx.lineTo(0, 34);
      aCtx.lineTo(-118, 0);
      aCtx.closePath();
      aCtx.fillStyle = `rgba(${Math.round(cPattern.r * 255)},${Math.round(cPattern.g * 255)},${Math.round(cPattern.b * 255)},0.52)`;
      aCtx.fill();
      aCtx.lineWidth = 4;
      aCtx.strokeStyle = `rgba(${Math.round(cAccent.r * 255)},${Math.round(cAccent.g * 255)},${Math.round(cAccent.b * 255)},0.45)`;
      aCtx.stroke();
      aCtx.restore();
    }
  }

  // 3. Overlapping dorsal/lateral diamond scales + wide ventral belly scutes
  bCtx.fillStyle = '#242424';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = opts.isJungle ? '#6b6b6b' : '#3d3d3d';
  rCtx.fillRect(0, 0, size, size);

  const cols = 18;
  const rows = 24;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let r = -1; r <= rows; r++) {
    for (let c = -1; c <= cols; c++) {
      const offsetX = r % 2 === 0 ? 0 : cellW * 0.5;
      const x = c * cellW + offsetX + cellW * 0.5;
      const y = r * cellH + cellH * 0.5;
      const u = THREE.MathUtils.clamp(x / size, 0, 1);
      const isBelly = u < 0.14 || u > 0.86;
      if (isBelly) continue;

      const sw = cellW * 0.56;
      const sh = cellH * 0.68;

      // Subtle shade per scale rim for crisp tactile 3D relief
      aCtx.save();
      aCtx.translate(x, y);
      aCtx.beginPath();
      aCtx.moveTo(0, -sh);
      aCtx.quadraticCurveTo(sw * 0.95, -sh * 0.1, 0, sh);
      aCtx.quadraticCurveTo(-sw * 0.95, -sh * 0.1, 0, -sh);
      aCtx.closePath();
      const rimShade = ((r * 7 + c * 13) & 3) * 0.03;
      aCtx.strokeStyle = `rgba(0,0,0,${0.26 + rimShade})`;
      aCtx.lineWidth = 1.6;
      aCtx.stroke();

      // Tiny glossy dorsal keel highlight down the center of each scale
      const hGrad = aCtx.createLinearGradient(0, -sh * 0.65, 0, sh * 0.65);
      hGrad.addColorStop(0, 'rgba(255,255,255,0.0)');
      hGrad.addColorStop(0.35, opts.isJungle ? 'rgba(245,255,220,0.16)' : 'rgba(220,250,255,0.22)');
      hGrad.addColorStop(1, 'rgba(0,0,0,0.14)');
      aCtx.fillStyle = hGrad;
      aCtx.fill();
      aCtx.restore();

      // Bump heightmap
      bCtx.save();
      bCtx.translate(x, y);
      const bg = bCtx.createRadialGradient(0, -sh * 0.18, 1, 0, 0, Math.max(sw, sh));
      bg.addColorStop(0, '#f5f5f5');
      bg.addColorStop(0.55, '#a8a8a8');
      bg.addColorStop(1, '#1a1a1a');
      bCtx.fillStyle = bg;
      bCtx.beginPath();
      bCtx.moveTo(0, -sh);
      bCtx.quadraticCurveTo(sw * 0.95, -sh * 0.1, 0, sh);
      bCtx.quadraticCurveTo(-sw * 0.95, -sh * 0.1, 0, -sh);
      bCtx.closePath();
      bCtx.fill();
      // Subtle longitudinal keel ridge
      bCtx.strokeStyle = 'rgba(255,255,255,0.45)';
      bCtx.lineWidth = 1.2;
      bCtx.beginPath();
      bCtx.moveTo(0, -sh * 0.65);
      bCtx.lineTo(0, sh * 0.55);
      bCtx.stroke();
      bCtx.restore();

      // Roughness: centers smoother (glossier), grooves rougher
      rCtx.save();
      rCtx.translate(x, y);
      const rg = rCtx.createRadialGradient(0, -sh * 0.15, 1, 0, 0, Math.max(sw, sh));
      rg.addColorStop(0, opts.isJungle ? '#484848' : '#222222');
      rg.addColorStop(0.75, opts.isJungle ? '#7c7c7c' : '#4a4a4a');
      rg.addColorStop(1, '#b8b8b8');
      rCtx.fillStyle = rg;
      rCtx.beginPath();
      rCtx.moveTo(0, -sh);
      rCtx.quadraticCurveTo(sw * 0.95, -sh * 0.1, 0, sh);
      rCtx.quadraticCurveTo(-sw * 0.95, -sh * 0.1, 0, -sh);
      rCtx.closePath();
      rCtx.fill();
      rCtx.restore();
    }
  }

  // 4. Broad horizontal ventral scutes along the belly (U edges)
  const scuteRows = 16;
  const scuteH = size / scuteRows;
  for (let r = 0; r < scuteRows; r++) {
    const y = r * scuteH;
    const drawScute = (x: number, w: number) => {
      aCtx.fillStyle = 'rgba(0,0,0,0.18)';
      aCtx.fillRect(x, y + scuteH - 2.5, w, 2.5);
      aCtx.fillStyle = 'rgba(255,250,220,0.08)';
      aCtx.fillRect(x, y + 2, w, 3);
      bCtx.fillStyle = '#d4d4d4';
      bCtx.fillRect(x, y + 2, w, scuteH - 5);
      bCtx.fillStyle = '#222222';
      bCtx.fillRect(x, y + scuteH - 3, w, 3);
      rCtx.fillStyle = '#5c5c5c';
      rCtx.fillRect(x, y + 2, w, scuteH - 4);
    };
    drawScute(0, size * 0.14);
    drawScute(size * 0.86, size * 0.14);
  }

  const map = new THREE.CanvasTexture(albedoC);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap, roughnessMap };
}

/** Realistic golden-amber reptile eye with vertical cat/viper slit pupil & catchlight. */
export function createReptileEyeTexture(irisHex = '#e6b835', isJungle = true): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);
  const c = size / 2;

  const iris = new THREE.Color(irisHex);
  const grad = ctx.createRadialGradient(c, c, size * 0.08, c, c, size * 0.48);
  grad.addColorStop(0.0, `#${iris.clone().offsetHSL(0, 0.1, 0.18).getHexString()}`);
  grad.addColorStop(0.55, irisHex);
  grad.addColorStop(0.85, `#${iris.clone().multiplyScalar(0.35).getHexString()}`);
  grad.addColorStop(1.0, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle iris striations
  ctx.save();
  ctx.translate(c, c);
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,245,190,0.18)' : 'rgba(20,10,0,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * size * 0.16, Math.sin(a) * size * 0.16);
    ctx.lineTo(Math.cos(a) * size * 0.42, Math.sin(a) * size * 0.42);
    ctx.stroke();
  }

  // Sharp vertical viper/boa slit pupil
  ctx.fillStyle = '#050507';
  ctx.beginPath();
  ctx.ellipse(0, 0, size * (isJungle ? 0.075 : 0.11), size * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp wet specular catchlight
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.ellipse(-size * 0.12, -size * 0.15, size * 0.065, size * 0.042, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.arc(size * 0.14, size * 0.16, size * 0.025, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft directional animal fur texture + bump map for Pippin & the mouse crew. */
export function createFurTextures(baseHex: string): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const [albedoC, aCtx] = createCanvas(size);
  const [bumpC, bCtx] = createCanvas(size);
  const base = new THREE.Color(baseHex);
  const light = base.clone().offsetHSL(0, -0.04, 0.12);
  const dark = base.clone().multiplyScalar(0.76);

  aCtx.fillStyle = baseHex;
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  let s = 1337;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };

  for (let i = 0; i < 1600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 8 + rand() * 14;
    const ang = Math.PI * 0.5 + (rand() - 0.5) * 0.42;
    const col = i % 3 === 0 ? light : i % 3 === 1 ? dark : base;
    aCtx.strokeStyle = `rgba(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)},0.48)`;
    aCtx.lineWidth = 1.1 + rand() * 1.1;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    aCtx.stroke();

    const bv = Math.round(90 + rand() * 150);
    bCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.lineWidth = 1.2;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(albedoC);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);

  return { map, bumpMap };
}

/** Furrowed tropical bark albedo + bump textures. */
export function createBarkTexture(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const [aCanvas, aCtx] = createCanvas(size);
  const [bCanvas, bCtx] = createCanvas(size);

  aCtx.fillStyle = '#473626';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#606060';
  bCtx.fillRect(0, 0, size, size);

  let s = 4201;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };

  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const w = 3 + rand() * 8;
    const tone = rand();
    if (tone < 0.16) {
      aCtx.fillStyle = 'rgba(54, 96, 48, 0.34)'; // moss streak
    } else if (tone < 0.55) {
      aCtx.fillStyle = 'rgba(34, 24, 16, 0.55)';
    } else {
      aCtx.fillStyle = 'rgba(108, 84, 58, 0.4)';
    }
    aCtx.fillRect(x, 0, w, size);

    const bv = tone < 0.5 ? 40 : 195;
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.55)`;
    bCtx.fillRect(x, 0, w, size);
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 4);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 4);

  return { map, bumpMap };
}

/** Dappled mossy rainforest floor texture. */
export function createMossGroundTexture(colorA: string, colorB: string): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = createCanvas(size);
  ctx.fillStyle = colorA;
  ctx.fillRect(0, 0, size, size);

  const cA = new THREE.Color(colorA);
  const cB = new THREE.Color(colorB);

  let s = 7719;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };

  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 10 + rand() * 34;
    const useB = rand() < 0.38;
    const col = useB ? cB : cA.clone().offsetHSL((rand() - 0.5) * 0.04, 0.08, (rand() - 0.4) * 0.14);
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, `rgba(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)},0.58)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Carved mossy ancient stone texture for jungle ruins & temple portal. */
export function createStoneTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);
  ctx.fillStyle = '#6f6c5c';
  ctx.fillRect(0, 0, size, size);

  // Carved ashlar stone blocks
  const rows = 4;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const offset = r % 2 === 0 ? 0 : size * 0.25;
    for (let c = -1; c < 3; c++) {
      const x = c * (size * 0.5) + offset;
      const shade = 92 + ((r * 17 + c * 31) & 31);
      ctx.fillStyle = `rgb(${shade}, ${shade - 4}, ${shade - 16})`;
      ctx.fillRect(x + 2, y + 2, size * 0.5 - 4, rowH - 4);
      ctx.strokeStyle = 'rgba(28,26,20,0.65)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 1, y + 1, size * 0.5 - 2, rowH - 2);
    }
  }

  // Soft moss creepers over joints
  let s = 3091;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 6 + rand() * 20;
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, 'rgba(56, 112, 48, 0.55)');
    g.addColorStop(1, 'rgba(56, 112, 48, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Shimmering river current texture (scrolled in U/V). */
export function createWaterTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);
  ctx.fillStyle = '#1f7a82';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 72; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 34 + Math.random() * 58;
    const width = 2 + Math.random() * 3;
    const drawStreak = (oy: number) => {
      const g = ctx.createLinearGradient(x, oy, x, oy + len);
      g.addColorStop(0, 'rgba(200,255,250,0)');
      g.addColorStop(0.5, 'rgba(205,255,250,0.32)');
      g.addColorStop(1, 'rgba(200,255,250,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x, oy);
      ctx.bezierCurveTo(x - 10, oy + len * 0.35, x + 10, oy + len * 0.65, x, oy + len);
      ctx.stroke();
    };
    drawStreak(y);
    if (y + len > size) drawStreak(y - size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft volumetric diagonal sunbeam / god-ray gradient. */
export function createSunRayTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const vg = ctx.createLinearGradient(0, 0, 0, h);
  vg.addColorStop(0.0, 'rgba(255, 250, 210, 0)');
  vg.addColorStop(0.22, 'rgba(255, 248, 200, 0.34)');
  vg.addColorStop(0.7, 'rgba(255, 238, 175, 0.14)');
  vg.addColorStop(1.0, 'rgba(255, 230, 150, 0)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);

  // Soft lateral falloff mask
  ctx.globalCompositeOperation = 'destination-in';
  const hg = ctx.createLinearGradient(0, 0, w, 0);
  hg.addColorStop(0.0, 'rgba(255,255,255,0)');
  hg.addColorStop(0.32, 'rgba(255,255,255,0.9)');
  hg.addColorStop(0.5, 'rgba(255,255,255,1)');
  hg.addColorStop(0.68, 'rgba(255,255,255,0.9)');
  hg.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

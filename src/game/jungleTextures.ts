import * as THREE from 'three';

export interface JungleTexturePack {
  leafCluster: THREE.CanvasTexture;
  palmFrond: THREE.CanvasTexture;
  fernFrond: THREE.CanvasTexture;
  reedClump: THREE.CanvasTexture;
  spanishMoss: THREE.CanvasTexture;
  mist: THREE.CanvasTexture;
  waterfall: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for jungle textures');
  }
  return [canvas, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function drawPointedLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  width: number,
  angle: number,
  colorA: string,
  colorB: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const grad = ctx.createLinearGradient(0, 0, len, 0);
  grad.addColorStop(0, colorA);
  grad.addColorStop(1, colorB);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.42, -width, len, 0);
  ctx.quadraticCurveTo(len * 0.42, width, 0, 0);
  ctx.fill();

  ctx.strokeStyle = 'rgba(20, 48, 16, 0.35)';
  ctx.lineWidth = Math.max(0.8, width * 0.09);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(len * 0.9, 0);
  ctx.stroke();
  ctx.restore();
}

function createLeafClusterTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = seededRand(4201);
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;

  // Inner shaded twigs
  ctx.strokeStyle = '#3a3022';
  ctx.lineWidth = 4;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rand() * 0.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * 68, cy + Math.sin(a) * 68);
    ctx.stroke();
  }

  // Deep AO interior leaves first
  for (let i = 0; i < 48; i++) {
    const r = 10 + rand() * 68;
    const a = rand() * Math.PI * 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    const dir = a + (rand() - 0.5) * 1.1;
    const shade = Math.floor(rand() * 22);
    drawPointedLeaf(
      ctx,
      x,
      y,
      30 + rand() * 28,
      10 + rand() * 9,
      dir,
      `rgb(${26 + shade}, ${66 + shade}, ${28 + Math.floor(shade * 0.4)})`,
      `rgb(${48 + shade}, ${112 + shade}, ${38 + Math.floor(shade * 0.4)})`
    );
  }

  // Sunlit outer tips for lush lacy silhouette
  for (let i = 0; i < 38; i++) {
    const r = 34 + rand() * 58;
    const a = rand() * Math.PI * 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    const dir = a + (rand() - 0.5) * 0.9;
    const shade = Math.floor(rand() * 26);
    drawPointedLeaf(
      ctx,
      x,
      y,
      28 + rand() * 28,
      9 + rand() * 8,
      dir,
      `rgb(${52 + shade}, ${118 + shade}, ${38 + Math.floor(shade * 0.4)})`,
      `rgb(${102 + shade}, ${166 + shade}, ${58 + Math.floor(shade * 0.35)})`
    );
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPalmFrondTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  // Central rachis stem running bottom -> top
  ctx.strokeStyle = '#3d6328';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h);
  ctx.lineTo(w * 0.5, 10);
  ctx.stroke();

  const pairs = 20;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const y = h - 18 - t * (h - 32);
    const env = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const len = 24 + env * 94;
    const droop = 0.25 + (1 - t) * 0.45;
    const width = 6 + env * 5;
    const c1 = t < 0.35 ? '#265c28' : '#337530';
    const c2 = t < 0.45 ? '#4c9436' : '#73b842';
    drawPointedLeaf(ctx, w * 0.5, y, len, width, -droop, c1, c2);
    drawPointedLeaf(ctx, w * 0.5, y, len, width, Math.PI + droop, c1, c2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFernFrondTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = '#2d5c24';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h);
  ctx.lineTo(w * 0.5, 12);
  ctx.stroke();

  const pairs = 15;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const y = h - 20 - t * (h - 38);
    const env = Math.sin(Math.pow(t, 0.65) * Math.PI);
    const len = 18 + env * 84;
    const angle = -0.35 - t * 0.28;
    const width = 8 + env * 6;
    drawPointedLeaf(ctx, w * 0.5, y, len, width, angle, '#235924', '#65ad3e');
    drawPointedLeaf(ctx, w * 0.5, y, len, width, Math.PI - angle, '#235924', '#65ad3e');
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createReedClumpTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const rand = seededRand(8123);
  ctx.clearRect(0, 0, w, h);

  for (let i = 0; i < 18; i++) {
    const bx = 18 + rand() * (w - 36);
    const topX = bx + (rand() - 0.5) * 44;
    const height = 110 + rand() * 135;
    const topY = h - height;
    const grad = ctx.createLinearGradient(bx, h, topX, topY);
    grad.addColorStop(0, '#2a3d1c');
    grad.addColorStop(0.55, '#4b732c');
    grad.addColorStop(1, '#9ca84c');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3 + rand() * 4;
    ctx.beginPath();
    ctx.moveTo(bx, h);
    ctx.quadraticCurveTo((bx + topX) * 0.5 + (rand() - 0.5) * 14, h - height * 0.5, topX, topY);
    ctx.stroke();

    if (i % 5 === 0) {
      ctx.fillStyle = '#5c3c24';
      ctx.beginPath();
      ctx.ellipse(topX, topY + 14, 4.5, 13, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSpanishMossTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const rand = seededRand(5519);
  ctx.clearRect(0, 0, w, h);

  for (let i = 0; i < 36; i++) {
    const x = 10 + rand() * (w - 20);
    const len = 70 + rand() * 180;
    const grad = ctx.createLinearGradient(x, 0, x, len);
    grad.addColorStop(0, 'rgba(98, 122, 86, 0.92)');
    grad.addColorStop(0.65, 'rgba(130, 148, 108, 0.85)');
    grad.addColorStop(1, 'rgba(155, 168, 126, 0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.5 + rand() * 4;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 16; y <= len; y += 22) {
      ctx.lineTo(x + (rand() - 0.5) * 14, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMistTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = seededRand(7741);
  ctx.clearRect(0, 0, size, size);

  for (let i = 0; i < 20; i++) {
    const x = size * (0.28 + rand() * 0.44);
    const y = size * (0.28 + rand() * 0.44);
    const r = size * (0.18 + rand() * 0.24);
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(235, 248, 240, 0.16)');
    grad.addColorStop(0.55, 'rgba(210, 236, 224, 0.07)');
    grad.addColorStop(1, 'rgba(210, 236, 224, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWaterfallTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const rand = seededRand(3311);
  ctx.clearRect(0, 0, w, h);

  const bg = ctx.createLinearGradient(0, 0, w, 0);
  bg.addColorStop(0, 'rgba(130, 215, 218, 0)');
  bg.addColorStop(0.18, 'rgba(180, 238, 240, 0.52)');
  bg.addColorStop(0.5, 'rgba(230, 252, 255, 0.78)');
  bg.addColorStop(0.82, 'rgba(180, 238, 240, 0.52)');
  bg.addColorStop(1, 'rgba(130, 215, 218, 0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 85; i++) {
    const x = 16 + rand() * (w - 32);
    const y = rand() * h;
    const len = 42 + rand() * 88;
    const width = 2 + rand() * 6;
    const draw = (oy: number) => {
      const g = ctx.createLinearGradient(x, oy, x, oy + len);
      g.addColorStop(0, 'rgba(255, 255, 255, 0)');
      g.addColorStop(0.45, 'rgba(248, 255, 255, 0.72)');
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, oy, width, len);
    };
    draw(y);
    if (y + len > h) draw(y - h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createJungleTexturePack(): JungleTexturePack {
  const leafCluster = createLeafClusterTexture();
  const palmFrond = createPalmFrondTexture();
  const fernFrond = createFernFrondTexture();
  const reedClump = createReedClumpTexture();
  const spanishMoss = createSpanishMossTexture();
  const mist = createMistTexture();
  const waterfall = createWaterfallTexture();

  return {
    leafCluster,
    palmFrond,
    fernFrond,
    reedClump,
    spanishMoss,
    mist,
    waterfall,
    dispose: () => {
      leafCluster.dispose();
      palmFrond.dispose();
      fernFrond.dispose();
      reedClump.dispose();
      spanishMoss.dispose();
      mist.dispose();
      waterfall.dispose();
    },
  };
}

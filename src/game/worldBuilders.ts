import * as THREE from 'three';
import { GalaxyTheme, MouseEmote, PowerupKind } from './types';
import {
  createFlareSpriteTexture,
  createNebulaTexture,
  createPlanetTexture,
  createRingTexture,
  createScaleBumpTexture,
} from './textures';

/* -------------------- SHARED GLSL NOISE HELPERS -------------------- */
const GLSL_NOISE = /* glsl */ `
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 5; i++) {
      v += amp * noise2(p);
      p = rot * p * 2.05;
      amp *= 0.5;
    }
    return v;
  }
`;

/* -------------------- MILKY WAY SKY DOME -------------------- */
export interface SkyDomeHandle {
  mesh: THREE.Mesh;
  update: (time: number) => void;
  dispose: () => void;
}

export function buildMilkyWayDome(theme: GalaxyTheme): SkyDomeHandle {
  const geo = new THREE.SphereGeometry(950, 48, 32);
  const uniforms = {
    uTime: { value: 0 },
    uBg: { value: new THREE.Color(theme.bgHex) },
    uNebulaA: { value: new THREE.Color(theme.nebulaA) },
    uNebulaB: { value: new THREE.Color(theme.nebulaB) },
    uNebulaC: { value: new THREE.Color(theme.nebulaC) },
    uCore: { value: new THREE.Color(theme.coreColor) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uBg;
      uniform vec3 uNebulaA;
      uniform vec3 uNebulaB;
      uniform vec3 uNebulaC;
      uniform vec3 uCore;
      varying vec3 vDir;
      ${GLSL_NOISE}

      void main() {
        // Tilt the galactic equator dramatically across the sky
        vec3 d = vDir;
        float tilt = 0.48;
        float ct = cos(tilt), st = sin(tilt);
        vec3 g = vec3(d.x, d.y * ct - d.z * st, d.y * st + d.z * ct);

        float lat = g.y;

        // Main galactic plane glow band (continuous 3D coords — zero atan seam!)
        float band = exp(-abs(lat) * 4.6);
        float wideBand = exp(-abs(lat) * 1.9);

        vec2 uv1 = g.xz * 2.1 + vec2(g.y * 1.6, uTime * 0.003);
        vec2 uv2 = g.xy * 3.4 - vec2(g.z * 2.2, uTime * 0.002);
        float n1 = fbm(uv1);
        float n2 = fbm(uv2 + n1 * 0.65);

        // Dark interstellar dust rift cutting gently through the Milky Way band
        float rift = smoothstep(0.38, 0.72, fbm(g.xz * 4.2 + g.xy * 2.1 + n1));
        float dustMask = 1.0 - rift * exp(-abs(lat) * 7.5) * 0.65;

        // Subtle warm galactic center glow
        float centerDir = pow(max(0.0, dot(g, normalize(vec3(0.35, -0.08, -0.93)))), 5.0);
        float coreBulge = centerDir * exp(-abs(lat) * 2.8);

        vec3 col = uBg;
        col += uNebulaB * wideBand * n1 * 0.28;
        col += uNebulaA * band * n2 * 0.3 * dustMask;
        col += uNebulaC * wideBand * smoothstep(0.48, 0.88, n1 * n2 * 1.9) * 0.26;
        col += mix(uNebulaA, uCore, 0.45) * coreBulge * (0.28 + 0.2 * n1) * dustMask;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  return {
    mesh,
    update: (time: number) => {
      uniforms.uTime.value = time;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

/* -------------------- SPIRAL GALAXY WITH NEBULA DISK & TWINKLING STARS -------------------- */
export interface SpiralGalaxyHandle {
  group: THREE.Group;
  points: THREE.Points;
  diskMesh: THREE.Mesh;
  coreSprite: THREE.Sprite;
  update: (time: number, dt: number) => void;
  dispose: () => void;
}

export function buildSpiralGalaxy(
  starTexture: THREE.Texture,
  theme: GalaxyTheme,
  opts: {
    count: number;
    radius: number;
    arms: number;
    spin: number;
    randomness: number;
    verticalSpread: number;
    includeAccretionCore?: boolean;
  }
): SpiralGalaxyHandle {
  const group = new THREE.Group();

  // 1. Swirling GLSL Spiral Nebula Dust Disk
  const diskUniforms = {
    uTime: { value: 0 },
    uCore: { value: new THREE.Color(theme.coreColor) },
    uInner: { value: new THREE.Color(theme.armInnerColor) },
    uOuter: { value: new THREE.Color(theme.armOuterColor) },
    uAccent: { value: new THREE.Color(theme.nebulaC) },
    uArms: { value: opts.arms },
    uSpin: { value: opts.spin },
  };
  const diskGeo = new THREE.PlaneGeometry(opts.radius * 2.15, opts.radius * 2.15, 1, 1);
  diskGeo.rotateX(-Math.PI / 2);

  const diskMat = new THREE.ShaderMaterial({
    uniforms: diskUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCore;
      uniform vec3 uInner;
      uniform vec3 uOuter;
      uniform vec3 uAccent;
      uniform float uArms;
      uniform float uSpin;
      varying vec2 vUv;
      ${GLSL_NOISE}

      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;

        float angle = atan(vUv.y, vUv.x);
        float twist = angle + r * uSpin - uTime * 0.035;
        float n = fbm(vec2(cos(twist) * 2.6, sin(twist) * 2.6) + r * 3.8);
        float nFine = fbm(vUv * 6.5 + vec2(uTime * 0.015));

        float armWave = cos(twist * uArms + n * 1.45) * 0.5 + 0.5;
        float arms = pow(armWave, 2.2);
        float core = exp(-r * r * 18.0);
        float halo = exp(-r * 2.8);
        float edgeFade = smoothstep(1.0, 0.35, r);

        vec3 col = mix(uOuter, uInner, smoothstep(0.88, 0.14, r));
        col = mix(col, uAccent, smoothstep(0.55, 0.92, nFine) * 0.42 * (1.0 - core));
        col = mix(col, uCore, core * 0.58);

        float alpha = (arms * halo * (0.24 + n * 0.24) + core * 0.22 + halo * 0.05) * edgeFade;
        gl_FragColor = vec4(col * (0.58 + nFine * 0.28), clamp(alpha * 0.46, 0.0, 0.38));
      }
    `,
  });
  const diskMesh = new THREE.Mesh(diskGeo, diskMat);
  group.add(diskMesh);

  // 2. High-density twinkling custom-shader stars along spiral arms
  const positions = new Float32Array(opts.count * 3);
  const colors = new Float32Array(opts.count * 3);
  const sizes = new Float32Array(opts.count);
  const phases = new Float32Array(opts.count);

  const cCore = new THREE.Color(theme.coreColor);
  const cInner = new THREE.Color(theme.armInnerColor);
  const cOuter = new THREE.Color(theme.armOuterColor);
  const cPink = new THREE.Color(theme.nebulaC);
  const cBlue = new THREE.Color('#c8e8ff');
  const tmp = new THREE.Color();

  for (let i = 0; i < opts.count; i++) {
    const i3 = i * 3;
    const isCore = i < opts.count * 0.18;
    const r = isCore
      ? Math.pow(Math.random(), 2.2) * opts.radius * 0.22
      : Math.pow(Math.random(), 1.15) * opts.radius;
    const armIndex = i % opts.arms;
    const branchAngle = (armIndex / opts.arms) * Math.PI * 2;
    const spinAngle = (r / opts.radius) * opts.spin;

    const spreadFactor = (0.14 + (r / opts.radius) * 0.86) * opts.randomness;
    const rx = Math.pow(Math.random(), 2.3) * (Math.random() < 0.5 ? 1 : -1) * spreadFactor * opts.radius * 0.22;
    const ry =
      Math.pow(Math.random(), 2.8) *
      (Math.random() < 0.5 ? 1 : -1) *
      opts.verticalSpread *
      (isCore ? 1.5 : 1.0 - (r / opts.radius) * 0.65);
    const rz = Math.pow(Math.random(), 2.3) * (Math.random() < 0.5 ? 1 : -1) * spreadFactor * opts.radius * 0.22;

    positions[i3] = Math.cos(branchAngle + spinAngle) * r + rx;
    positions[i3 + 1] = ry;
    positions[i3 + 2] = Math.sin(branchAngle + spinAngle) * r + rz;

    const t = r / opts.radius;
    if (t < 0.2) {
      tmp.copy(cCore).lerp(cInner, t / 0.2);
    } else {
      tmp.copy(cInner).lerp(cOuter, (t - 0.2) / 0.8);
      if (Math.random() < 0.12) tmp.lerp(cPink, 0.55); // Star-forming H-II regions
      else if (Math.random() < 0.14) tmp.lerp(cBlue, 0.6); // Hot young OB stars
    }
    const brightness = 0.65 + Math.pow(Math.random(), 1.4) * 0.7;
    colors[i3] = Math.min(1, tmp.r * brightness);
    colors[i3 + 1] = Math.min(1, tmp.g * brightness);
    colors[i3 + 2] = Math.min(1, tmp.b * brightness);

    const isGiant = Math.random() < 0.045;
    sizes[i] = isGiant
      ? opts.radius * (0.015 + Math.random() * 0.01)
      : opts.radius * (0.0045 + Math.random() * 0.0075);
    phases[i] = Math.random() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const starUniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uMap: { value: starTexture },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: starUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      attribute vec3 color;
      varying vec3 vColor;
      varying float vTwinkle;
      uniform float uTime;
      uniform float uPixelRatio;
      void main() {
        vColor = color;
        vTwinkle = 0.72 + 0.28 * sin(uTime * 1.9 + aPhase);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(aSize * uPixelRatio * (190.0 / max(-mvPosition.z, 1.0)), 1.4, 7.5);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        // Pure procedural circular Gaussian star — zero square sprite edges!
        vec2 c = (gl_PointCoord - 0.5) * 2.0;
        float r2 = dot(c, c);
        if (r2 > 1.0) discard;
        float core = exp(-r2 * 6.5);
        float halo = exp(-r2 * 2.6) * 0.4;
        float intensity = (core + halo) * vTwinkle;
        gl_FragColor = vec4(vColor * intensity, clamp(intensity * 0.72, 0.0, 0.72));
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  group.add(points);

  // 3. Soft glowing galactic bulge core (kept restrained so foreground serpent pops)
  const coreMat = new THREE.SpriteMaterial({
    map: starTexture,
    color: theme.coreColor,
    transparent: true,
    opacity: opts.includeAccretionCore ? 0.22 : 0.26,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const coreSprite = new THREE.Sprite(coreMat);
  coreSprite.scale.set(opts.radius * 0.28, opts.radius * 0.28, 1);
  group.add(coreSprite);

  // Optional supermassive accretion ring & event horizon at heart of main galaxy
  let accretionMesh: THREE.Mesh | null = null;
  let bhMesh: THREE.Mesh | null = null;
  let lensRing: THREE.Mesh | null = null;
  if (opts.includeAccretionCore) {
    const bhGeo = new THREE.SphereGeometry(opts.radius * 0.024, 32, 24);
    const bhMat = new THREE.MeshBasicMaterial({ color: '#020205' });
    bhMesh = new THREE.Mesh(bhGeo, bhMat);
    group.add(bhMesh);

    const accGeo = new THREE.RingGeometry(opts.radius * 0.028, opts.radius * 0.088, 96);
    accGeo.rotateX(-Math.PI / 2);
    const accMat = new THREE.MeshBasicMaterial({
      color: theme.armInnerColor,
      transparent: true,
      opacity: 0.46,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    accretionMesh = new THREE.Mesh(accGeo, accMat);
    group.add(accretionMesh);

    // Subtle polar relativistic lensing ring
    const lensGeo = new THREE.TorusGeometry(opts.radius * 0.036, opts.radius * 0.0028, 16, 72);
    const lensMat = new THREE.MeshBasicMaterial({
      color: theme.coreColor,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    lensRing = new THREE.Mesh(lensGeo, lensMat);
    lensRing.rotation.x = Math.PI * 0.08;
    group.add(lensRing);
  }

  return {
    group,
    points,
    diskMesh,
    coreSprite,
    update: (time: number, dt: number) => {
      diskUniforms.uTime.value = time;
      starUniforms.uTime.value = time;
      points.rotation.y += dt * 0.014;
      diskMesh.rotation.y += dt * 0.01;
      if (accretionMesh) accretionMesh.rotation.y -= dt * 0.25;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
      diskGeo.dispose();
      diskMat.dispose();
      coreMat.dispose();
      if (bhMesh) {
        bhMesh.geometry.dispose();
        (bhMesh.material as THREE.Material).dispose();
      }
      if (accretionMesh) {
        accretionMesh.geometry.dispose();
        (accretionMesh.material as THREE.Material).dispose();
      }
      if (lensRing) {
        lensRing.geometry.dispose();
        (lensRing.material as THREE.Material).dispose();
      }
    },
  };
}

/* -------------------- DEEP STARFIELD & INTERSTELLAR DUST -------------------- */
export function buildDeepStarfield(starTexture: THREE.Texture, tintHex: string, count = 4200): THREE.Points {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const tint = new THREE.Color(tintHex);
  const warm = new THREE.Color('#ffdca8');
  const cool = new THREE.Color('#9fd0ff');
  const rose = new THREE.Color('#ffc4dc');
  const tmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const u = Math.random();
    const v = Math.random();
    const theta = u * 2 * Math.PI;
    const phi = Math.acos(2 * v - 1);
    const radius = 320 + Math.random() * 560;

    positions[i3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
    positions[i3 + 2] = radius * Math.cos(phi);

    const pick = Math.random();
    if (pick < 0.22) tmp.copy(warm);
    else if (pick < 0.46) tmp.copy(cool);
    else if (pick < 0.56) tmp.copy(rose);
    else tmp.copy(tint);

    const b = 0.42 + Math.pow(Math.random(), 2.2) * 0.78;
    colors[i3] = tmp.r * b;
    colors[i3 + 1] = tmp.g * b;
    colors[i3 + 2] = tmp.b * b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 2.35,
    sizeAttenuation: true,
    map: starTexture,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  return new THREE.Points(geo, mat);
}

export function buildAmbientDust(starTexture: THREE.Texture, theme: GalaxyTheme, count = 1200): THREE.Points {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const cA = new THREE.Color(theme.armInnerColor);
  const cB = new THREE.Color(theme.accentHex);
  const cC = new THREE.Color(theme.starTint);
  const tmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const r = 30 + Math.cbrt(Math.random()) * 210;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i3 + 1] = r * Math.cos(phi) * 0.65;
    positions[i3 + 2] = r * Math.sin(phi) * Math.sin(theta);

    const pick = Math.random();
    if (pick < 0.35) tmp.copy(cA);
    else if (pick < 0.7) tmp.copy(cB);
    else tmp.copy(cC);
    const b = 0.35 + Math.random() * 0.55;
    colors[i3] = tmp.r * b;
    colors[i3 + 1] = tmp.g * b;
    colors[i3 + 2] = tmp.b * b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: 1.35,
    map: starTexture,
    vertexColors: true,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return new THREE.Points(geo, mat);
}

/* -------------------- VOLUMETRIC NEBULA CLOUDS -------------------- */
export function buildNebulaClouds(theme: GalaxyTheme): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const textures = [createNebulaTexture(3), createNebulaTexture(11), createNebulaTexture(29)];
  const palette = [theme.nebulaA, theme.nebulaB, theme.nebulaC];
  const materials: THREE.SpriteMaterial[] = [];

  for (let i = 0; i < 32; i++) {
    const tex = textures[i % textures.length];
    const col = palette[i % palette.length];
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: col,
      transparent: true,
      opacity: 0.1 + Math.random() * 0.12,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    materials.push(mat);
    const sprite = new THREE.Sprite(mat);
    const angle = (i / 32) * Math.PI * 2 + Math.random() * 0.35;
    const dist = 175 + Math.random() * 280;
    const y = (Math.random() - 0.5) * 190;
    sprite.position.set(Math.cos(angle) * dist, y, Math.sin(angle) * dist);
    const s = 160 + Math.random() * 220;
    sprite.scale.set(s, s * (0.68 + Math.random() * 0.48), 1);
    group.add(sprite);
  }

  return {
    group,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

/* -------------------- HERO RINGED PLANET + MOON + FRESNEL ATMOSPHERE -------------------- */
export function buildHeroPlanet(theme: GalaxyTheme): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const pTex = createPlanetTexture(theme.planetA, theme.planetB);
  const rTex = createRingTexture(theme.ringColor);
  const flareTex = createFlareSpriteTexture();

  const planetGeo = new THREE.SphereGeometry(52, 56, 40);
  const planetMat = new THREE.MeshStandardMaterial({
    map: pTex,
    roughness: 0.78,
    metalness: 0.08,
    emissive: new THREE.Color(theme.planetB),
    emissiveIntensity: 0.25,
  });
  const planet = new THREE.Mesh(planetGeo, planetMat);
  group.add(planet);

  // Fresnel atmospheric scattering glow shell
  const atmoGeo = new THREE.SphereGeometry(55.6, 48, 36);
  const atmoMat = new THREE.ShaderMaterial({
    uniforms: {
      uGlow: { value: new THREE.Color(theme.accentHex) },
    },
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uGlow;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float rim = pow(clamp(0.72 - dot(vNormal, vViewDir), 0.0, 1.0), 2.4);
        gl_FragColor = vec4(uGlow * 1.2, rim * 0.82);
      }
    `,
  });
  group.add(new THREE.Mesh(atmoGeo, atmoMat));

  // Ring geometry with radial UV mapping
  const ringGeo = new THREE.RingGeometry(68, 128, 112, 1);
  const pos = ringGeo.attributes.position;
  const uv = ringGeo.attributes.uv;
  const v3 = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v3.fromBufferAttribute(pos, i);
    const len = v3.length();
    uv.setXY(i, (len - 68) / (128 - 68), 0.5);
  }
  uv.needsUpdate = true;

  const ringMat = new THREE.MeshBasicMaterial({
    map: rTex,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI * 0.42;
  ring.rotation.y = 0.24;
  group.add(ring);

  // Orbiting companion moon
  const moonGeo = new THREE.SphereGeometry(11.5, 28, 22);
  const moonMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c8d4ea'),
    emissive: new THREE.Color(theme.armOuterColor),
    emissiveIntensity: 0.16,
    roughness: 0.9,
    metalness: 0.1,
  });
  const moon = new THREE.Mesh(moonGeo, moonMat);
  moon.position.set(88, 22, 42);
  group.add(moon);

  // Distant sun beacon grazing planet horizon
  const sunMat = new THREE.SpriteMaterial({
    map: flareTex,
    color: theme.coreColor,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sun = new THREE.Sprite(sunMat);
  sun.position.set(148, 66, -95);
  sun.scale.set(125, 125, 1);
  group.add(sun);

  group.position.set(-155, 62, -260);
  group.rotation.z = 0.22;

  return {
    group,
    dispose: () => {
      pTex.dispose();
      rTex.dispose();
      flareTex.dispose();
      planetGeo.dispose();
      planetMat.dispose();
      atmoGeo.dispose();
      atmoMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      moonGeo.dispose();
      moonMat.dispose();
      sunMat.dispose();
    },
  };
}

export function buildSecondaryPlanet(theme: GalaxyTheme): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const tex = createPlanetTexture(theme.nebulaB, theme.bgHex);
  const geo = new THREE.SphereGeometry(32, 36, 28);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.72,
    metalness: 0.12,
    emissive: new THREE.Color(theme.armOuterColor),
    emissiveIntensity: 0.22,
  });
  group.add(new THREE.Mesh(geo, mat));

  const rimGeo = new THREE.SphereGeometry(34.6, 36, 28);
  const rimMat = new THREE.ShaderMaterial({
    uniforms: {
      uGlow: { value: new THREE.Color(theme.armInnerColor) },
    },
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uGlow;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float rim = pow(clamp(0.72 - dot(vNormal, vViewDir), 0.0, 1.0), 2.5);
        gl_FragColor = vec4(uGlow * 1.15, rim * 0.72);
      }
    `,
  });
  group.add(new THREE.Mesh(rimGeo, rimMat));

  group.position.set(215, -44, 240);

  return {
    group,
    dispose: () => {
      tex.dispose();
      geo.dispose();
      mat.dispose();
      rimGeo.dispose();
      rimMat.dispose();
    },
  };
}

/* -------------------- GALAXY GATE PORTAL -------------------- */
export interface PortalHandle {
  group: THREE.Group;
  update: (time: number, dt: number) => void;
  setColors: (innerHex: string, outerHex: string) => void;
  dispose: () => void;
}

export function buildGalaxyPortal(innerHex: string, outerHex: string): PortalHandle {
  const group = new THREE.Group();

  const uniforms = {
    uTime: { value: 0 },
    uColorA: { value: new THREE.Color(innerHex) },
    uColorB: { value: new THREE.Color(outerHex) },
  };

  const vortexGeo = new THREE.CircleGeometry(10.5, 64);
  const vortexMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;
      void main() {
        float r = length(vUv);
        float angle = atan(vUv.y, vUv.x);
        float swirl = sin(angle * 5.0 - r * 10.0 + uTime * 3.8) * 0.5 + 0.5;
        float spiral2 = sin(angle * 3.0 + r * 14.0 - uTime * 2.6) * 0.5 + 0.5;
        float core = smoothstep(0.65, 0.0, r);
        float rim = smoothstep(0.68, 0.96, r) * smoothstep(1.02, 0.88, r);
        vec3 col = mix(uColorB, uColorA, swirl * 0.65 + core * 0.5);
        col += vec3(1.0, 0.96, 0.86) * (core * core * 0.9 + rim * 0.85);
        float alpha = (0.35 + swirl * 0.3 + spiral2 * 0.22 + core * 0.55) * smoothstep(1.0, 0.82, r);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const vortex = new THREE.Mesh(vortexGeo, vortexMat);
  group.add(vortex);

  const ringMat1 = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff2cc'),
    emissive: new THREE.Color(innerHex),
    emissiveIntensity: 1.4,
    metalness: 0.85,
    roughness: 0.18,
  });
  const ringMat2 = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c8ecff'),
    emissive: new THREE.Color(outerHex),
    emissiveIntensity: 1.15,
    metalness: 0.8,
    roughness: 0.22,
  });

  const outerGeo = new THREE.TorusGeometry(11.4, 0.58, 16, 72);
  const outerRing = new THREE.Mesh(outerGeo, ringMat1);
  group.add(outerRing);

  const armillaryGeo = new THREE.TorusGeometry(13.6, 0.26, 12, 72);
  const armillary1 = new THREE.Mesh(armillaryGeo, ringMat2);
  armillary1.rotation.x = 0.5;
  group.add(armillary1);

  const armillary2 = new THREE.Mesh(armillaryGeo, ringMat1);
  armillary2.rotation.y = 0.7;
  group.add(armillary2);

  const shardGeo = new THREE.OctahedronGeometry(0.95, 0);
  const shards: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(shardGeo, i % 2 === 0 ? ringMat1 : ringMat2);
    const a = (i / 8) * Math.PI * 2;
    m.position.set(Math.cos(a) * 11.4, Math.sin(a) * 11.4, 0);
    shards.push(m);
    group.add(m);
  }

  return {
    group,
    update: (time: number, dt: number) => {
      uniforms.uTime.value = time;
      outerRing.rotation.z += dt * 0.55;
      armillary1.rotation.y += dt * 0.8;
      armillary1.rotation.x += dt * 0.35;
      armillary2.rotation.x -= dt * 0.65;
      armillary2.rotation.z += dt * 0.4;
      shards.forEach((s, i) => {
        const a = time * 0.9 + (i / shards.length) * Math.PI * 2;
        s.position.set(Math.cos(a) * 12.1, Math.sin(a) * 12.1, Math.sin(time * 2.5 + i) * 0.9);
        s.rotation.x += dt * 2;
        s.rotation.y += dt * 1.4;
      });
    },
    setColors: (iHex: string, oHex: string) => {
      uniforms.uColorA.value.set(iHex);
      uniforms.uColorB.value.set(oHex);
      ringMat1.emissive.set(iHex);
      ringMat2.emissive.set(oHex);
    },
    dispose: () => {
      vortexGeo.dispose();
      vortexMat.dispose();
      outerGeo.dispose();
      armillaryGeo.dispose();
      shardGeo.dispose();
      ringMat1.dispose();
      ringMat2.dispose();
    },
  };
}

/* -------------------- SERPENT HEAD -------------------- */
export interface SerpentHeadHandle {
  group: THREE.Group;
  primaryMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshBasicMaterial;
  shieldMesh: THREE.Mesh;
  bumpTex: THREE.Texture;
}

export function buildSerpentHead(theme: GalaxyTheme): SerpentHeadHandle {
  const group = new THREE.Group();
  const bumpTex = createScaleBumpTexture();

  const primaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(theme.snakePrimary),
    emissive: new THREE.Color(theme.snakeSecondary),
    emissiveIntensity: 0.42,
    metalness: 0.72,
    roughness: 0.2,
    bumpMap: bumpTex,
    bumpScale: 0.22,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(theme.snakeFin),
    emissive: new THREE.Color(theme.snakeFin),
    emissiveIntensity: 1.1,
    metalness: 0.55,
    roughness: 0.18,
  });

  const eyeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#fff7c2'),
  });

  const craniumGeo = new THREE.ConeGeometry(1.18, 3.0, 6);
  craniumGeo.rotateX(-Math.PI / 2);
  craniumGeo.scale(1.18, 0.72, 1.0);
  const cranium = new THREE.Mesh(craniumGeo, primaryMat);
  cranium.position.set(0, 0.08, -0.95);
  group.add(cranium);

  const skullGeo = new THREE.SphereGeometry(1.12, 18, 14);
  skullGeo.scale(1.06, 0.72, 1.25);
  const skull = new THREE.Mesh(skullGeo, primaryMat);
  skull.position.set(0, 0.05, 0.18);
  group.add(skull);

  const jawGeo = new THREE.ConeGeometry(0.88, 2.35, 6);
  jawGeo.rotateX(-Math.PI / 2);
  jawGeo.scale(1.08, 0.44, 1.0);
  const jaw = new THREE.Mesh(jawGeo, accentMat);
  jaw.position.set(0, -0.34, -0.7);
  group.add(jaw);

  const eyeGeo = new THREE.SphereGeometry(0.24, 12, 10);
  eyeGeo.scale(0.8, 0.58, 1.4);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.78, 0.26, -0.82);
  leftEye.rotation.y = 0.28;
  group.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.78, 0.26, -0.82);
  rightEye.rotation.y = -0.28;
  group.add(rightEye);

  const hornGeo = new THREE.ConeGeometry(0.24, 2.45, 7);
  hornGeo.rotateX(Math.PI * 0.42);
  const leftHorn = new THREE.Mesh(hornGeo, accentMat);
  leftHorn.position.set(-0.72, 0.68, 1.05);
  leftHorn.rotation.z = 0.42;
  group.add(leftHorn);

  const rightHorn = new THREE.Mesh(hornGeo, accentMat);
  rightHorn.position.set(0.72, 0.68, 1.05);
  rightHorn.rotation.z = -0.42;
  group.add(rightHorn);

  const crestGeo = new THREE.ConeGeometry(0.22, 1.9, 5);
  crestGeo.rotateX(Math.PI * 0.34);
  const crest = new THREE.Mesh(crestGeo, accentMat);
  crest.position.set(0, 0.85, 0.72);
  group.add(crest);

  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.quadraticCurveTo(1.2, 0.55, 2.25, -0.25);
  wingShape.quadraticCurveTo(1.3, -0.5, 0, -0.32);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.08,
    bevelEnabled: false,
  });
  const leftWing = new THREE.Mesh(wingGeo, accentMat);
  leftWing.position.set(-0.68, -0.02, 0.05);
  leftWing.rotation.y = Math.PI + 0.58;
  leftWing.rotation.x = 0.18;
  group.add(leftWing);

  const rightWing = new THREE.Mesh(wingGeo, accentMat);
  rightWing.position.set(0.68, -0.02, 0.05);
  rightWing.rotation.y = -0.58;
  rightWing.rotation.x = 0.18;
  group.add(rightWing);

  const shieldGeo = new THREE.IcosahedronGeometry(2.85, 2);
  const shieldMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#5efcc6'),
    transparent: true,
    opacity: 0.22,
    wireframe: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
  shieldMesh.visible = false;
  group.add(shieldMesh);

  return { group, primaryMat, accentMat, eyeMat, shieldMesh, bumpTex };
}

/* -------------------- ASTEROIDS, POWERUPS, MINES -------------------- */
export function createAsteroidGeometry(seed: number, radius: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 1);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n =
      Math.sin(v.x * 0.7 + seed * 3.1) *
      Math.cos(v.y * 0.8 + seed * 1.9) *
      Math.sin(v.z * 0.65 + seed * 2.7);
    const factor = 0.78 + n * 0.34;
    v.multiplyScalar(factor);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildPowerupMesh(kind: PowerupKind, flareTex: THREE.Texture): THREE.Group {
  const group = new THREE.Group();
  const colorMap: Record<PowerupKind, string> = {
    shield: '#4fffa8',
    magnet: '#4bc6ff',
    surge: '#ffd257',
  };
  const col = new THREE.Color(colorMap[kind]);

  const coreGeo =
    kind === 'shield'
      ? new THREE.IcosahedronGeometry(1.45, 0)
      : kind === 'magnet'
      ? new THREE.TorusGeometry(1.25, 0.38, 12, 24)
      : new THREE.OctahedronGeometry(1.55, 0);

  const coreMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: col,
    emissiveIntensity: 1.75,
    metalness: 0.5,
    roughness: 0.15,
  });
  group.add(new THREE.Mesh(coreGeo, coreMat));

  const ringGeo = new THREE.TorusGeometry(2.35, 0.11, 8, 36);
  const ringMat = new THREE.MeshBasicMaterial({
    color: col,
    transparent: true,
    opacity: 0.85,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  group.add(ring);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: flareTex,
      color: col,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  halo.scale.set(8.5, 8.5, 1);
  group.add(halo);

  return group;
}

export function buildMineMesh(flareTex: THREE.Texture): THREE.Group {
  const group = new THREE.Group();

  const bodyGeo = new THREE.IcosahedronGeometry(2.4, 0);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1d1324'),
    emissive: new THREE.Color('#6b0f26'),
    emissiveIntensity: 0.9,
    metalness: 0.72,
    roughness: 0.35,
  });
  group.add(new THREE.Mesh(bodyGeo, bodyMat));

  const spikeGeo = new THREE.ConeGeometry(0.46, 2.2, 5);
  const spikeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ff3e64'),
    emissive: new THREE.Color('#ff1e4d'),
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });

  const dirs = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  const up = new THREE.Vector3(0, 1, 0);
  dirs.forEach(([x, y, z]) => {
    const d = new THREE.Vector3(x, y, z).normalize();
    const spike = new THREE.Mesh(spikeGeo, spikeMat);
    spike.position.copy(d).multiplyScalar(2.65);
    spike.quaternion.setFromUnitVectors(up, d);
    group.add(spike);
  });

  const warningRing = new THREE.Mesh(
    new THREE.TorusGeometry(4.1, 0.08, 8, 36),
    new THREE.MeshBasicMaterial({
      color: '#ff3b60',
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  group.add(warningRing);

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: flareTex,
      color: '#ff2b55',
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  glow.scale.set(9.5, 9.5, 1);
  group.add(glow);

  return group;
}

/* -------------------- DEEP-SPACE ROCKETS & SATELLITES -------------------- */
export interface RocketHandle {
  group: THREE.Group;
  flameOuter: THREE.Mesh;
  flameInner: THREE.Mesh;
  thrusterOffset: THREE.Vector3;
  dispose: () => void;
}

export function buildRocketMesh(accentHex: string, flareTex: THREE.Texture): RocketHandle {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const hullMat = new THREE.MeshStandardMaterial({
    color: '#e6ecf5',
    metalness: 0.62,
    roughness: 0.28,
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: '#1f2638',
    metalness: 0.72,
    roughness: 0.35,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.55,
    metalness: 0.5,
    roughness: 0.24,
  });
  const windowMat = new THREE.MeshBasicMaterial({ color: '#8ef8ff' });
  mats.push(hullMat, bandMat, accentMat, windowMat);

  // Rocket points forward along -Z so lookAt works naturally
  const bodyGeo = new THREE.CylinderGeometry(0.78, 0.92, 5.2, 16);
  bodyGeo.rotateX(Math.PI / 2);
  geos.push(bodyGeo);
  group.add(new THREE.Mesh(bodyGeo, hullMat));

  // Nose cone
  const noseGeo = new THREE.ConeGeometry(0.78, 2.6, 16);
  noseGeo.rotateX(-Math.PI / 2);
  geos.push(noseGeo);
  const nose = new THREE.Mesh(noseGeo, accentMat);
  nose.position.z = -3.9;
  group.add(nose);

  // Dark interstage collar
  const bandGeo = new THREE.CylinderGeometry(0.84, 0.84, 0.68, 16);
  bandGeo.rotateX(Math.PI / 2);
  geos.push(bandGeo);
  const band = new THREE.Mesh(bandGeo, bandMat);
  band.position.z = -1.2;
  group.add(band);

  // Glowing cockpit viewport ring
  const winGeo = new THREE.TorusGeometry(0.32, 0.08, 10, 18);
  geos.push(winGeo);
  const win = new THREE.Mesh(winGeo, windowMat);
  win.position.set(0, 0.72, -1.85);
  win.rotation.x = Math.PI / 2;
  group.add(win);

  // Engine nozzle bell
  const nozzleGeo = new THREE.CylinderGeometry(0.62, 0.82, 1.0, 14);
  nozzleGeo.rotateX(Math.PI / 2);
  geos.push(nozzleGeo);
  const nozzle = new THREE.Mesh(nozzleGeo, bandMat);
  nozzle.position.z = 3.05;
  group.add(nozzle);

  // 4 Swept stabilizer tail fins
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(1.75, -1.1);
  finShape.lineTo(1.75, -1.85);
  finShape.lineTo(0, -1.45);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.12, bevelEnabled: false });
  geos.push(finGeo);

  for (let i = 0; i < 4; i++) {
    const finWrap = new THREE.Group();
    finWrap.rotation.z = (i * Math.PI) / 2;
    const fMesh = new THREE.Mesh(finGeo, accentMat);
    fMesh.rotation.set(Math.PI / 2, 0, 0);
    fMesh.position.set(0.72, -0.06, 1.35);
    finWrap.add(fMesh);
    group.add(finWrap);
  }

  // Dual-layer animated thruster exhaust cones pointing backward (+Z)
  const flameOuterGeo = new THREE.ConeGeometry(0.68, 4.4, 12);
  flameOuterGeo.rotateX(Math.PI / 2);
  flameOuterGeo.translate(0, 0, 2.2);
  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: '#ff9036',
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  geos.push(flameOuterGeo);
  mats.push(flameOuterMat);
  const flameOuter = new THREE.Mesh(flameOuterGeo, flameOuterMat);
  flameOuter.position.z = 3.4;
  group.add(flameOuter);

  const flameInnerGeo = new THREE.ConeGeometry(0.36, 2.9, 10);
  flameInnerGeo.rotateX(Math.PI / 2);
  flameInnerGeo.translate(0, 0, 1.45);
  const flameInnerMat = new THREE.MeshBasicMaterial({
    color: '#d8f8ff',
    transparent: true,
    opacity: 0.94,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  geos.push(flameInnerGeo);
  mats.push(flameInnerMat);
  const flameInner = new THREE.Mesh(flameInnerGeo, flameInnerMat);
  flameInner.position.z = 3.45;
  group.add(flameInner);

  // Thruster halo sprite
  const glowMat = new THREE.SpriteMaterial({
    map: flareTex,
    color: '#ffbd5e',
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  mats.push(glowMat);
  const glow = new THREE.Sprite(glowMat);
  glow.position.z = 3.85;
  glow.scale.set(6.2, 6.2, 1);
  group.add(glow);

  return {
    group,
    flameOuter,
    flameInner,
    thrusterOffset: new THREE.Vector3(0, 0, 4.2),
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export interface SatelliteHandle {
  group: THREE.Group;
  beaconMat: THREE.MeshBasicMaterial;
  beaconSprite: THREE.Sprite;
  dishPivot: THREE.Group;
  dispose: () => void;
}

export function buildSatelliteMesh(accentHex: string, flareTex: THREE.Texture): SatelliteHandle {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: '#e5b24c',
    metalness: 0.85,
    roughness: 0.28,
    emissive: '#3d2808',
    emissiveIntensity: 0.35,
  });
  const trussMat = new THREE.MeshStandardMaterial({
    color: '#aeb9cc',
    metalness: 0.78,
    roughness: 0.32,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    color: '#18428c',
    emissive: '#0e2d6e',
    emissiveIntensity: 0.45,
    metalness: 0.75,
    roughness: 0.18,
  });
  const dishMat = new THREE.MeshStandardMaterial({
    color: '#f2f5fa',
    metalness: 0.3,
    roughness: 0.4,
    side: THREE.DoubleSide,
  });
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#ff4f73' });
  mats.push(goldFoilMat, trussMat, solarMat, dishMat, beaconMat);

  // Octagonal gold-foil main satellite bus
  const busGeo = new THREE.CylinderGeometry(1.15, 1.15, 2.35, 8);
  busGeo.rotateX(Math.PI / 2);
  geos.push(busGeo);
  group.add(new THREE.Mesh(busGeo, goldFoilMat));

  // Cross boom holding solar wings
  const boomGeo = new THREE.CylinderGeometry(0.11, 0.11, 10.6, 8);
  boomGeo.rotateZ(Math.PI / 2);
  geos.push(boomGeo);
  group.add(new THREE.Mesh(boomGeo, trussMat));

  // Twin solar wing arrays (2 segmented panels per side)
  const panelGeo = new THREE.BoxGeometry(2.05, 0.08, 2.65);
  const frameGeo = new THREE.BoxGeometry(2.15, 0.05, 2.75);
  geos.push(panelGeo, frameGeo);

  [-1, 1].forEach((side) => {
    [2.65, 4.95].forEach((dist) => {
      const panel = new THREE.Mesh(panelGeo, solarMat);
      panel.position.set(side * dist, 0, 0);
      group.add(panel);
      const frame = new THREE.Mesh(frameGeo, trussMat);
      frame.position.set(side * dist, -0.02, 0);
      group.add(frame);
    });
  });

  // Parabolic communications dish on dorsal mast
  const dishPivot = new THREE.Group();
  dishPivot.position.set(0, 1.25, -0.2);
  const mastGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.9, 8);
  geos.push(mastGeo);
  const mast = new THREE.Mesh(mastGeo, trussMat);
  mast.position.y = -0.3;
  dishPivot.add(mast);

  const dishGeo = new THREE.SphereGeometry(1.15, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.42);
  geos.push(dishGeo);
  const dish = new THREE.Mesh(dishGeo, dishMat);
  dish.rotation.x = Math.PI * 0.72;
  dish.position.y = 0.65;
  dishPivot.add(dish);

  const feedGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.15, 6);
  geos.push(feedGeo);
  const feed = new THREE.Mesh(feedGeo, trussMat);
  feed.position.set(0, 0.55, -0.68);
  feed.rotation.x = -0.78;
  dishPivot.add(feed);
  group.add(dishPivot);

  // Ventral blinking beacon + halo sprite
  const beaconGeo = new THREE.SphereGeometry(0.24, 10, 8);
  geos.push(beaconGeo);
  const beacon = new THREE.Mesh(beaconGeo, beaconMat);
  beacon.position.set(0, -1.35, 0.8);
  group.add(beacon);

  const spriteMat = new THREE.SpriteMaterial({
    map: flareTex,
    color: new THREE.Color(accentHex),
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  mats.push(spriteMat);
  const beaconSprite = new THREE.Sprite(spriteMat);
  beaconSprite.position.set(0, -1.35, 0.8);
  beaconSprite.scale.set(2.8, 2.8, 1);
  group.add(beaconSprite);

  return {
    group,
    beaconMat,
    beaconSprite,
    dishPivot,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/* -------------------- MINIATURE MOUSE RIDER ("PIPPIN") -------------------- */
export interface MouseRiderHandle {
  group: THREE.Group;
  anchor: THREE.Object3D; // Marker right above Pippin's head for 3D emoji bubble projection
  update: (
    time: number,
    dt: number,
    opts: {
      emote: MouseEmote;
      emoteProgress: number; // 0..1 while cinematic emote is playing
      isBoosting: boolean;
      bankRoll: number;
    }
  ) => void;
  dispose: () => void;
}

export interface MouseRiderOptions {
  furHex?: string;
  vestHex?: string;
  scarfHex?: string;
  isBuddy?: boolean;
}

export function buildMouseRider(options?: MouseRiderOptions): MouseRiderHandle {
  const isBuddy = Boolean(options?.isBuddy);
  const group = new THREE.Group();
  const rig = new THREE.Group(); // animated body rig for jumps, flips & twirls
  group.add(rig);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const furMat = new THREE.MeshStandardMaterial({
    color: options?.furHex ?? '#f8f4ee',
    emissive: isBuddy ? '#2a2f3a' : '#3e3530',
    emissiveIntensity: 0.28,
    roughness: 0.72,
    metalness: 0.04,
  });
  const pinkMat = new THREE.MeshStandardMaterial({
    color: '#ff9eb2',
    emissive: '#6e2c3b',
    emissiveIntensity: 0.28,
    roughness: 0.65,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: options?.vestHex ?? (isBuddy ? '#59667a' : '#e63956'),
    emissive: isBuddy ? '#1d2430' : '#591122',
    emissiveIntensity: 0.32,
    roughness: 0.58,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: options?.scarfHex ?? '#ff5268',
    emissive: options?.scarfHex ?? '#991b30',
    emissiveIntensity: isBuddy ? 0.38 : 0.55,
    roughness: 0.48,
    side: THREE.DoubleSide,
  });
  const jeanMat = new THREE.MeshStandardMaterial({
    color: '#2c5da8',
    roughness: 0.7,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: '#6e3f23',
    roughness: 0.65,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#141418' });
  const sparkleMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const goggleStrapMat = new THREE.MeshStandardMaterial({
    color: '#3a2b20',
    roughness: 0.6,
  });
  const goggleLensMat = new THREE.MeshStandardMaterial({
    color: '#7af7ff',
    emissive: '#32e6f5',
    emissiveIntensity: 1.0,
    metalness: 0.7,
    roughness: 0.15,
  });
  const buttonMat = new THREE.MeshStandardMaterial({
    color: '#ffd975',
    emissive: '#996b14',
    emissiveIntensity: 0.45,
    metalness: 0.85,
    roughness: 0.2,
  });
  mats.push(
    furMat,
    pinkMat,
    vestMat,
    scarfMat,
    jeanMat,
    bootMat,
    eyeMat,
    sparkleMat,
    goggleStrapMat,
    goggleLensMat,
    buttonMat
  );

  // Cute boots/legs straddling the serpent ridge
  const legGeo = new THREE.CylinderGeometry(0.11, 0.1, 0.46, 10);
  const bootGeo = new THREE.BoxGeometry(0.18, 0.14, 0.28);
  geos.push(legGeo, bootGeo);
  [-0.24, 0.24].forEach((x) => {
    const leg = new THREE.Mesh(legGeo, jeanMat);
    leg.position.set(x, 0.18, 0.06);
    leg.rotation.z = x < 0 ? 0.35 : -0.35;
    rig.add(leg);
    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.set(x * 1.28, 0.02, -0.02);
    rig.add(boot);
  });

  // Cozy Stuart Little crimson aviator jacket/torso
  const torsoGeo = new THREE.CapsuleGeometry(0.29, 0.34, 8, 14);
  geos.push(torsoGeo);
  const torso = new THREE.Mesh(torsoGeo, vestMat);
  torso.position.set(0, 0.56, 0);
  rig.add(torso);

  // Gold jacket buttons
  const btnGeo = new THREE.SphereGeometry(0.045, 8, 6);
  geos.push(btnGeo);
  [0.44, 0.6].forEach((y) => {
    const b = new THREE.Mesh(btnGeo, buttonMat);
    b.position.set(0, y, -0.28);
    rig.add(b);
  });

  // Head pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.0, -0.02);
  rig.add(headPivot);

  const headGeo = new THREE.SphereGeometry(0.35, 18, 14);
  geos.push(headGeo);
  const head = new THREE.Mesh(headGeo, furMat);
  headPivot.add(head);

  // Cute pointed mouse snout
  const snoutGeo = new THREE.ConeGeometry(0.2, 0.38, 12);
  snoutGeo.rotateX(-Math.PI / 2);
  geos.push(snoutGeo);
  const snout = new THREE.Mesh(snoutGeo, furMat);
  snout.position.set(0, -0.05, -0.34);
  headPivot.add(snout);

  // Rosy pink button nose
  const noseGeo = new THREE.SphereGeometry(0.085, 10, 8);
  geos.push(noseGeo);
  const nose = new THREE.Mesh(noseGeo, pinkMat);
  nose.position.set(0, -0.03, -0.52);
  headPivot.add(nose);

  // Glossy eyes with white sparkle catchlights
  const eyeGeo = new THREE.SphereGeometry(0.075, 10, 8);
  const sparkGeo = new THREE.SphereGeometry(0.028, 6, 6);
  geos.push(eyeGeo, sparkGeo);
  [-0.14, 0.14].forEach((x) => {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(x, 0.08, -0.29);
    headPivot.add(eye);
    const spark = new THREE.Mesh(sparkGeo, sparkleMat);
    spark.position.set(x + (x < 0 ? 0.02 : -0.02), 0.11, -0.35);
    headPivot.add(spark);
  });

  // Delicate whiskers
  const whiskerGeo = new THREE.CylinderGeometry(0.008, 0.006, 0.42, 4);
  whiskerGeo.rotateZ(Math.PI / 2);
  geos.push(whiskerGeo);
  [-1, 1].forEach((side) => {
    [-0.08, 0.08].forEach((tilt, i) => {
      const w = new THREE.Mesh(whiskerGeo, sparkleMat);
      w.position.set(side * 0.25, -0.06 + i * 0.04, -0.36);
      w.rotation.z = tilt * side;
      w.rotation.y = side * -0.22;
      headPivot.add(w);
    });
  });

  // Oversized iconic round mouse ears with pink inner dishes!
  const earGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.07, 18);
  earGeo.rotateX(Math.PI / 2);
  const innerEarGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.082, 16);
  innerEarGeo.rotateX(Math.PI / 2);
  geos.push(earGeo, innerEarGeo);

  const leftEar = new THREE.Group();
  leftEar.position.set(-0.34, 0.29, 0.04);
  leftEar.add(new THREE.Mesh(earGeo, furMat));
  leftEar.add(new THREE.Mesh(innerEarGeo, pinkMat));
  leftEar.rotation.z = 0.28;
  leftEar.rotation.y = 0.25;
  headPivot.add(leftEar);

  const rightEar = new THREE.Group();
  rightEar.position.set(0.34, 0.29, 0.04);
  rightEar.add(new THREE.Mesh(earGeo, furMat));
  rightEar.add(new THREE.Mesh(innerEarGeo, pinkMat));
  rightEar.rotation.z = -0.28;
  rightEar.rotation.y = -0.25;
  headPivot.add(rightEar);

  // Miniature glowing aviator goggles pivot
  const gogglesPivot = new THREE.Group();
  gogglesPivot.position.set(0, 0.22, -0.14);
  const strapGeo = new THREE.TorusGeometry(0.34, 0.035, 8, 24);
  strapGeo.rotateX(Math.PI / 2);
  const lensRimGeo = new THREE.TorusGeometry(0.115, 0.028, 8, 18);
  const lensGeo = new THREE.CircleGeometry(0.11, 16);
  geos.push(strapGeo, lensRimGeo, lensGeo);

  const strap = new THREE.Mesh(strapGeo, goggleStrapMat);
  strap.position.set(0, -0.02, 0.12);
  gogglesPivot.add(strap);
  [-0.14, 0.14].forEach((x) => {
    const rim = new THREE.Mesh(lensRimGeo, buttonMat);
    rim.position.set(x, 0, -0.22);
    gogglesPivot.add(rim);
    const lens = new THREE.Mesh(lensGeo, goggleLensMat);
    lens.position.set(x, 0, -0.23);
    lens.rotation.y = Math.PI;
    gogglesPivot.add(lens);
  });
  headPivot.add(gogglesPivot);

  // Articulated arms with cute pink paws
  const armGeo = new THREE.CapsuleGeometry(0.085, 0.26, 6, 10);
  const pawGeo = new THREE.SphereGeometry(0.095, 10, 8);
  geos.push(armGeo, pawGeo);

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.31, 0.72, -0.04);
  const lArm = new THREE.Mesh(armGeo, vestMat);
  lArm.position.set(-0.08, -0.15, -0.06);
  lArm.rotation.z = 0.28;
  leftArmPivot.add(lArm);
  const lPaw = new THREE.Mesh(pawGeo, pinkMat);
  lPaw.position.set(-0.14, -0.32, -0.1);
  leftArmPivot.add(lPaw);
  rig.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.31, 0.72, -0.04);
  const rArm = new THREE.Mesh(armGeo, vestMat);
  rArm.position.set(0.08, -0.15, -0.06);
  rArm.rotation.z = -0.28;
  rightArmPivot.add(rArm);
  const rPaw = new THREE.Mesh(pawGeo, pinkMat);
  rPaw.position.set(0.14, -0.32, -0.1);
  rightArmPivot.add(rPaw);
  rig.add(rightArmPivot);

  // Long curling pink mouse tail trailing behind
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.36, 0.24),
    new THREE.Vector3(0.12, 0.26, 0.65),
    new THREE.Vector3(-0.14, 0.34, 1.05),
    new THREE.Vector3(0.06, 0.56, 1.38),
  ]);
  const tailGeo = new THREE.TubeGeometry(tailCurve, 18, 0.045, 8, false);
  geos.push(tailGeo);
  const tail = new THREE.Mesh(tailGeo, pinkMat);
  rig.add(tail);

  // Flowing crimson aviator scarf collar + 5 fluttering ribbon segments!
  const collarGeo = new THREE.TorusGeometry(0.28, 0.085, 10, 22);
  collarGeo.rotateX(Math.PI / 2);
  geos.push(collarGeo);
  const collar = new THREE.Mesh(collarGeo, scarfMat);
  collar.position.set(0, 0.84, 0);
  rig.add(collar);

  const scarfSegGeo = new THREE.BoxGeometry(0.22, 0.032, 0.42);
  scarfSegGeo.translate(0, 0, 0.21);
  geos.push(scarfSegGeo);
  const scarfPivots: THREE.Group[] = [];
  let scarfParent: THREE.Object3D = rig;
  for (let i = 0; i < 5; i++) {
    const sp = new THREE.Group();
    if (i === 0) {
      sp.position.set(0.12, 0.86, 0.24);
    } else {
      sp.position.set(0, 0, 0.38);
    }
    const seg = new THREE.Mesh(scarfSegGeo, scarfMat);
    seg.scale.set(1 - i * 0.12, 1, 1);
    sp.add(seg);
    scarfParent.add(sp);
    scarfPivots.push(sp);
    scarfParent = sp;
  }

  // Anchor above Pippin's head for crisp 3D-projected emoji bubble
  const anchor = new THREE.Object3D();
  anchor.position.set(0, 2.05, 0);
  rig.add(anchor);

  return {
    group,
    anchor,
    update: (time, dt, opts) => {
      const { emote, emoteProgress, isBoosting, bankRoll } = opts;
      const windSpeed = isBoosting ? 18.5 : 10.5;

      // Reset baseline targets
      let rigY = Math.sin(time * 4.5) * 0.04;
      let rigRotX = isBoosting ? -0.34 : -0.14;
      let rigRotY = 0;
      let rigRotZ = bankRoll * 0.45;
      let headRotX = 0;
      let headRotY = Math.sin(time * 1.4) * 0.12;
      let headRotZ = 0;
      let goggleRotX = isBoosting ? 0.46 : 0; // slide goggles down when boosting!
      let lArmX = -0.75; // gripping forward
      let rArmX = -0.75;
      let lArmZ = 0.2;
      let rArmZ = -0.2;
      let earFlap = Math.sin(time * windSpeed) * 0.08;

      if (emote === 'joy' && emoteProgress < 1) {
        // Joyful mid-air 360° backflip!
        const arc = Math.sin(emoteProgress * Math.PI);
        rigY = arc * 2.15;
        rigRotX = -emoteProgress * Math.PI * 2;
        lArmX = -2.6;
        rArmX = -2.6;
        earFlap = 0.32 * arc;
      } else if (emote === 'hype' && emoteProgress < 1) {
        // Turbo fighter-pilot crouch + double fist pump!
        rigRotX = -0.58;
        rigY = -0.06 + Math.sin(time * 24) * 0.04;
        goggleRotX = 0.56;
        lArmX = -2.3 + Math.sin(time * 18) * 0.35;
        rArmX = -2.3 - Math.sin(time * 18) * 0.35;
        earFlap = -0.25;
      } else if (emote === 'shock' && emoteProgress < 1) {
        // Dramatic hang-on jump + tremble!
        const bounce = Math.sin(emoteProgress * Math.PI);
        rigY = bounce * 0.85;
        rigRotX = 0.32;
        rigRotZ = Math.sin(time * 38) * 0.28;
        lArmX = -2.7;
        rArmX = -2.7;
        lArmZ = 0.68;
        rArmZ = -0.68;
        earFlap = -0.42;
      } else if (emote === 'party' && emoteProgress < 1) {
        // Standing victory twirl + alternating fist-pump dance!
        const bounce = Math.abs(Math.sin(emoteProgress * Math.PI * 4));
        rigY = bounce * 0.95;
        rigRotY = emoteProgress * Math.PI * 4;
        lArmX = -2.5 + Math.sin(time * 16) * 0.65;
        rArmX = -2.5 - Math.sin(time * 16) * 0.65;
        earFlap = Math.sin(time * 20) * 0.24;
      } else if (emote === 'love' && emoteProgress < 1) {
        // Turn toward side camera & wave warmly!
        rigRotY = -Math.PI * 0.45; // face side-profile cinematic camera!
        rigY = Math.sin(time * 10) * 0.16;
        rArmX = -2.55;
        rArmZ = -0.45 + Math.sin(time * 18) * 0.55;
        lArmX = -0.6;
        headRotX = -0.1;
      } else if (emote === 'peace' && emoteProgress < 1) {
        // Heroic Peace Sign / V-Victory pose facing the side camera!
        const hop = Math.abs(Math.sin(emoteProgress * Math.PI * 2));
        rigRotY = -Math.PI * 0.42; // face side camera proudly!
        rigY = hop * 0.58;
        lArmX = -2.75;
        rArmX = -2.75;
        lArmZ = 0.52 + Math.sin(time * 10) * 0.1;
        rArmZ = -0.52 - Math.sin(time * 10) * 0.1;
        headRotZ = Math.sin(time * 8) * 0.12;
        earFlap = Math.sin(time * 14) * 0.22;
      } else if (isBoosting) {
        lArmX = -1.15;
        rArmX = -1.15;
      }

      const k = Math.min(1, dt * 14);
      rig.position.y = THREE.MathUtils.lerp(rig.position.y, rigY, k);
      rig.rotation.x = emote === 'joy' && emoteProgress < 1 ? rigRotX : THREE.MathUtils.lerp(rig.rotation.x, rigRotX, k);
      rig.rotation.y =
        emote === 'party' && emoteProgress < 1 ? rigRotY : THREE.MathUtils.lerp(rig.rotation.y, rigRotY, k);
      rig.rotation.z = THREE.MathUtils.lerp(rig.rotation.z, rigRotZ, k);

      headPivot.rotation.x = THREE.MathUtils.lerp(headPivot.rotation.x, headRotX, k);
      headPivot.rotation.y = THREE.MathUtils.lerp(headPivot.rotation.y, headRotY, k);
      headPivot.rotation.z = THREE.MathUtils.lerp(headPivot.rotation.z, headRotZ, k);
      gogglesPivot.rotation.x = THREE.MathUtils.lerp(gogglesPivot.rotation.x, goggleRotX, k);

      leftArmPivot.rotation.x = THREE.MathUtils.lerp(leftArmPivot.rotation.x, lArmX, k);
      rightArmPivot.rotation.x = THREE.MathUtils.lerp(rightArmPivot.rotation.x, rArmX, k);
      leftArmPivot.rotation.z = THREE.MathUtils.lerp(leftArmPivot.rotation.z, lArmZ, k);
      rightArmPivot.rotation.z = THREE.MathUtils.lerp(rightArmPivot.rotation.z, rArmZ, k);

      leftEar.rotation.x = earFlap - (isBoosting ? 0.35 : 0);
      rightEar.rotation.x = earFlap - (isBoosting ? 0.35 : 0);
      tail.rotation.y = Math.sin(time * (isBoosting ? 12 : 5.5)) * 0.25;

      // Wildly fluttering aviator scarf wave!
      scarfPivots.forEach((sp, i) => {
        const amp = (isBoosting ? 0.42 : 0.24) + i * 0.06;
        sp.rotation.x = Math.sin(time * windSpeed - i * 0.9) * amp * 0.72 + (isBoosting ? 0.06 : 0.14);
        sp.rotation.y = Math.cos(time * (windSpeed * 0.72) - i * 0.7) * amp;
      });
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

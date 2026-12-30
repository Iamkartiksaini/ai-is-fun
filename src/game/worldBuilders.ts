import * as THREE from 'three';
import { GalaxyTheme, MouseEmote, PowerupKind, WorldMode } from './types';
import {
  createFlareSpriteTexture,
  createFurTextures,
  createNebulaTexture,
  createPlanetTexture,
  createRealisticScaleTextures,
  createReptileEyeTexture,
  createRingTexture,
  ScaleTextureSet,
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
        float centerDir = pow(max(0.0001, dot(g, normalize(vec3(0.35, -0.08, -0.93)))), 5.0);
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
        float arms = pow(max(0.0001, armWave), 2.2);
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
export function buildHeroPlanet(
  theme: GalaxyTheme,
  sharedFlareTex?: THREE.Texture
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const pTex = createPlanetTexture(theme.planetA, theme.planetB);
  const rTex = createRingTexture(theme.ringColor);
  const ownsFlareTex = !sharedFlareTex;
  const flareTex = sharedFlareTex ?? createFlareSpriteTexture();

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
        float rim = pow(clamp(0.72 - dot(vNormal, vViewDir), 0.0001, 1.0), 2.4);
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
      if (ownsFlareTex) flareTex.dispose();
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
        float rim = pow(clamp(0.72 - dot(vNormal, vViewDir), 0.0001, 1.0), 2.5);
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

/* -------------------- REALISTIC SERPENT HEAD -------------------- */
export interface SerpentHeadHandle {
  group: THREE.Group;
  primaryMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshStandardMaterial;
  shieldMesh: THREE.Mesh;
  bumpTex: THREE.Texture;
  setTheme: (theme: GalaxyTheme) => void;
  update: (
    time: number,
    dt: number,
    opts: { isBoosting: boolean; jawOpen?: number; forceTongue?: boolean }
  ) => void;
  dispose: () => void;
}

export function buildSerpentHead(theme: GalaxyTheme): SerpentHeadHandle {
  const group = new THREE.Group();
  const isJungle = theme.worldMode === 'jungle';
  let scaleSet: ScaleTextureSet = createRealisticScaleTextures({
    isJungle,
    primaryHex: theme.snakePrimary,
    secondaryHex: theme.snakeSecondary,
    accentHex: theme.snakeFin,
    bellyHex: theme.snakeBelly ?? '#dcd898',
    patternHex: theme.snakePattern ?? '#12331b',
  });
  scaleSet.map.repeat.set(1, 1);
  scaleSet.bumpMap.repeat.set(1, 1);
  scaleSet.roughnessMap.repeat.set(1, 1);

  let eyeTex = createReptileEyeTexture(isJungle ? '#e6b835' : '#8ef5ff', isJungle);

  const primaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    map: scaleSet.map,
    bumpMap: scaleSet.bumpMap,
    bumpScale: isJungle ? 0.14 : 0.16,
    roughnessMap: scaleSet.roughnessMap,
    roughness: isJungle ? 0.42 : 0.28,
    metalness: isJungle ? 0.1 : 0.48,
    emissive: new THREE.Color(theme.snakeSecondary),
    emissiveIntensity: isJungle ? 0.08 : 0.34,
  });

  const bellyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(theme.snakeBelly ?? '#dcd898'),
    roughness: isJungle ? 0.52 : 0.32,
    metalness: isJungle ? 0.04 : 0.28,
    emissive: new THREE.Color(theme.snakeSecondary),
    emissiveIntensity: isJungle ? 0.05 : 0.18,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(theme.snakeFin),
    emissive: new THREE.Color(theme.snakeFin),
    emissiveIntensity: isJungle ? 0.06 : 0.95,
    metalness: isJungle ? 0.15 : 0.5,
    roughness: isJungle ? 0.45 : 0.2,
    transparent: !isJungle,
    opacity: isJungle ? 1.0 : 0.88,
    side: THREE.DoubleSide,
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    map: eyeTex,
    roughness: 0.08,
    metalness: 0.12,
    emissive: new THREE.Color(isJungle ? '#4d3608' : '#2688a8'),
    emissiveIntensity: isJungle ? 0.28 : 0.62,
  });

  const mouthInnerMat = new THREE.MeshStandardMaterial({
    color: '#7a2530',
    roughness: 0.5,
    metalness: 0.02,
  });

  const tongueMat = new THREE.MeshStandardMaterial({
    color: '#d92646',
    emissive: '#6e0d20',
    emissiveIntensity: 0.35,
    roughness: 0.28,
  });

  const fangMat = new THREE.MeshStandardMaterial({
    color: '#f7f2e6',
    roughness: 0.18,
    metalness: 0.05,
  });

  const nostrilMat = new THREE.MeshStandardMaterial({
    color: '#101410',
    roughness: 0.85,
  });

  const geos: THREE.BufferGeometry[] = [];
  const register = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };

  // Upper sculpted viper/boa cranium: broad rear jaw muscles smoothly tapering to rounded snout
  const upperSkullGeo = register(new THREE.SphereGeometry(1.1, 24, 18));
  const upPos = upperSkullGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < upPos.count; i++) {
    let x = upPos.getX(i);
    let y = upPos.getY(i);
    let z = upPos.getZ(i);
    // z < 0 is forward toward snout, z > 0 is back toward neck
    const frontT = THREE.MathUtils.clamp(-z / 1.1, 0, 1);
    const backT = THREE.MathUtils.clamp(z / 1.1, 0, 1);
    // Heart-shaped viper widening at rear cheeks, narrowing smoothly toward snout
    const widthFactor = 1.18 - frontT * 0.52 + Math.sin(backT * Math.PI * 0.7) * 0.22;
    const heightFactor = 0.64 - frontT * 0.24;
    x *= widthFactor;
    y *= heightFactor;
    if (y < 0) y *= 0.42; // flat upper palate
    if (z < 0) z *= 1.65; // elongated realistic snout
    else z *= 1.25;
    // Slight brow elevation over eye sockets
    if (z < -0.25 && z > -1.05 && Math.abs(x) > 0.42 && y > 0.12) {
      y += 0.11;
    }
    upPos.setXYZ(i, x, y, z);
  }
  upperSkullGeo.computeVertexNormals();
  const upperSkull = new THREE.Mesh(upperSkullGeo, primaryMat);
  upperSkull.position.set(0, 0.14, 0.1);
  group.add(upperSkull);

  // Broad muscular neck transition into body ring 0
  const neckGeo = register(new THREE.CylinderGeometry(0.92, 0.98, 1.5, 20, 4));
  neckGeo.rotateX(Math.PI / 2);
  neckGeo.scale(1.06, 0.74, 1.0);
  const neck = new THREE.Mesh(neckGeo, primaryMat);
  neck.position.set(0, 0.04, 1.18);
  group.add(neck);

  // Prominent supraorbital brow ridges for authentic serpent intensity
  const browGeo = register(new THREE.CapsuleGeometry(0.11, 0.52, 6, 10));
  browGeo.rotateX(Math.PI / 2);
  [-1, 1].forEach((side) => {
    const brow = new THREE.Mesh(browGeo, primaryMat);
    brow.position.set(side * 0.76, 0.36, -0.58);
    brow.rotation.y = side * -0.26;
    brow.rotation.z = side * 0.22;
    group.add(brow);
  });

  // Rounded tip lip/rostral scale
  const rostralGeo = register(new THREE.SphereGeometry(0.46, 16, 12));
  rostralGeo.scale(1.16, 0.52, 0.85);
  const rostral = new THREE.Mesh(rostralGeo, primaryMat);
  rostral.position.set(0, 0.1, -1.55);
  group.add(rostral);

  // Nostril pits & subtle labial heat pits
  const pitGeo = register(new THREE.SphereGeometry(0.068, 8, 6));
  [-1, 1].forEach((side) => {
    const nostril = new THREE.Mesh(pitGeo, nostrilMat);
    nostril.position.set(side * 0.29, 0.19, -1.48);
    nostril.scale.set(0.85, 0.7, 1.15);
    group.add(nostril);
    // Subtle cheek heat pits (classic emerald tree boa detail)
    [0, 1, 2].forEach((p) => {
      const heat = new THREE.Mesh(pitGeo, nostrilMat);
      heat.scale.set(0.32, 0.48, 0.45);
      heat.position.set(side * (0.48 + p * 0.1), 0.02, -1.24 + p * 0.2);
      group.add(heat);
    });
  });

  // Glossy domed eyes oriented outward/forward with vertical slit pupils!
  const eyeGeo = register(new THREE.SphereGeometry(0.24, 18, 14));
  [-1, 1].forEach((side) => {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.74, 0.23, -0.66);
    // SphereGeometry u=0.5 faces +X; rotate +X outward & slightly forward (-Z)
    eye.rotation.y = side === -1 ? Math.PI - 0.39 : 0.39;
    eye.rotation.x = 0.08;
    eye.scale.set(0.95, 0.92, 0.95);
    group.add(eye);
  });

  // Articulated lower jaw pivot
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.04, 0.52);
  group.add(jawPivot);

  const lowerJawGeo = register(new THREE.SphereGeometry(0.92, 20, 14));
  const jPos = lowerJawGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < jPos.count; i++) {
    let x = jPos.getX(i);
    let y = jPos.getY(i);
    let z = jPos.getZ(i);
    const frontT = THREE.MathUtils.clamp(-z / 0.92, 0, 1);
    x *= 1.06 - frontT * 0.48;
    y *= y > 0 ? 0.14 : 0.42;
    z *= z < 0 ? 1.98 : 0.85;
    jPos.setXYZ(i, x, y, z);
  }
  lowerJawGeo.computeVertexNormals();
  const lowerJaw = new THREE.Mesh(lowerJawGeo, bellyMat);
  lowerJaw.position.set(0, -0.1, -0.36);
  jawPivot.add(lowerJaw);

  // Subtle pinkish inner mouth lining (visible when jaw opens)
  const palateGeo = register(new THREE.SphereGeometry(0.68, 12, 10));
  palateGeo.scale(0.82, 0.16, 1.4);
  const palate = new THREE.Mesh(palateGeo, mouthInnerMat);
  palate.position.set(0, 0.0, -0.82);
  jawPivot.add(palate);

  // Tiny curved upper fangs (tucked neatly under upper lip)
  const fangGeo = register(new THREE.ConeGeometry(0.055, 0.34, 8));
  fangGeo.rotateX(Math.PI);
  [-0.3, 0.3].forEach((x) => {
    const fang = new THREE.Mesh(fangGeo, fangMat);
    fang.position.set(x, -0.08, -1.16);
    fang.rotation.x = 0.22;
    group.add(fang);
  });

  // Animated flickering forked crimson tongue!
  const tonguePivot = new THREE.Group();
  tonguePivot.position.set(0, -0.02, -1.42);
  group.add(tonguePivot);

  const tongueStemGeo = register(new THREE.CylinderGeometry(0.024, 0.036, 1.05, 6));
  tongueStemGeo.rotateX(Math.PI / 2);
  tongueStemGeo.translate(0, 0, -0.52);
  const tongueStem = new THREE.Mesh(tongueStemGeo, tongueMat);
  tonguePivot.add(tongueStem);

  const forkGeo = register(new THREE.ConeGeometry(0.022, 0.42, 6));
  forkGeo.rotateX(-Math.PI / 2);
  forkGeo.translate(0, 0, -0.2);
  [-1, 1].forEach((side) => {
    const fork = new THREE.Mesh(forkGeo, tongueMat);
    fork.position.set(0, 0, -0.96);
    fork.rotation.y = side * 0.34;
    tonguePivot.add(fork);
  });
  tonguePivot.visible = false;

  // Sleek Space-only astral crests & fins (hidden in Jungle mode for realistic reptile look!)
  const spaceAccents = new THREE.Group();
  spaceAccents.visible = !isJungle;
  group.add(spaceAccents);

  const hornGeo = register(new THREE.ConeGeometry(0.18, 2.15, 8));
  hornGeo.rotateX(Math.PI * 0.44);
  [-1, 1].forEach((side) => {
    const horn = new THREE.Mesh(hornGeo, accentMat);
    horn.position.set(side * 0.64, 0.54, 0.85);
    horn.rotation.z = side * 0.38;
    spaceAccents.add(horn);
  });

  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.quadraticCurveTo(1.15, 0.48, 2.1, -0.22);
  wingShape.quadraticCurveTo(1.15, -0.44, 0, -0.28);
  wingShape.closePath();
  const wingGeo = register(
    new THREE.ExtrudeGeometry(wingShape, { depth: 0.06, bevelEnabled: false })
  );
  const leftWing = new THREE.Mesh(wingGeo, accentMat);
  leftWing.position.set(-0.72, 0.04, 0.16);
  leftWing.rotation.y = Math.PI + 0.52;
  leftWing.rotation.x = 0.16;
  spaceAccents.add(leftWing);

  const rightWing = new THREE.Mesh(wingGeo, accentMat);
  rightWing.position.set(0.72, 0.04, 0.16);
  rightWing.rotation.y = -0.52;
  rightWing.rotation.x = 0.16;
  spaceAccents.add(rightWing);

  // Protective energy/dewdrop shield sphere
  const shieldGeo = register(new THREE.IcosahedronGeometry(2.85, 2));
  const shieldMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(isJungle ? '#9effc8' : '#5efcc6'),
    transparent: true,
    opacity: 0.22,
    wireframe: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
  shieldMesh.visible = false;
  group.add(shieldMesh);

  let tongueCooldown = 1.6;
  let tongueActive = 0;
  let currentJaw = 0;

  const setTheme = (nextTheme: GalaxyTheme) => {
    const nextJungle = nextTheme.worldMode === 'jungle';
    const nextSet = createRealisticScaleTextures({
      isJungle: nextJungle,
      primaryHex: nextTheme.snakePrimary,
      secondaryHex: nextTheme.snakeSecondary,
      accentHex: nextTheme.snakeFin,
      bellyHex: nextTheme.snakeBelly ?? '#dcd898',
      patternHex: nextTheme.snakePattern ?? '#12331b',
    });
    scaleSet.map.dispose();
    scaleSet.bumpMap.dispose();
    scaleSet.roughnessMap.dispose();
    scaleSet = nextSet;

    const nextEye = createReptileEyeTexture(nextJungle ? '#e6b835' : '#8ef5ff', nextJungle);
    eyeTex.dispose();
    eyeTex = nextEye;

    primaryMat.map = scaleSet.map;
    primaryMat.bumpMap = scaleSet.bumpMap;
    primaryMat.roughnessMap = scaleSet.roughnessMap;
    primaryMat.bumpScale = nextJungle ? 0.14 : 0.16;
    primaryMat.roughness = nextJungle ? 0.42 : 0.28;
    primaryMat.metalness = nextJungle ? 0.1 : 0.48;
    primaryMat.emissive.set(nextTheme.snakeSecondary);
    primaryMat.emissiveIntensity = nextJungle ? 0.08 : 0.34;
    primaryMat.needsUpdate = true;

    bellyMat.color.set(nextTheme.snakeBelly ?? '#dcd898');
    bellyMat.roughness = nextJungle ? 0.52 : 0.32;
    bellyMat.metalness = nextJungle ? 0.04 : 0.28;
    bellyMat.emissive.set(nextTheme.snakeSecondary);
    bellyMat.emissiveIntensity = nextJungle ? 0.05 : 0.18;

    accentMat.color.set(nextTheme.snakeFin);
    accentMat.emissive.set(nextTheme.snakeFin);
    accentMat.emissiveIntensity = nextJungle ? 0.06 : 0.95;
    accentMat.transparent = !nextJungle;
    accentMat.opacity = nextJungle ? 1.0 : 0.88;

    eyeMat.map = eyeTex;
    eyeMat.emissive.set(nextJungle ? '#4d3608' : '#2688a8');
    eyeMat.emissiveIntensity = nextJungle ? 0.28 : 0.62;
    eyeMat.needsUpdate = true;

    spaceAccents.visible = !nextJungle;
    shieldMat.color.set(nextJungle ? '#9effc8' : '#5efcc6');
  };

  return {
    group,
    primaryMat,
    accentMat,
    eyeMat,
    shieldMesh,
    bumpTex: scaleSet.bumpMap,
    setTheme,
    update: (time, dt, opts) => {
      // Rhythmic flickering forked tongue
      if (opts.forceTongue && tongueActive <= 0) {
        tongueActive = 0.55;
      }
      if (tongueActive > 0) {
        tongueActive -= dt;
        const p = 1 - Math.max(0, tongueActive) / 0.55;
        const extend = Math.sin(p * Math.PI);
        tonguePivot.visible = extend > 0.05;
        tonguePivot.scale.set(1, 1, 0.2 + extend * 1.15);
        tonguePivot.rotation.x = Math.sin(time * 42) * 0.22;
        tonguePivot.rotation.y = Math.sin(time * 18) * 0.1;
      } else {
        tonguePivot.visible = false;
        tongueCooldown -= dt * (opts.isBoosting ? 1.6 : 1.0);
        if (tongueCooldown <= 0) {
          tongueActive = 0.55;
          tongueCooldown = 2.0 + Math.random() * 2.6;
        }
      }

      // Articulated jaw subtly opens when boosting or snapping a core
      const targetJaw = THREE.MathUtils.clamp(
        (opts.jawOpen ?? 0) + (opts.isBoosting ? 0.08 : 0) + Math.sin(time * 2.4) * 0.015,
        0,
        0.52
      );
      currentJaw = THREE.MathUtils.lerp(currentJaw, targetJaw, Math.min(1, dt * 12));
      // Negative X rotation swings the -Z lower jaw DOWNWARD to open the mouth!
      jawPivot.rotation.x = -currentJaw;
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      scaleSet.map.dispose();
      scaleSet.bumpMap.dispose();
      scaleSet.roughnessMap.dispose();
      eyeTex.dispose();
      primaryMat.dispose();
      bellyMat.dispose();
      accentMat.dispose();
      eyeMat.dispose();
      mouthInnerMat.dispose();
      tongueMat.dispose();
      fangMat.dispose();
      nostrilMat.dispose();
      shieldMat.dispose();
    },
  };
}

/* -------------------- SEAMLESS LOFTED SERPENT BODY -------------------- */
export interface SerpentBodyHandle {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  setTheme: (theme: GalaxyTheme) => void;
  update: (
    centers: THREE.Vector3[],
    quats: THREE.Quaternion[],
    activeCount: number,
    time: number,
    isBoosting: boolean
  ) => void;
  dispose: () => void;
}

/**
 * High-resolution seamless tapered snake body tube with flattened ventral belly,
 * subtle dorsal ridge, and continuous overlapping scale UV mapping.
 */
export function buildSerpentBody(
  maxRings: number,
  radialSegs: number,
  theme: GalaxyTheme
): SerpentBodyHandle {
  const isJungle = theme.worldMode === 'jungle';
  let scaleSet = createRealisticScaleTextures({
    isJungle,
    primaryHex: theme.snakePrimary,
    secondaryHex: theme.snakeSecondary,
    accentHex: theme.snakeFin,
    bellyHex: theme.snakeBelly ?? '#dcd898',
    patternHex: theme.snakePattern ?? '#12331b',
  });
  scaleSet.map.repeat.set(1, 1);
  scaleSet.bumpMap.repeat.set(1, 1);
  scaleSet.roughnessMap.repeat.set(1, 1);

  const vertCount = maxRings * (radialSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  for (let r = 0; r < maxRings; r++) {
    const v = r * 0.22; // tiles scale pattern evenly along body
    for (let s = 0; s <= radialSegs; s++) {
      const idx = r * (radialSegs + 1) + s;
      // U = 0/1 is ventral bottom, U = 0.5 is dorsal top spine
      uvs[idx * 2] = s / radialSegs;
      uvs[idx * 2 + 1] = v;
    }
  }

  const indices: number[] = [];
  for (let r = 0; r < maxRings - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * (radialSegs + 1) + s;
      const b = a + 1;
      const c = (r + 1) * (radialSegs + 1) + s;
      const d = c + 1;
      // Outward-facing winding: (b - a) x (c - a) points outward around all 360 degrees
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.setDrawRange(0, 0);

  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: scaleSet.map,
    bumpMap: scaleSet.bumpMap,
    bumpScale: isJungle ? 0.16 : 0.18,
    roughnessMap: scaleSet.roughnessMap,
    roughness: isJungle ? 0.44 : 0.28,
    metalness: isJungle ? 0.08 : 0.46,
    emissive: new THREE.Color(theme.snakeSecondary),
    emissiveIntensity: isJungle ? 0.06 : 0.3,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;

  const tmpRight = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpP = new THREE.Vector3();
  const tmpN = new THREE.Vector3();

  // Precompute cross-section profile starting at bottom (-Y) going up to top (+Y) and back down (-Y)
  // U=0 -> bottom, U=0.5 -> dorsal spine peak, U=1 -> bottom
  const profX: number[] = [];
  const profY: number[] = [];
  const profNx: number[] = [];
  const profNy: number[] = [];
  for (let s = 0; s <= radialSegs; s++) {
    const theta = (s / radialSegs) * Math.PI * 2; // 0 = bottom (-Y), PI = top (+Y)
    const sinT = Math.sin(theta);
    const cosT = -Math.cos(theta); // -1 at bottom, +1 at top
    // Realistic serpent cross-section: gently flattened belly, slightly arched muscular dorsal ridge
    const px = sinT * 1.04;
    let py = cosT * (cosT < 0 ? 0.64 : 0.9);
    if (cosT > 0.7) py += (cosT - 0.7) * 0.22; // subtle dorsal keel
    profX.push(px);
    profY.push(py);
  }
  for (let s = 0; s <= radialSegs; s++) {
    const prev = (s - 1 + radialSegs) % radialSegs;
    const next = (s + 1) % radialSegs;
    const tx = profX[next] - profX[prev];
    const ty = profY[next] - profY[prev];
    const nx = ty;
    const ny = -tx;
    const len = Math.hypot(nx, ny) || 1;
    profNx.push(nx / len);
    profNy.push(ny / len);
  }

  const setTheme = (nextTheme: GalaxyTheme) => {
    const nextJungle = nextTheme.worldMode === 'jungle';
    const nextSet = createRealisticScaleTextures({
      isJungle: nextJungle,
      primaryHex: nextTheme.snakePrimary,
      secondaryHex: nextTheme.snakeSecondary,
      accentHex: nextTheme.snakeFin,
      bellyHex: nextTheme.snakeBelly ?? '#dcd898',
      patternHex: nextTheme.snakePattern ?? '#12331b',
    });
    scaleSet.map.dispose();
    scaleSet.bumpMap.dispose();
    scaleSet.roughnessMap.dispose();
    scaleSet = nextSet;

    material.map = scaleSet.map;
    material.bumpMap = scaleSet.bumpMap;
    material.roughnessMap = scaleSet.roughnessMap;
    material.bumpScale = nextJungle ? 0.16 : 0.18;
    material.roughness = nextJungle ? 0.44 : 0.28;
    material.metalness = nextJungle ? 0.08 : 0.46;
    material.emissive.set(nextTheme.snakeSecondary);
    material.emissiveIntensity = nextJungle ? 0.06 : 0.3;
    material.needsUpdate = true;
  };

  return {
    mesh,
    material,
    setTheme,
    update: (centers, quats, activeCount, time, isBoosting) => {
      const rings = Math.min(maxRings, Math.max(2, activeCount));
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      const nrmAttr = geo.attributes.normal as THREE.BufferAttribute;

      for (let r = 0; r < rings; r++) {
        const t = r / Math.max(1, rings - 1);
        // Natural snake muscular taper: thick muscular mid-body tapering smoothly to fine whip tail!
        const neckPinch = r < 2 ? 0.9 + r * 0.07 : 1.0;
        const bodyThick =
          t < 0.32
            ? THREE.MathUtils.lerp(0.95, 1.08, t / 0.32)
            : THREE.MathUtils.lerp(1.08, 0.055, Math.pow((t - 0.32) / 0.68, 1.18));
        // Subtle rhythmic breathing wave along the torso
        const breath = 1 + Math.sin(time * (isBoosting ? 8.5 : 3.2) - r * 0.35) * (t < 0.6 ? 0.025 : 0.008);
        const radius = bodyThick * neckPinch * breath;

        tmpRight.set(1, 0, 0).applyQuaternion(quats[r]);
        tmpUp.set(0, 1, 0).applyQuaternion(quats[r]);
        const c = centers[r];

        for (let s = 0; s <= radialSegs; s++) {
          const idx = r * (radialSegs + 1) + s;
          const ox = profX[s] * radius;
          const oy = profY[s] * radius;
          tmpP.copy(c).addScaledVector(tmpRight, ox).addScaledVector(tmpUp, oy);
          posAttr.setXYZ(idx, tmpP.x, tmpP.y, tmpP.z);

          tmpN.copy(tmpRight).multiplyScalar(profNx[s]).addScaledVector(tmpUp, profNy[s]).normalize();
          nrmAttr.setXYZ(idx, tmpN.x, tmpN.y, tmpN.z);
        }
      }

      posAttr.needsUpdate = true;
      nrmAttr.needsUpdate = true;
      geo.setDrawRange(0, (rings - 1) * radialSegs * 6);
    },
    dispose: () => {
      geo.dispose();
      scaleSet.map.dispose();
      scaleSet.bumpMap.dispose();
      scaleSet.roughnessMap.dispose();
      material.dispose();
    },
  };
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

/* -------------------- REALISTIC MINIATURE MOUSE RIDER ("PIPPIN") -------------------- */
export interface MouseRiderHandle {
  group: THREE.Group;
  anchor: THREE.Object3D; // Marker right above Pippin's head for 3D emoji bubble projection
  setGearMode: (mode: WorldMode) => void;
  update: (
    time: number,
    dt: number,
    opts: {
      emote: MouseEmote;
      emoteProgress: number; // 0..1 while cinematic emote is playing
      isBoosting: boolean;
      bankRoll: number;
      moveSpeed?: number; // 0 = idle standing, ~1 = walking/running, ~1.5 = sprinting
      walkPhase?: number; // continuous gait phase in radians
    }
  ) => void;
  dispose: () => void;
}

export interface MouseRiderOptions {
  furHex?: string;
  vestHex?: string;
  scarfHex?: string;
  isBuddy?: boolean;
  worldMode?: WorldMode;
}

export function buildMouseRider(options?: MouseRiderOptions): MouseRiderHandle {
  const isBuddy = Boolean(options?.isBuddy);
  let gearMode: WorldMode = options?.worldMode ?? 'space';
  const group = new THREE.Group();
  const rig = new THREE.Group(); // animated body rig for jumps, flips & twirls
  group.add(rig);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const furColorHex = options?.furHex ?? '#f4eee6';
  const furTex = createFurTextures(furColorHex);

  const furMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: furTex.map,
    bumpMap: furTex.bumpMap,
    bumpScale: 0.05,
    emissive: isBuddy ? '#1d222b' : '#2e2620',
    emissiveIntensity: 0.14,
    roughness: 0.86,
    metalness: 0.02,
  });
  const bellyFurMat = new THREE.MeshStandardMaterial({
    color: isBuddy ? '#cfd5e0' : '#fff8f0',
    bumpMap: furTex.bumpMap,
    bumpScale: 0.03,
    roughness: 0.88,
  });
  const pinkMat = new THREE.MeshStandardMaterial({
    color: '#eea0ad',
    emissive: '#4d1f29',
    emissiveIntensity: 0.14,
    roughness: 0.58,
  });
  const innerEarMat = new THREE.MeshStandardMaterial({
    color: '#e895a8',
    emissive: '#59202e',
    emissiveIntensity: 0.18,
    roughness: 0.62,
    side: THREE.DoubleSide,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: options?.vestHex ?? (isBuddy ? '#59667a' : '#d6344f'),
    emissive: isBuddy ? '#171c26' : '#4a0f1c',
    emissiveIntensity: 0.18,
    roughness: 0.64,
  });
  const jungleVestMat = new THREE.MeshStandardMaterial({
    color: isBuddy ? '#6e7350' : '#85784c',
    roughness: 0.78,
  });
  const hatMat = new THREE.MeshStandardMaterial({
    color: isBuddy ? '#a89468' : '#c9b27c',
    roughness: 0.82,
  });
  const hatBandMat = new THREE.MeshStandardMaterial({
    color: isBuddy ? '#3d6338' : '#2f6e3a',
    roughness: 0.68,
  });
  const satchelMat = new THREE.MeshStandardMaterial({
    color: '#5d472c',
    roughness: 0.72,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: options?.scarfHex ?? '#ff5268',
    emissive: options?.scarfHex ?? '#991b30',
    emissiveIntensity: isBuddy ? 0.2 : 0.32,
    roughness: 0.56,
    side: THREE.DoubleSide,
  });
  const jeanMat = new THREE.MeshStandardMaterial({
    color: '#2c5da8',
    roughness: 0.76,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: '#5c341d',
    roughness: 0.72,
  });
  const irisMat = new THREE.MeshStandardMaterial({
    color: '#211812',
    roughness: 0.08,
    metalness: 0.12,
  });
  const sparkleMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const eyelidMat = furMat;
  const goggleStrapMat = new THREE.MeshStandardMaterial({
    color: '#3a2b20',
    roughness: 0.65,
  });
  const goggleLensMat = new THREE.MeshStandardMaterial({
    color: '#7af7ff',
    emissive: '#32e6f5',
    emissiveIntensity: 0.9,
    metalness: 0.7,
    roughness: 0.15,
  });
  const buttonMat = new THREE.MeshStandardMaterial({
    color: '#e5bf5e',
    emissive: '#755310',
    emissiveIntensity: 0.28,
    metalness: 0.82,
    roughness: 0.22,
  });
  mats.push(
    furMat,
    bellyFurMat,
    pinkMat,
    innerEarMat,
    vestMat,
    jungleVestMat,
    hatMat,
    hatBandMat,
    satchelMat,
    scarfMat,
    jeanMat,
    bootMat,
    irisMat,
    sparkleMat,
    goggleStrapMat,
    goggleLensMat,
    buttonMat
  );

  // Articulated hip pivots with thighs, legs, and boots for lively walking/running stride
  const thighGeo = new THREE.SphereGeometry(0.16, 12, 10);
  thighGeo.scale(0.86, 1.15, 1.18);
  const legGeo = new THREE.CylinderGeometry(0.09, 0.08, 0.36, 10);
  const bootGeo = new THREE.CapsuleGeometry(0.075, 0.14, 6, 10);
  bootGeo.rotateX(Math.PI / 2);
  geos.push(thighGeo, legGeo, bootGeo);
  const legPivots: THREE.Group[] = [];
  [-0.22, 0.22].forEach((x) => {
    const sign = x < 0 ? -1 : 1;
    const pivot = new THREE.Group();
    pivot.position.set(x * 1.04, 0.34, 0.08);
    rig.add(pivot);

    const thigh = new THREE.Mesh(thighGeo, furMat);
    thigh.position.set(0, -0.02, 0.04);
    pivot.add(thigh);
    const leg = new THREE.Mesh(legGeo, jeanMat);
    leg.position.set(sign * 0.01, -0.18, -0.04);
    leg.rotation.z = x < 0 ? 0.22 : -0.22;
    pivot.add(leg);
    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.set(sign * 0.06, -0.32, -0.14);
    pivot.add(boot);

    legPivots.push(pivot);
  });
  const [leftLegPivot, rightLegPivot] = legPivots;

  // Natural pear-shaped furry mouse torso + soft chest belly patch
  const torsoGeo = new THREE.SphereGeometry(0.32, 18, 16);
  torsoGeo.scale(0.95, 1.16, 0.96);
  const bellyGeo = new THREE.SphereGeometry(0.24, 14, 12);
  bellyGeo.scale(0.88, 1.1, 0.62);
  geos.push(torsoGeo, bellyGeo);

  const torso = new THREE.Mesh(torsoGeo, vestMat);
  torso.position.set(0, 0.56, 0.02);
  rig.add(torso);

  const bellyPatch = new THREE.Mesh(bellyGeo, bellyFurMat);
  bellyPatch.position.set(0, 0.54, -0.17);
  rig.add(bellyPatch);

  // Brass jacket buttons
  const btnGeo = new THREE.SphereGeometry(0.036, 8, 6);
  geos.push(btnGeo);
  [0.44, 0.58, 0.72].forEach((y) => {
    const b = new THREE.Mesh(btnGeo, buttonMat);
    b.position.set(0, y, -0.28);
    rig.add(b);
  });

  // Jungle-only mossy cross-body explorer satchel
  const jungleBodyGear = new THREE.Group();
  const strapGeo = new THREE.TorusGeometry(0.33, 0.03, 6, 20);
  const bagGeo = new THREE.BoxGeometry(0.2, 0.18, 0.12);
  geos.push(strapGeo, bagGeo);
  const strap = new THREE.Mesh(strapGeo, satchelMat);
  strap.position.set(0, 0.58, 0.01);
  strap.rotation.set(0.25, 0.15, 0.68);
  jungleBodyGear.add(strap);
  const bag = new THREE.Mesh(bagGeo, satchelMat);
  bag.position.set(0.28, 0.42, 0.1);
  bag.rotation.z = -0.24;
  jungleBodyGear.add(bag);
  rig.add(jungleBodyGear);

  // Head pivot with organic sculpted teardrop mouse cranium & cheeks
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.99, -0.02);
  rig.add(headPivot);

  const headGeo = new THREE.SphereGeometry(0.33, 22, 18);
  const hPos = headGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < hPos.count; i++) {
    let x = hPos.getX(i);
    let y = hPos.getY(i);
    let z = hPos.getZ(i);
    // Slightly fuller cheeks, gentle taper toward brow
    if (z < 0) {
      const f = THREE.MathUtils.clamp(-z / 0.33, 0, 1);
      x *= 1.0 - f * 0.18;
      y *= 1.0 - f * 0.1;
    }
    if (y < 0 && z < 0.05) x *= 1.08; // cute soft jaw/cheek fluff
    hPos.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();
  geos.push(headGeo);
  const head = new THREE.Mesh(headGeo, furMat);
  headPivot.add(head);

  // Smooth organic tapered muzzle (no sharp cone seam!)
  const snoutGeo = new THREE.SphereGeometry(0.21, 16, 12);
  snoutGeo.scale(0.92, 0.72, 1.48);
  geos.push(snoutGeo);
  const snout = new THREE.Mesh(snoutGeo, furMat);
  snout.position.set(0, -0.06, -0.32);
  headPivot.add(snout);

  // Soft plump whisker pads
  const padGeo = new THREE.SphereGeometry(0.088, 10, 8);
  padGeo.scale(1.15, 0.82, 0.95);
  geos.push(padGeo);
  [-0.085, 0.085].forEach((x) => {
    const pad = new THREE.Mesh(padGeo, bellyFurMat);
    pad.position.set(x, -0.09, -0.44);
    headPivot.add(pad);
  });

  // Wet glossy rosy pink nose tip
  const noseGeo = new THREE.SphereGeometry(0.072, 12, 10);
  noseGeo.scale(1.12, 0.82, 0.95);
  geos.push(noseGeo);
  const nose = new THREE.Mesh(noseGeo, pinkMat);
  nose.position.set(0, -0.04, -0.58);
  headPivot.add(nose);

  // Glossy dark expressive eyes with dual specular catchlights & blinking eyelids
  const eyeGeo = new THREE.SphereGeometry(0.074, 14, 10);
  const sparkGeo = new THREE.SphereGeometry(0.025, 6, 6);
  const sparkGeo2 = new THREE.SphereGeometry(0.013, 6, 6);
  const lidGeo = new THREE.SphereGeometry(0.079, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
  geos.push(eyeGeo, sparkGeo, sparkGeo2, lidGeo);
  const eyelids: THREE.Mesh[] = [];
  [-0.145, 0.145].forEach((x) => {
    const eye = new THREE.Mesh(eyeGeo, irisMat);
    eye.position.set(x, 0.085, -0.28);
    headPivot.add(eye);
    const spark = new THREE.Mesh(sparkGeo, sparkleMat);
    spark.position.set(x + (x < 0 ? 0.02 : -0.02), 0.115, -0.342);
    headPivot.add(spark);
    const spark2 = new THREE.Mesh(sparkGeo2, sparkleMat);
    spark2.position.set(x + (x < 0 ? -0.018 : 0.018), 0.058, -0.34);
    headPivot.add(spark2);

    const lid = new THREE.Mesh(lidGeo, eyelidMat);
    lid.position.set(x, 0.085, -0.28);
    // +X rotation tilts top hemisphere pole BACK (+Z) so the glossy eye is completely open!
    lid.rotation.x = Math.PI * 0.48;
    headPivot.add(lid);
    eyelids.push(lid);
  });

  // Delicate curved fanned whiskers (3 per side)
  const whiskerGeo = new THREE.CylinderGeometry(0.005, 0.0025, 0.42, 4);
  whiskerGeo.rotateZ(Math.PI / 2);
  geos.push(whiskerGeo);
  [-1, 1].forEach((side) => {
    [-0.12, 0.0, 0.11].forEach((tilt, i) => {
      const w = new THREE.Mesh(whiskerGeo, sparkleMat);
      w.position.set(side * 0.25, -0.09 + i * 0.032, -0.44);
      w.rotation.z = tilt * side;
      w.rotation.y = side * -0.26;
      headPivot.add(w);
    });
  });

  // Realistic cupped curved round mouse ears with translucent pink inner dish!
  const outerEarGeo = new THREE.SphereGeometry(0.25, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
  outerEarGeo.rotateX(Math.PI * 0.5);
  outerEarGeo.scale(1.0, 1.05, 0.34);
  const innerDishGeo = new THREE.CircleGeometry(0.19, 18);
  geos.push(outerEarGeo, innerDishGeo);

  const earOuterMat = furMat.clone();
  earOuterMat.side = THREE.DoubleSide;
  mats.push(earOuterMat);

  const leftEar = new THREE.Group();
  leftEar.position.set(-0.31, 0.27, 0.02);
  leftEar.add(new THREE.Mesh(outerEarGeo, earOuterMat));
  const lInner = new THREE.Mesh(innerDishGeo, innerEarMat);
  lInner.position.set(0, 0, -0.042);
  lInner.rotation.y = Math.PI;
  leftEar.add(lInner);
  leftEar.rotation.z = 0.26;
  leftEar.rotation.y = 0.28;
  headPivot.add(leftEar);

  const rightEar = new THREE.Group();
  rightEar.position.set(0.31, 0.27, 0.02);
  rightEar.add(new THREE.Mesh(outerEarGeo, earOuterMat));
  const rInner = new THREE.Mesh(innerDishGeo, innerEarMat);
  rInner.position.set(0, 0, -0.042);
  rInner.rotation.y = Math.PI;
  rightEar.add(rInner);
  rightEar.rotation.z = -0.26;
  rightEar.rotation.y = -0.28;
  headPivot.add(rightEar);

  // Space-only aviator goggles
  const gogglesPivot = new THREE.Group();
  gogglesPivot.position.set(0, 0.21, -0.14);
  const strapGGeo = new THREE.TorusGeometry(0.32, 0.032, 8, 24);
  strapGGeo.rotateX(Math.PI / 2);
  const lensRimGeo = new THREE.TorusGeometry(0.105, 0.025, 8, 18);
  const lensGeo = new THREE.CircleGeometry(0.1, 16);
  geos.push(strapGGeo, lensRimGeo, lensGeo);
  const gStrap = new THREE.Mesh(strapGGeo, goggleStrapMat);
  gStrap.position.set(0, -0.02, 0.12);
  gogglesPivot.add(gStrap);
  [-0.14, 0.14].forEach((x) => {
    const rim = new THREE.Mesh(lensRimGeo, buttonMat);
    rim.position.set(x, 0, -0.21);
    gogglesPivot.add(rim);
    const lens = new THREE.Mesh(lensGeo, goggleLensMat);
    lens.position.set(x, 0, -0.22);
    lens.rotation.y = Math.PI;
    gogglesPivot.add(lens);
  });
  headPivot.add(gogglesPivot);

  // Jungle-only woven safari pith/leaf explorer hat perched cleanly between ears!
  const jungleHat = new THREE.Group();
  jungleHat.position.set(0, 0.29, 0.02);
  const brimGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.04, 18);
  brimGeo.scale(1.0, 1.0, 1.18);
  const domeGeo = new THREE.SphereGeometry(0.21, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const bandGeo = new THREE.TorusGeometry(0.205, 0.028, 8, 20);
  bandGeo.rotateX(Math.PI / 2);
  const leafPlumeGeo = new THREE.ConeGeometry(0.055, 0.22, 5);
  geos.push(brimGeo, domeGeo, bandGeo, leafPlumeGeo);
  jungleHat.add(new THREE.Mesh(brimGeo, hatMat));
  const dome = new THREE.Mesh(domeGeo, hatMat);
  dome.position.y = 0.015;
  jungleHat.add(dome);
  const band = new THREE.Mesh(bandGeo, hatBandMat);
  band.position.y = 0.035;
  jungleHat.add(band);
  const plume = new THREE.Mesh(leafPlumeGeo, hatBandMat);
  plume.position.set(0.18, 0.12, 0.04);
  plume.rotation.z = -0.58;
  jungleHat.add(plume);
  jungleHat.rotation.x = -0.14;
  headPivot.add(jungleHat);

  // Articulated arms with sculpted tiny pink paws + fingers gripping the snake
  const armGeo = new THREE.CapsuleGeometry(0.072, 0.25, 6, 10);
  const pawGeo = new THREE.SphereGeometry(0.082, 10, 8);
  pawGeo.scale(1.05, 0.72, 1.2);
  geos.push(armGeo, pawGeo);

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.29, 0.7, -0.04);
  const lArm = new THREE.Mesh(armGeo, vestMat);
  lArm.position.set(-0.08, -0.14, -0.06);
  lArm.rotation.z = 0.28;
  leftArmPivot.add(lArm);
  const lPaw = new THREE.Mesh(pawGeo, pinkMat);
  lPaw.position.set(-0.13, -0.31, -0.12);
  leftArmPivot.add(lPaw);
  rig.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.29, 0.7, -0.04);
  const rArm = new THREE.Mesh(armGeo, vestMat);
  rArm.position.set(0.08, -0.14, -0.06);
  rArm.rotation.z = -0.28;
  rightArmPivot.add(rArm);
  const rPaw = new THREE.Mesh(pawGeo, pinkMat);
  rPaw.position.set(0.13, -0.31, -0.12);
  rightArmPivot.add(rPaw);
  rig.add(rightArmPivot);

  // Long sinuous tapered mouse tail trailing smoothly behind
  const tailSegs = 20;
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.32, 0.22),
    new THREE.Vector3(0.08, 0.24, 0.65),
    new THREE.Vector3(-0.1, 0.3, 1.08),
    new THREE.Vector3(0.05, 0.48, 1.48),
  ]);
  const tailGeo = new THREE.TubeGeometry(tailCurve, tailSegs, 0.046, 8, false);
  // Taper tail smoothly toward the tip!
  const tPos = tailGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i++) {
    const ring = Math.floor(i / 9);
    const t = ring / tailSegs;
    const center = tailCurve.getPoint(Math.min(1, t));
    const scale = THREE.MathUtils.lerp(1.0, 0.22, t);
    tPos.setXYZ(
      i,
      center.x + (tPos.getX(i) - center.x) * scale,
      center.y + (tPos.getY(i) - center.y) * scale,
      center.z + (tPos.getZ(i) - center.z) * scale
    );
  }
  tailGeo.computeVertexNormals();
  geos.push(tailGeo);
  const tail = new THREE.Mesh(tailGeo, pinkMat);
  rig.add(tail);

  // Flowing collar + 5 fluttering ribbon scarf segments!
  const collarGeo = new THREE.TorusGeometry(0.26, 0.075, 10, 22);
  collarGeo.rotateX(Math.PI / 2);
  geos.push(collarGeo);
  const collar = new THREE.Mesh(collarGeo, scarfMat);
  collar.position.set(0, 0.82, 0);
  rig.add(collar);

  const scarfSegGeo = new THREE.BoxGeometry(0.2, 0.028, 0.4);
  scarfSegGeo.translate(0, 0, 0.2);
  geos.push(scarfSegGeo);
  const scarfPivots: THREE.Group[] = [];
  let scarfParent: THREE.Object3D = rig;
  for (let i = 0; i < 5; i++) {
    const sp = new THREE.Group();
    if (i === 0) sp.position.set(0.11, 0.83, 0.22);
    else sp.position.set(0, 0, 0.36);
    const seg = new THREE.Mesh(scarfSegGeo, scarfMat);
    seg.scale.set(1 - i * 0.12, 1, 1);
    sp.add(seg);
    scarfParent.add(sp);
    scarfPivots.push(sp);
    scarfParent = sp;
  }

  // Apply initial gear mode
  const applyGearMode = (mode: WorldMode) => {
    gearMode = mode;
    const isJ = mode === 'jungle';
    gogglesPivot.visible = !isJ;
    jungleHat.visible = isJ;
    jungleBodyGear.visible = isJ;
    torso.material = isJ ? jungleVestMat : vestMat;
    lArm.material = isJ ? jungleVestMat : vestMat;
    rArm.material = isJ ? jungleVestMat : vestMat;
  };
  applyGearMode(gearMode);

  // Anchor above Pippin's head for crisp 3D-projected emoji bubble
  const anchor = new THREE.Object3D();
  anchor.position.set(0, 2.08, 0);
  rig.add(anchor);

  let blinkTimer = 2.4 + Math.random() * 2.5;
  let blinkDur = 0;

  return {
    group,
    anchor,
    setGearMode: applyGearMode,
    update: (time, dt, opts) => {
      const { emote, emoteProgress, isBoosting, bankRoll, moveSpeed, walkPhase } = opts;
      const isOnFoot = moveSpeed !== undefined;
      const moveNorm = isOnFoot ? THREE.MathUtils.clamp(moveSpeed, 0, 1.6) : 0;
      const gaitPhase = walkPhase ?? time * 10;
      const stride = Math.sin(gaitPhase);
      const strideCos = Math.cos(gaitPhase);
      const windSpeed = isBoosting ? 18.5 : isOnFoot ? 5.2 + moveNorm * 8.5 : 10.5;

      // Natural blinking eyelids
      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        blinkDur = 0.16;
        blinkTimer = 2.6 + Math.random() * 3.4;
      }
      if (blinkDur > 0) {
        blinkDur -= dt;
        const p = Math.sin((1 - Math.max(0, blinkDur) / 0.16) * Math.PI);
        const rot = THREE.MathUtils.lerp(Math.PI * 0.48, -Math.PI * 0.35, p);
        eyelids[0].rotation.x = rot;
        eyelids[1].rotation.x = rot;
      } else {
        eyelids[0].rotation.x = Math.PI * 0.48;
        eyelids[1].rotation.x = Math.PI * 0.48;
      }

      // Reset baseline targets (idle breathing when standing on foot, dynamic stride when moving!)
      let rigY = isOnFoot
        ? Math.sin(time * 3.2) * 0.03 + Math.abs(stride) * 0.14 * moveNorm
        : Math.sin(time * 4.5) * 0.04;
      let rigRotX = isOnFoot
        ? -0.05 - moveNorm * 0.22 - Math.abs(stride) * 0.04 * moveNorm
        : isBoosting
        ? -0.34
        : -0.14;
      let rigRotY = isOnFoot ? stride * 0.14 * moveNorm : 0;
      let rigRotZ = bankRoll * 0.45 + (isOnFoot ? strideCos * 0.075 * moveNorm : 0);
      let headRotX = isOnFoot
        ? Math.sin(time * 2.8) * 0.04 + Math.abs(stride) * 0.09 * moveNorm
        : 0;
      let headRotY = isOnFoot
        ? Math.sin(time * 1.3) * (0.14 * (1 - Math.min(1, moveNorm * 0.7))) - bankRoll * 0.65 - stride * 0.08 * moveNorm
        : Math.sin(time * 1.4) * 0.12;
      let headRotZ = isOnFoot ? -strideCos * 0.06 * moveNorm : 0;
      let goggleRotX = isBoosting ? 0.46 : 0;
      let lArmX = isOnFoot ? -0.18 + stride * 0.85 * moveNorm : -0.75;
      let rArmX = isOnFoot ? -0.18 - stride * 0.85 * moveNorm : -0.75;
      let lArmZ = isOnFoot ? 0.26 + Math.sin(time * 2.8) * 0.04 + moveNorm * 0.1 : 0.2;
      let rArmZ = isOnFoot ? -0.26 - Math.sin(time * 2.8) * 0.04 - moveNorm * 0.1 : -0.2;
      let lLegX = isOnFoot ? -stride * 0.78 * moveNorm : 0;
      let rLegX = isOnFoot ? stride * 0.78 * moveNorm : 0;
      let lLegZ = isOnFoot ? Math.max(0, -stride) * 0.09 * moveNorm : 0;
      let rLegZ = isOnFoot ? -Math.max(0, stride) * 0.09 * moveNorm : 0;
      let earFlap = isOnFoot
        ? Math.sin(time * 3.4) * 0.04 + Math.abs(stride) * 0.18 * moveNorm
        : Math.sin(time * windSpeed) * 0.08;

      if (emote === 'joy' && emoteProgress < 1) {
        const arc = Math.sin(emoteProgress * Math.PI);
        rigY = arc * 2.15;
        rigRotX = -emoteProgress * Math.PI * 2;
        lArmX = -2.6;
        rArmX = -2.6;
        lLegX = 0.52 * arc;
        rLegX = -0.35 * arc;
        earFlap = 0.32 * arc;
      } else if (emote === 'hype' && emoteProgress < 1) {
        rigRotX = -0.58;
        rigY = -0.06 + Math.sin(time * 24) * 0.04;
        goggleRotX = 0.56;
        lArmX = -2.3 + Math.sin(time * 18) * 0.35;
        rArmX = -2.3 - Math.sin(time * 18) * 0.35;
        lLegX = Math.sin(time * 20) * 0.28;
        rLegX = -lLegX;
        earFlap = -0.25;
      } else if (emote === 'shock' && emoteProgress < 1) {
        const bounce = Math.sin(emoteProgress * Math.PI);
        rigY = bounce * 0.85;
        rigRotX = 0.32;
        rigRotZ = Math.sin(time * 38) * 0.28;
        lArmX = -2.7;
        rArmX = -2.7;
        lArmZ = 0.68;
        rArmZ = -0.68;
        lLegX = -0.45 * bounce;
        rLegX = -0.45 * bounce;
        earFlap = -0.42;
      } else if (emote === 'party' && emoteProgress < 1) {
        const bounce = Math.abs(Math.sin(emoteProgress * Math.PI * 4));
        rigY = bounce * 0.95;
        rigRotY = emoteProgress * Math.PI * 4;
        lArmX = -2.5 + Math.sin(time * 16) * 0.65;
        rArmX = -2.5 - Math.sin(time * 16) * 0.65;
        lLegX = Math.sin(time * 16) * 0.48;
        rLegX = -lLegX;
        earFlap = Math.sin(time * 20) * 0.24;
      } else if (emote === 'love' && emoteProgress < 1) {
        rigRotY = -Math.PI * 0.45;
        rigY = Math.sin(time * 10) * 0.16;
        rArmX = -2.55;
        rArmZ = -0.45 + Math.sin(time * 18) * 0.55;
        lArmX = -0.6;
        headRotX = -0.1;
      } else if (emote === 'peace' && emoteProgress < 1) {
        const hop = Math.abs(Math.sin(emoteProgress * Math.PI * 2));
        rigRotY = -Math.PI * 0.42;
        rigY = hop * 0.58;
        lArmX = -2.75;
        rArmX = -2.75;
        lArmZ = 0.52 + Math.sin(time * 10) * 0.1;
        rArmZ = -0.52 - Math.sin(time * 10) * 0.1;
        lLegX = hop * 0.35;
        rLegX = -hop * 0.2;
        headRotZ = Math.sin(time * 8) * 0.12;
        earFlap = Math.sin(time * 14) * 0.22;
      } else if (!isOnFoot && isBoosting) {
        lArmX = -1.15;
        rArmX = -1.15;
      }

      const k = Math.min(1, dt * 14);
      rig.position.y = THREE.MathUtils.lerp(rig.position.y, rigY, k);
      rig.rotation.x =
        emote === 'joy' && emoteProgress < 1 ? rigRotX : THREE.MathUtils.lerp(rig.rotation.x, rigRotX, k);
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

      leftLegPivot.rotation.x = THREE.MathUtils.lerp(leftLegPivot.rotation.x, lLegX, k);
      rightLegPivot.rotation.x = THREE.MathUtils.lerp(rightLegPivot.rotation.x, rLegX, k);
      leftLegPivot.rotation.z = THREE.MathUtils.lerp(leftLegPivot.rotation.z, lLegZ, k);
      rightLegPivot.rotation.z = THREE.MathUtils.lerp(rightLegPivot.rotation.z, rLegZ, k);

      leftEar.rotation.x = earFlap - (isBoosting ? 0.35 : 0);
      rightEar.rotation.x = earFlap - (isBoosting ? 0.35 : 0) + (isOnFoot ? stride * 0.08 * moveNorm : 0);
      leftEar.rotation.z = isOnFoot ? Math.sin(gaitPhase + 0.5) * 0.09 * moveNorm : 0;
      rightEar.rotation.z = isOnFoot ? -Math.sin(gaitPhase + 0.5) * 0.09 * moveNorm : 0;
      const tailFreq = isBoosting ? 12 : isOnFoot ? 4.2 + moveNorm * 6.5 : 5.5;
      const tailAmp = isOnFoot ? 0.22 + moveNorm * 0.34 : 0.25;
      tail.rotation.y = Math.sin(time * tailFreq) * tailAmp;
      tail.rotation.x = isOnFoot ? Math.cos(time * tailFreq * 0.8) * 0.14 * (0.4 + moveNorm) : 0;

      scarfPivots.forEach((sp, i) => {
        const amp = (isBoosting ? 0.42 : isOnFoot ? 0.1 + moveNorm * 0.28 : 0.24) + i * 0.06;
        sp.rotation.x = Math.sin(time * windSpeed - i * 0.9) * amp * 0.72 + (isBoosting ? 0.06 : isOnFoot ? 0.28 - moveNorm * 0.18 : 0.14);
        sp.rotation.y = Math.cos(time * (windSpeed * 0.72) - i * 0.7) * amp;
      });
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      furTex.map.dispose();
      furTex.bumpMap.dispose();
    },
  };
}

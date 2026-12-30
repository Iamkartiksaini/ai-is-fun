import * as THREE from 'three';
import { GalaxyTheme, PowerupKind } from './types';
import { PortalHandle } from './worldBuilders';
import { JungleZone } from './jungleFoliage';

/* -------------------- AUTHORITATIVE JUNGLE WORLD & TERRAIN -------------------- */
export const JUNGLE_ARENA_RADIUS = 380;
export const JUNGLE_TERRAIN_SIZE = 1800;
export const JUNGLE_RIVER_WATER_Y = -0.85;

export function getJungleRiverCenterX(z: number): number {
  return Math.sin(z * 0.0085) * 92 + Math.sin(z * 0.0034 + 1.1) * 56;
}

export function getJungleRiverWidth(z: number): number {
  // Widens into an open sunlit delta near the center/south of the valley
  const deltaBoost = Math.exp(-((z - 80) * (z - 80)) / (210 * 210)) * 34;
  return 34 + deltaBoost + Math.sin(z * 0.014) * 5;
}

export function getJungleZone(x: number, z: number): JungleZone {
  const distToRiver = Math.abs(x - getJungleRiverCenterX(z));
  const halfW = getJungleRiverWidth(z) * 0.5;
  if (distToRiver < halfW + 46 && z > -110) return 'delta';
  if (x < -60 && z > -85) return 'swamp';
  if ((x < -45 && z <= -85) || (x > 195 && z < 90)) return 'ridge';
  return 'canopy';
}

/**
 * Single source of truth for rainforest floor elevation across the 1800x1800 valley.
 * Used by terrain mesh, foliage, landmarks, pickups, obstacles, AND the slithering serpent.
 */
export function getJungleTerrainHeight(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const riverX = getJungleRiverCenterX(z);
  const riverHalfW = getJungleRiverWidth(z) * 0.5;
  const riverDist = Math.abs(x - riverX);

  // Smooth river channel carve scaled to local river width
  const riverSigma = riverHalfW * 1.12;
  const riverCarve = Math.exp(-(riverDist * riverDist) / (riverSigma * riverSigma)) * -3.6;

  // Walkable scenic sandbars emerging inside the widened delta
  const sandbarWave =
    z > -20 && z < 230 && riverDist < riverHalfW * 0.72
      ? Math.max(0, Math.sin(z * 0.032) * Math.cos((x - riverX) * 0.08)) * 2.15
      : 0;

  // Soft undulating hills across canopy grove
  const hills =
    Math.sin(x * 0.011) * Math.cos(z * 0.0095) * 6.8 +
    Math.sin(x * 0.026 + z * 0.021) * 2.4 +
    Math.cos(x * 0.048 - z * 0.039) * 0.9;

  // Flatten flooded Cypress/Mangrove Swamp pools slightly lower
  const swampMask =
    THREE.MathUtils.smoothstep(-x, 60, 180) * THREE.MathUtils.smoothstep(z, -95, 45);
  const swampDepression = swampMask * -2.1;

  // Elevated NW temple ridge plateau
  const templeDist = Math.hypot(x - -235, z - -255);
  const templePlateau = (1 - THREE.MathUtils.smoothstep(templeDist, 45, 130)) * 18;

  // Towering northern cliff backdrop behind the waterfall
  const wfCliff =
    THREE.MathUtils.smoothstep(-z, 370, 480) *
    (1 - THREE.MathUtils.smoothstep(Math.abs(x - getJungleRiverCenterX(-430)), 140, 320)) *
    115;

  // Distant layered mountain ridges enclosing the valley
  const ridgeNoise =
    Math.sin(Math.atan2(z, x) * 7.0) * 24 +
    Math.cos(Math.atan2(z, x) * 13.0 + 1.4) * 14;
  const rimLift = THREE.MathUtils.smoothstep(dist, 390, 860) * Math.max(55, 138 + ridgeNoise);

  return riverCarve + sandbarWave + hills * (1 - swampMask * 0.65) + swampDepression + templePlateau + wfCliff + rimLift;
}

/* -------------------- JUNGLE ATMOSPHERIC SKY DOME -------------------- */
export interface JungleSkyHandle {
  mesh: THREE.Mesh;
  update: (time: number) => void;
  dispose: () => void;
}

export function buildJungleSkyDome(theme: GalaxyTheme): JungleSkyHandle {
  const isDusk = theme.id.startsWith('biolume-dusk');
  const geo = new THREE.SphereGeometry(1320, 32, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(theme.skyTop ?? '#246673') },
      uHorizon: { value: new THREE.Color(theme.skyHorizon ?? '#d9e3a8') },
      uSunCol: { value: new THREE.Color(theme.sunColor ?? '#fff1b0') },
      uSunDir: { value: new THREE.Vector3(0.42, isDusk ? 0.36 : 0.48, -0.78).normalize() },
      uTime: { value: 0 },
      uIsDusk: { value: isDusk ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uSunCol;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uIsDusk;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise2(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y * 0.85 + 0.15, 0.0001, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(h, 0.62));

        // Soft warm mist band right along the lower canopy horizon
        float mist = exp(-abs(d.y + 0.04) * 5.2);
        col = mix(col, uHorizon * 1.06, mist * 0.55);

        // Drifting tropical cumulus cloud wisps
        if (d.y > -0.05) {
          vec2 cuv = d.xz / (d.y + 0.34) * 1.85 + vec2(uTime * 0.008, uTime * 0.004);
          float c = smoothstep(0.46, 0.78, fbm(cuv));
          vec3 cloudCol = mix(uHorizon, uSunCol, 0.55);
          col = mix(col, cloudCol, c * (uIsDusk > 0.5 ? 0.18 : 0.42) * smoothstep(-0.05, 0.25, d.y));
        }

        // Glowing sun or bioluminescent twilight moon
        float sunAmt = max(0.0001, dot(d, uSunDir));
        col += uSunCol * pow(sunAmt, 6.0) * (uIsDusk > 0.5 ? 0.25 : 0.45);
        col += uSunCol * smoothstep(0.9965, 0.9992, sunAmt) * (uIsDusk > 0.5 ? 0.95 : 1.35);

        // Subtle firefly twilight stars in dusk biome
        if (uIsDusk > 0.5 && d.y > 0.08) {
          vec2 suv = floor(d.xz / (d.y + 0.2) * 95.0);
          float st = hash21(suv);
          if (st > 0.992) {
            float tw = 0.5 + 0.5 * sin(uTime * 3.0 + st * 90.0);
            col += vec3(0.75, 1.0, 0.92) * tw * 0.85 * smoothstep(0.08, 0.45, d.y);
          }
        }

        // Darker mossy undergrowth hue below the horizon
        if (d.y < 0.0) {
          col = mix(col, uTop * 0.35, clamp(-d.y * 2.5, 0.0, 0.85));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  return {
    mesh,
    update: (time) => {
      mat.uniforms.uTime.value = time;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

/* -------------------- MOSSY JUNGLE FLOOR & WINDING RIVER -------------------- */
export interface JungleFloorHandle {
  group: THREE.Group;
  update: (time: number) => void;
  dispose: () => void;
}

export function buildJungleFloorAndRiver(
  theme: GalaxyTheme,
  groundTex: THREE.Texture,
  _waterTex?: THREE.Texture
): JungleFloorHandle {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const isDusk = theme.id.startsWith('biolume-dusk');

  // Tile moss/leaf-litter texture tightly across the 1800x1800 valley
  groundTex.repeat.set(34, 34);

  const floorGeo = new THREE.PlaneGeometry(JUNGLE_TERRAIN_SIZE, JUNGLE_TERRAIN_SIZE, 160, 160);
  floorGeo.rotateX(-Math.PI / 2);
  const fPos = floorGeo.attributes.position;
  const colors = new Float32Array(fPos.count * 3);

  const cMud = new THREE.Color(isDusk ? '#1e2624' : '#3d3020');
  const cSand = new THREE.Color(isDusk ? '#2d4745' : '#a89468');
  const cMoss = new THREE.Color(isDusk ? '#1e4f44' : '#4a7a38');
  const cLitter = new THREE.Color(isDusk ? '#243630' : '#585232');
  const cRock = new THREE.Color(isDusk ? '#2d3b3f' : '#5e625a');
  const cFarPeak = new THREE.Color(isDusk ? '#142c33' : '#2f5946');
  const tmpC = new THREE.Color();

  for (let i = 0; i < fPos.count; i++) {
    const x = fPos.getX(i);
    const z = fPos.getZ(i);
    const y = getJungleTerrainHeight(x, z);
    fPos.setY(i, y);

    const riverDist = Math.abs(x - getJungleRiverCenterX(z));
    const riverHalfW = getJungleRiverWidth(z) * 0.5;
    const dist = Math.hypot(x, z);
    const zone = getJungleZone(x, z);

    // Base rich moss/leaf-litter blend
    const litterMix = 0.5 + 0.5 * Math.sin(x * 0.031 + z * 0.027);
    tmpC.lerpColors(cMoss, cLitter, litterMix * 0.52);

    // Muddy wet banks near river or swamp floor
    const nearBank = 1 - THREE.MathUtils.smoothstep(riverDist, riverHalfW * 0.65, riverHalfW + 18);
    const lowWet = 1 - THREE.MathUtils.smoothstep(y, JUNGLE_RIVER_WATER_Y - 0.5, JUNGLE_RIVER_WATER_Y + 2.2);
    tmpC.lerp(cMud, Math.max(nearBank * 0.72, lowWet * 0.65));

    // Warm damp sandbars in the open river delta
    if (zone === 'delta' && y > JUNGLE_RIVER_WATER_Y - 0.35 && y < JUNGLE_RIVER_WATER_Y + 1.8) {
      const sb = 1 - Math.abs(y - (JUNGLE_RIVER_WATER_Y + 0.45)) / 1.4;
      tmpC.lerp(cSand, THREE.MathUtils.clamp(sb, 0, 1) * 0.78);
    }

    // Rocky cliff outcrops on steep elevated slopes / waterfall wall
    if (y > 16) {
      tmpC.lerp(cRock, THREE.MathUtils.smoothstep(y, 16, 52) * 0.78);
    }

    // Distant forested mountain slopes shift toward atmospheric deep emerald-teal
    if (dist > 400) {
      tmpC.lerp(cFarPeak, THREE.MathUtils.smoothstep(dist, 400, 760) * 0.85);
    }

    colors[i * 3] = tmpC.r;
    colors[i * 3 + 1] = tmpC.g;
    colors[i * 3 + 2] = tmpC.b;
  }
  floorGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  floorGeo.computeVertexNormals();
  geos.push(floorGeo);

  const floorMat = new THREE.MeshStandardMaterial({
    map: groundTex,
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.04,
  });
  mats.push(floorMat);
  const terrainMesh = new THREE.Mesh(floorGeo, floorMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  return {
    group,
    update: () => {},
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/* -------------------- TOWERING RAINFOREST CANOPY & TREES -------------------- */
export interface JungleCanopyHandle {
  group: THREE.Group;
  perchSpots: THREE.Vector3[]; // world positions on giant limbs/ruins for monkeys & tree frogs!
  dispose: () => void;
}

export function buildJungleCanopy(
  theme: GalaxyTheme,
  _barkTex: { map: THREE.Texture; bumpMap: THREE.Texture },
  stoneTex: THREE.Texture
): JungleCanopyHandle {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const perchSpots: THREE.Vector3[] = [];
  const isDusk = theme.id.startsWith('biolume-dusk');

  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    roughness: 0.9,
    color: isDusk ? '#6c7c7a' : '#8f9182',
  });
  const cliffMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    roughness: 0.94,
    color: isDusk ? '#3b4a4b' : '#616658',
  });
  const mossCapMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(theme.foliageMid ?? '#2f6e34'),
    roughness: 0.88,
  });
  const vineMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(theme.foliageDark ?? '#1e4a27'),
    roughness: 0.84,
  });
  const brazierMat = new THREE.MeshStandardMaterial({
    color: isDusk ? '#3bf7ce' : '#ffd166',
    emissive: isDusk ? '#26f0c8' : '#ff8c2e',
    emissiveIntensity: isDusk ? 1.8 : 1.1,
    roughness: 0.35,
  });
  mats.push(stoneMat, cliffMat, mossCapMat, vineMat, brazierMat);

  // Overgrown Stepped Stone Temple Complex on the elevated NW Ridge plateau
  const temple = new THREE.Group();
  const pyrX = -235;
  const pyrZ = -255;
  const pyrY = getJungleTerrainHeight(pyrX, pyrZ) - 2;
  temple.position.set(pyrX, pyrY, pyrZ);
  temple.rotation.y = 0.56;

  for (let tier = 0; tier < 6; tier++) {
    const w = 88 - tier * 12;
    const h = 11.5;
    const tGeo = new THREE.BoxGeometry(w, h, w);
    geos.push(tGeo);
    const tMesh = new THREE.Mesh(tGeo, stoneMat);
    tMesh.position.y = tier * h + h * 0.5;
    tMesh.castShadow = true;
    tMesh.receiveShadow = true;
    temple.add(tMesh);

    // Mossy overhang trim on alternating tiers
    const trimGeo = new THREE.BoxGeometry(w + 2.2, 1.4, w + 2.2);
    geos.push(trimGeo);
    const trim = new THREE.Mesh(trimGeo, mossCapMat);
    trim.position.y = (tier + 1) * h - 0.5;
    temple.add(trim);
  }

  // Grand front stone staircase descending toward the valley
  const stairSteps = 16;
  const stepGeo = new THREE.BoxGeometry(22, 4.4, 7.2);
  geos.push(stepGeo);
  for (let s = 0; s < stairSteps; s++) {
    const st = new THREE.Mesh(stepGeo, stoneMat);
    st.position.set(0, s * 4.2 + 2.0, 48 - s * 2.5);
    st.castShadow = true;
    st.receiveShadow = true;
    temple.add(st);
  }

  // Top shrine sanctuary with open doorway
  const shrineGeo = new THREE.BoxGeometry(22, 16, 18);
  const roofGeo = new THREE.BoxGeometry(26, 3.6, 22);
  const doorGeo = new THREE.BoxGeometry(8, 10, 19);
  const doorMat = new THREE.MeshBasicMaterial({ color: isDusk ? '#0b2424' : '#141712' });
  geos.push(shrineGeo, roofGeo, doorGeo);
  mats.push(doorMat);
  const shrine = new THREE.Mesh(shrineGeo, stoneMat);
  shrine.position.y = 77;
  shrine.castShadow = true;
  temple.add(shrine);
  const roof = new THREE.Mesh(roofGeo, mossCapMat);
  roof.position.y = 86;
  temple.add(roof);
  const door = new THREE.Mesh(doorGeo, doorMat);
  door.position.set(0, 74, 0.2);
  temple.add(door);

  // Draped stone vines hanging down the front tiers
  const drapeGeo = new THREE.CylinderGeometry(0.45, 0.25, 28, 5);
  geos.push(drapeGeo);
  for (let v = 0; v < 8; v++) {
    const dr = new THREE.Mesh(drapeGeo, vineMat);
    dr.position.set((v - 3.5) * 9.5, 42 - (v % 3) * 8, 28 + (v % 2) * 9);
    dr.rotation.z = (v % 2 === 0 ? 1 : -1) * 0.08;
    temple.add(dr);
  }
  group.add(temple);

  // Flanking weathered courtyard pillars & glowing braziers across the valley
  const pillarGeo = new THREE.CylinderGeometry(2.6, 3.2, 20, 8);
  const capGeo = new THREE.BoxGeometry(8.2, 2.2, 8.2);
  const flameGeo = new THREE.OctahedronGeometry(1.8, 0);
  geos.push(pillarGeo, capGeo, flameGeo);
  const pillarCoords = [
    [-112, -118],
    [138, -142],
    [164, 96],
    [-148, 86],
    [-182, -182],
    [-156, -206],
    [225, -45],
    [82, 205],
  ];
  pillarCoords.forEach(([x, z], idx) => {
    const gy = getJungleTerrainHeight(x, z);
    const p = new THREE.Mesh(pillarGeo, stoneMat);
    const ph = 0.72 + (idx % 3) * 0.24;
    p.scale.y = ph;
    p.position.set(x, gy + 10 * ph - 1.5, z);
    p.rotation.z = idx % 2 === 0 ? 0.05 : -0.06;
    p.castShadow = true;
    p.receiveShadow = true;
    group.add(p);

    const cap = new THREE.Mesh(capGeo, stoneMat);
    cap.position.set(x, gy + 20 * ph - 1.0, z);
    cap.castShadow = true;
    group.add(cap);

    if (idx >= 4 || isDusk) {
      const fl = new THREE.Mesh(flameGeo, brazierMat);
      fl.position.set(x, gy + 20 * ph + 2.2, z);
      group.add(fl);
    } else {
      perchSpots.push(new THREE.Vector3(x, gy + 20 * ph + 0.5, z));
    }
  });

  // Dramatic mossy cliff rock outcrops framing the northern waterfall & ridge
  const cliffGeo = new THREE.DodecahedronGeometry(38, 1);
  cliffGeo.scale(1.35, 1.8, 0.95);
  geos.push(cliffGeo);
  const wfCenterX = getJungleRiverCenterX(-430) - 24;
  const cliffSpecs: [number, number, number, number][] = [
    [wfCenterX - 58, -458, 1.25, 0.4],
    [wfCenterX + 58, -456, 1.3, -0.35],
    [wfCenterX - 102, -432, 1.05, 0.8],
    [wfCenterX + 108, -420, 1.15, -0.7],
    [295, -90, 0.9, 1.1],
    [325, 35, 0.82, 0.2],
  ];
  cliffSpecs.forEach(([cx, cz, sc, ry]) => {
    const cy = getJungleTerrainHeight(cx, cz);
    const rock = new THREE.Mesh(cliffGeo, cliffMat);
    rock.position.set(cx, cy + 28 * sc, cz);
    rock.scale.setScalar(sc);
    rock.rotation.set(0.08, ry, -0.06);
    rock.receiveShadow = true;
    group.add(rock);
  });

  return {
    group,
    perchSpots,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/* -------------------- VOLUMETRIC GOD RAYS & FIREFLIES -------------------- */
export function buildGodRays(
  theme: GalaxyTheme,
  rayTex: THREE.Texture
): { group: THREE.Group; update: (time: number) => void; dispose: () => void } {
  const group = new THREE.Group();
  const rays: THREE.Mesh[] = [];
  const geo = new THREE.PlaneGeometry(36, 175);
  const mat = new THREE.MeshBasicMaterial({
    map: rayTex,
    color: new THREE.Color(theme.rayColor ?? '#ffe99e'),
    transparent: true,
    opacity: theme.id.startsWith('biolume-dusk') ? 0.08 : 0.17,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const placements = [
    [-95, 58, -140, 0.35, 0.1],
    [26, 62, -165, 0.35, 0.25],
    [138, 56, -85, 0.35, -0.3],
    [-68, 50, 74, 0.35, 0.55],
    [98, 54, 108, 0.35, -0.2],
    [210, 62, -180, 0.35, 0.15],
    [-210, 60, -210, 0.35, 0.38],
    [-160, 48, 175, 0.35, -0.25],
    [45, 58, 225, 0.35, 0.08],
    [235, 52, 42, 0.35, -0.4],
    [-265, 54, 48, 0.35, 0.2],
    [12, 64, -290, 0.35, -0.1],
    [175, 58, 200, 0.35, 0.3],
    [-125, 52, -45, 0.35, -0.18],
  ];
  placements.forEach(([x, y, z, rz, ry]) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(0.08, ry, rz);
    group.add(m);
    rays.push(m);
  });

  return {
    group,
    update: (time) => {
      rays.forEach((r, i) => {
        r.rotation.z = 0.34 + Math.sin(time * 0.22 + i) * 0.04;
      });
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

export function buildJungleFireflies(
  starTexture: THREE.Texture,
  theme: GalaxyTheme,
  count = 950
): THREE.Points {
  const isDusk = theme.id.startsWith('biolume-dusk');
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const cGold = new THREE.Color(isDusk ? '#42ffdb' : '#fff09c');
  const cGreen = new THREE.Color(isDusk ? '#a0ff6e' : '#b2f582');
  const tmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const r = 14 + Math.sqrt(Math.random()) * 365;
    const a = Math.random() * Math.PI * 2;
    const px = Math.cos(a) * r;
    const pz = Math.sin(a) * r;
    positions[i * 3] = px;
    positions[i * 3 + 1] = getJungleTerrainHeight(px, pz) + 0.8 + Math.random() * 34;
    positions[i * 3 + 2] = pz;
    tmp.copy(i % 2 === 0 ? cGold : cGreen);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    map: starTexture,
    size: isDusk ? 2.1 : 1.45,
    vertexColors: true,
    transparent: true,
    opacity: isDusk ? 0.92 : 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return new THREE.Points(geo, mat);
}

/* -------------------- LIVING JUNGLE WILDLIFE CAST -------------------- */
export interface AnimatedCritterHandle {
  group: THREE.Group;
  update: (time: number, dt: number) => void;
  dispose: () => void;
}

/** Colorful Scarlet Macaw or Toucan-inspired tropical bird with flapping wings. */
export function buildMacawMesh(variant = 0): AnimatedCritterHandle {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const bodyHex = variant % 3 === 0 ? '#e63946' : variant % 3 === 1 ? '#1d8cf8' : '#2a9d8f';
  const wingHex = variant % 3 === 0 ? '#1d78d8' : variant % 3 === 1 ? '#f5b841' : '#f4a261';
  const beakHex = variant % 3 === 2 ? '#ffbe0b' : '#f4eee0';

  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.58 });
  const wingMat = new THREE.MeshStandardMaterial({ color: wingHex, roughness: 0.56, side: THREE.DoubleSide });
  const beakMat = new THREE.MeshStandardMaterial({ color: beakHex, roughness: 0.42 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#111115' });
  mats.push(bodyMat, wingMat, beakMat, eyeMat);

  const bodyGeo = new THREE.CapsuleGeometry(0.42, 1.05, 6, 12);
  bodyGeo.rotateX(Math.PI / 2);
  geos.push(bodyGeo);
  group.add(new THREE.Mesh(bodyGeo, bodyMat));

  const headGeo = new THREE.SphereGeometry(0.38, 12, 10);
  geos.push(headGeo);
  const head = new THREE.Mesh(headGeo, bodyMat);
  head.position.set(0, 0.24, -0.78);
  group.add(head);

  const beakGeo = new THREE.ConeGeometry(0.18, variant % 3 === 2 ? 0.92 : 0.48, 7);
  beakGeo.rotateX(-Math.PI / 2 - 0.25);
  geos.push(beakGeo);
  const beak = new THREE.Mesh(beakGeo, beakMat);
  beak.position.set(0, 0.14, variant % 3 === 2 ? -1.35 : -1.16);
  group.add(beak);

  const eyeGeo = new THREE.SphereGeometry(0.06, 6, 6);
  geos.push(eyeGeo);
  [-0.26, 0.26].forEach((x) => {
    const e = new THREE.Mesh(eyeGeo, eyeMat);
    e.position.set(x, 0.3, -0.94);
    group.add(e);
  });

  // Swept long scarlet/gold tail feathers
  const tailGeo = new THREE.BoxGeometry(0.38, 0.06, 1.9);
  geos.push(tailGeo);
  const tail = new THREE.Mesh(tailGeo, bodyMat);
  tail.position.set(0, -0.05, 1.5);
  tail.rotation.x = -0.14;
  group.add(tail);

  // Articulated flapping wing shape
  const wShape = new THREE.Shape();
  wShape.moveTo(0, 0);
  wShape.quadraticCurveTo(1.2, 0.42, 2.35, -0.35);
  wShape.quadraticCurveTo(1.3, -0.72, 0, -0.58);
  wShape.closePath();
  const wGeo = new THREE.ShapeGeometry(wShape);
  wGeo.rotateX(-Math.PI / 2);
  geos.push(wGeo);

  const leftWing = new THREE.Group();
  leftWing.position.set(-0.28, 0.16, -0.12);
  const lMesh = new THREE.Mesh(wGeo, wingMat);
  lMesh.scale.x = -1;
  leftWing.add(lMesh);
  group.add(leftWing);

  const rightWing = new THREE.Group();
  rightWing.position.set(0.28, 0.16, -0.12);
  rightWing.add(new THREE.Mesh(wGeo, wingMat));
  group.add(rightWing);

  const phase = variant * 1.9;
  return {
    group,
    update: (time) => {
      const flap = Math.sin(time * 7.8 + phase) * 0.68;
      leftWing.rotation.z = -flap + 0.12;
      rightWing.rotation.z = flap - 0.12;
      tail.rotation.x = -0.14 + Math.sin(time * 3.9 + phase) * 0.08;
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/** Iridescent blue morpho / golden butterfly with fluttering wings. */
export function buildButterflyMesh(colorHex: string, seed = 0): AnimatedCritterHandle {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const bodyMat = new THREE.MeshStandardMaterial({ color: '#1b1e24', roughness: 0.7 });
  const wingMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    emissive: new THREE.Color(colorHex),
    emissiveIntensity: 0.35,
    roughness: 0.32,
    side: THREE.DoubleSide,
  });
  mats.push(bodyMat, wingMat);

  const bodyGeo = new THREE.CapsuleGeometry(0.06, 0.38, 4, 6);
  bodyGeo.rotateX(Math.PI / 2);
  geos.push(bodyGeo);
  group.add(new THREE.Mesh(bodyGeo, bodyMat));

  const wShape = new THREE.Shape();
  wShape.moveTo(0, 0);
  wShape.quadraticCurveTo(0.45, 0.45, 0.68, 0.18);
  wShape.quadraticCurveTo(0.56, -0.05, 0.38, -0.08);
  wShape.quadraticCurveTo(0.58, -0.35, 0.3, -0.45);
  wShape.quadraticCurveTo(0.08, -0.32, 0, -0.12);
  const wGeo = new THREE.ShapeGeometry(wShape);
  wGeo.rotateX(-Math.PI / 2);
  geos.push(wGeo);

  const leftW = new THREE.Group();
  const lm = new THREE.Mesh(wGeo, wingMat);
  lm.scale.x = -1;
  leftW.add(lm);
  group.add(leftW);

  const rightW = new THREE.Group();
  rightW.add(new THREE.Mesh(wGeo, wingMat));
  group.add(rightW);

  return {
    group,
    update: (time) => {
      const f = Math.sin(time * 16 + seed) * 1.05;
      leftW.rotation.z = -f;
      rightW.rotation.z = f;
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/** Cute perched Capuchin monkey with tan face, dark cap & curled swaying tail! */
export function buildCapuchinMonkeyMesh(seed = 0): AnimatedCritterHandle {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const furMat = new THREE.MeshStandardMaterial({ color: '#4d3624', roughness: 0.85 });
  const faceMat = new THREE.MeshStandardMaterial({ color: '#d9b994', roughness: 0.78 });
  const capMat = new THREE.MeshStandardMaterial({ color: '#24170f', roughness: 0.88 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#111114' });
  mats.push(furMat, faceMat, capMat, eyeMat);

  const torsoGeo = new THREE.CapsuleGeometry(0.45, 0.65, 6, 12);
  geos.push(torsoGeo);
  const torso = new THREE.Mesh(torsoGeo, furMat);
  torso.position.y = 0.78;
  group.add(torso);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.48, -0.06);
  group.add(headPivot);

  const headGeo = new THREE.SphereGeometry(0.42, 14, 12);
  geos.push(headGeo);
  headPivot.add(new THREE.Mesh(headGeo, faceMat));

  const capGeo = new THREE.SphereGeometry(0.44, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
  geos.push(capGeo);
  const cap = new THREE.Mesh(capGeo, capMat);
  cap.position.y = 0.04;
  cap.rotation.x = 0.14;
  headPivot.add(cap);

  const eyeGeo = new THREE.SphereGeometry(0.065, 8, 6);
  geos.push(eyeGeo);
  [-0.14, 0.14].forEach((x) => {
    const e = new THREE.Mesh(eyeGeo, eyeMat);
    e.position.set(x, 0.04, -0.37);
    headPivot.add(e);
  });

  // Limbs sitting calmly on branch
  const limbGeo = new THREE.CapsuleGeometry(0.14, 0.52, 6, 8);
  geos.push(limbGeo);
  [-0.38, 0.38].forEach((x) => {
    const arm = new THREE.Mesh(limbGeo, furMat);
    arm.position.set(x, 0.85, -0.18);
    arm.rotation.x = 0.6;
    group.add(arm);
    const leg = new THREE.Mesh(limbGeo, furMat);
    leg.position.set(x * 0.85, 0.25, -0.25);
    leg.rotation.x = Math.PI * 0.45;
    group.add(leg);
  });

  // Curled prehensile tail swaying behind
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.45, 0.36),
    new THREE.Vector3(0.24, 0.85, 0.92),
    new THREE.Vector3(-0.18, 1.38, 1.15),
    new THREE.Vector3(0.12, 1.56, 0.72),
  ]);
  const tailGeo = new THREE.TubeGeometry(tailCurve, 16, 0.085, 6, false);
  geos.push(tailGeo);
  const tail = new THREE.Mesh(tailGeo, furMat);
  group.add(tail);

  return {
    group,
    update: (time) => {
      headPivot.rotation.y = Math.sin(time * 1.1 + seed) * 0.32;
      tail.rotation.z = Math.sin(time * 2.2 + seed) * 0.16;
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/** Emerald red-eyed tree frog with throat-puff breathing. */
export function buildTreeFrogMesh(seed = 0): AnimatedCritterHandle {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const bodyMat = new THREE.MeshStandardMaterial({ color: '#44cf3c', roughness: 0.28, metalness: 0.06 });
  const sideMat = new THREE.MeshStandardMaterial({ color: '#3b82f6', roughness: 0.34 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#e63946', emissive: '#591119', emissiveIntensity: 0.35, roughness: 0.12 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: '#08080a' });
  mats.push(bodyMat, sideMat, eyeMat, pupilMat);

  const bodyGeo = new THREE.SphereGeometry(0.45, 14, 12);
  bodyGeo.scale(1.0, 0.68, 1.38);
  geos.push(bodyGeo);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 0.3;
  group.add(body);

  const throatGeo = new THREE.SphereGeometry(0.24, 10, 8);
  geos.push(throatGeo);
  const throat = new THREE.Mesh(throatGeo, sideMat);
  throat.position.set(0, 0.18, -0.45);
  group.add(throat);

  const eyeGeo = new THREE.SphereGeometry(0.16, 10, 8);
  const pGeo = new THREE.SphereGeometry(0.065, 6, 6);
  geos.push(eyeGeo, pGeo);
  [-0.26, 0.26].forEach((x) => {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(x, 0.56, -0.34);
    group.add(eye);
    const p = new THREE.Mesh(pGeo, pupilMat);
    p.position.set(x * 1.08, 0.56, -0.48);
    p.scale.set(0.55, 1.2, 0.6);
    group.add(p);
  });

  return {
    group,
    update: (time) => {
      const puff = 1 + Math.sin(time * 3.8 + seed) * 0.22;
      throat.scale.set(puff, puff, puff);
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/* -------------------- JUNGLE GAMEPLAY OBJECTS -------------------- */
/** Radiant golden jungle orchid nectar bloom (replaces Star Core in Jungle!). */
export function buildOrchidCoreMesh(theme: GalaxyTheme, flareTex: THREE.Texture): {
  group: THREE.Group;
  ring: THREE.Mesh;
} {
  const group = new THREE.Group();
  const petalMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(theme.accentHex),
    emissive: new THREE.Color(theme.accentHex),
    emissiveIntensity: 0.72,
    roughness: 0.3,
    side: THREE.DoubleSide,
  });
  const stamenMat = new THREE.MeshBasicMaterial({ color: '#fffbe0' });
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#ffe99e',
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Glowing nectar core
  group.add(new THREE.Mesh(new THREE.SphereGeometry(0.68, 14, 12), stamenMat));

  // 5 layered orchid petals
  const pShape = new THREE.Shape();
  pShape.moveTo(0, 0);
  pShape.quadraticCurveTo(0.55, 0.55, 0.12, 1.58);
  pShape.quadraticCurveTo(0, 1.72, -0.12, 1.58);
  pShape.quadraticCurveTo(-0.55, 0.55, 0, 0);
  const pGeo = new THREE.ShapeGeometry(pShape);
  for (let i = 0; i < 5; i++) {
    const petal = new THREE.Mesh(pGeo, petalMat);
    petal.rotation.z = (i / 5) * Math.PI * 2;
    petal.rotation.x = 0.42;
    group.add(petal);
  }

  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.08, 8, 32), ringMat);
  group.add(ring);

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: flareTex,
      color: new THREE.Color(theme.accentHex),
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  glow.scale.set(5.4, 5.4, 1);
  group.add(glow);

  return { group, ring };
}

/** Mossy floating jungle boulder or fallen hollow mossy log. */
export function buildJungleObstacleMesh(
  seed: number,
  radius: number,
  stoneTex: THREE.Texture,
  barkTex: { map: THREE.Texture; bumpMap: THREE.Texture }
): THREE.Mesh {
  const isLog = seed % 3 === 0;
  if (isLog) {
    const geo = new THREE.CylinderGeometry(radius * 0.52, radius * 0.58, radius * 2.15, 10);
    geo.rotateZ(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      map: barkTex.map,
      bumpMap: barkTex.bumpMap,
      bumpScale: 0.35,
      color: '#6e5b43',
      roughness: 0.9,
    });
    return new THREE.Mesh(geo, mat);
  }
  const geo = new THREE.IcosahedronGeometry(radius, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 0.8 + 0.35 * Math.sin(x * 1.4 + seed) * Math.cos(y * 1.3 - seed * 0.7);
    pos.setXYZ(i, x * n, y * n * 0.86, z * n);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: '#8e967b',
    roughness: 0.88,
  });
  return new THREE.Mesh(geo, mat);
}

/** Thorny crimson/violet venom-spore pod hazard (replaces gravity mines). */
export function buildSporePodMesh(flareTex: THREE.Texture): THREE.Group {
  const group = new THREE.Group();
  const podMat = new THREE.MeshStandardMaterial({
    color: '#3b152a',
    emissive: '#7a1236',
    emissiveIntensity: 0.55,
    roughness: 0.65,
  });
  const pustuleMat = new THREE.MeshBasicMaterial({ color: '#ff5277' });

  group.add(new THREE.Mesh(new THREE.DodecahedronGeometry(1.75, 1), podMat));

  const thornGeo = new THREE.ConeGeometry(0.32, 1.8, 5);
  const dirs = [
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
    [0.7, 0.7, 0], [-0.7, -0.7, 0], [0.7, -0.7, 0], [-0.7, 0.7, 0],
  ];
  dirs.forEach(([x, y, z]) => {
    const thorn = new THREE.Mesh(thornGeo, pustuleMat);
    const v = new THREE.Vector3(x, y, z).normalize();
    thorn.position.copy(v).multiplyScalar(1.85);
    thorn.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
    group.add(thorn);
  });

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: flareTex,
      color: '#ff3b6b',
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  halo.scale.set(7.5, 7.5, 1);
  group.add(halo);
  return group;
}

/** Jungle-themed powerups: Dewdrop Shield, Amber Magnet, Sunfruit Surge. */
export function buildJunglePowerupMesh(kind: PowerupKind, flareTex: THREE.Texture): THREE.Group {
  const group = new THREE.Group();
  const color = kind === 'shield' ? '#63f5b8' : kind === 'magnet' ? '#4bc6ff' : '#ffd166';
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.85,
    roughness: 0.16,
    metalness: 0.25,
    transparent: kind === 'shield',
    opacity: kind === 'shield' ? 0.88 : 1.0,
  });

  if (kind === 'shield') {
    const drop = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 14), mat);
    drop.scale.set(1, 1.25, 1);
    group.add(drop);
  } else if (kind === 'magnet') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.28, 10, 24), mat);
    group.add(ring);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), mat);
    group.add(core);
  } else {
    const fruit = new THREE.Mesh(new THREE.DodecahedronGeometry(1.12, 0), mat);
    group.add(fruit);
  }

  const leafMat = new THREE.MeshStandardMaterial({ color: '#45b849', roughness: 0.65, side: THREE.DoubleSide });
  const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.15, 4), leafMat);
  leaf.position.set(0.3, 1.4, 0);
  leaf.rotation.z = -0.5;
  group.add(leaf);

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: flareTex,
      color,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  glow.scale.set(5.2, 5.2, 1);
  group.add(glow);
  return group;
}

/* -------------------- OVERGROWN ANCIENT TEMPLE PORTAL -------------------- */
export function buildTemplePortal(
  innerHex: string,
  outerHex: string,
  stoneTex: THREE.Texture
): PortalHandle {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    roughness: 0.85,
  });
  const vineMat = new THREE.MeshStandardMaterial({ color: '#2e7d32', roughness: 0.8 });

  // Massive carved stone archway ring + base plinth
  const arch = new THREE.Mesh(new THREE.TorusGeometry(8.8, 1.35, 8, 24), stoneMat);
  group.add(arch);

  const base = new THREE.Mesh(new THREE.BoxGeometry(16, 2.2, 4.4), stoneMat);
  base.position.y = -8.4;
  group.add(base);

  // Draping vines & mossy capstone
  const cap = new THREE.Mesh(new THREE.BoxGeometry(12, 2.2, 4.2), stoneMat);
  cap.position.y = 8.9;
  group.add(cap);
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const vine = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 4.5 + Math.abs(i) * 0.8, 5), vineMat);
    vine.position.set(i * 1.45, 7.6 - Math.abs(i) * 0.4, 1.5);
    group.add(vine);
  }

  // Swirling waterfall-emerald energy vortex shader inside the stone arch
  const vortexMat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uInner: { value: new THREE.Color(innerHex) },
      uOuter: { value: new THREE.Color(outerHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uInner;
      uniform vec3 uOuter;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float swirl = sin(a * 5.0 - uTime * 3.8 + r * 9.0) * 0.5 + 0.5;
        float mask = smoothstep(1.0, 0.25, r);
        vec3 col = mix(uOuter, uInner, swirl * 0.72 + (1.0 - r) * 0.35);
        float alpha = mask * (0.45 + 0.45 * swirl);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const vortex = new THREE.Mesh(new THREE.CircleGeometry(7.9, 36), vortexMat);
  group.add(vortex);

  const glowRing = new THREE.Mesh(
    new THREE.TorusGeometry(8.1, 0.22, 10, 48),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(innerHex),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  group.add(glowRing);

  return {
    group,
    setColors: (inner, outer) => {
      vortexMat.uniforms.uInner.value.set(inner);
      vortexMat.uniforms.uOuter.value.set(outer);
      (glowRing.material as THREE.MeshBasicMaterial).color.set(inner);
    },
    update: (time, dt) => {
      vortexMat.uniforms.uTime.value = time;
      glowRing.rotation.z += dt * 1.1;
    },
    dispose: () => {
      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (!disposedGeos.has(obj.geometry)) {
            disposedGeos.add(obj.geometry);
            obj.geometry.dispose();
          }
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose();
            }
          }
        }
      });
    },
  };
}

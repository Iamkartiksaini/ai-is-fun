import * as THREE from 'three';
import { GalaxyTheme } from './types';
import { JungleTexturePack } from './jungleTextures';

export type JungleZone = 'swamp' | 'canopy' | 'delta' | 'ridge';

export interface JungleFoliageHandle {
  group: THREE.Group;
  perchSpots: THREE.Vector3[];
  update: (time: number) => void;
  dispose: () => void;
}

interface WindUniformRef {
  value: number;
}

function createCurvedCardGeometry(
  width: number,
  height: number,
  bendZ: number,
  pivotBottom: boolean
): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 3, 4);
  if (pivotBottom) geo.translate(0, height * 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = pivotBottom ? y / height : (y + height * 0.5) / height;
    const arch = Math.sin(t * Math.PI) * bendZ - (pivotBottom ? t * t * bendZ * 1.45 : 0);
    const cup = -(x * x) * 0.04;
    pos.setZ(i, arch + cup);
  }
  geo.computeVertexNormals();
  return geo;
}

function applyWindSway(
  mat: THREE.MeshStandardMaterial,
  uTime: WindUniformRef,
  amp: number,
  speed: number,
  key: string
): void {
  mat.customProgramCacheKey = () => `jungle-wind-${key}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uTime;
    shader.uniforms.uWindAmp = { value: amp };
    shader.uniforms.uWindSpeed = { value: speed };
    shader.vertexShader =
      `uniform float uWindTime;\nuniform float uWindAmp;\nuniform float uWindSpeed;\n` +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float wHeight = clamp(uv.y, 0.0, 1.0);
      vec4 wInst = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wInst = instanceMatrix * wInst;
      #endif
      float wPhase = wInst.x * 0.06 + wInst.z * 0.05;
      float wSway = sin(uWindTime * uWindSpeed + wPhase) * uWindAmp * wHeight * wHeight;
      transformed.x += wSway;
      transformed.z += cos(uWindTime * uWindSpeed * 0.78 + wPhase * 1.3) * uWindAmp * 0.65 * wHeight * wHeight;`
    );
  };
}

function seededRand(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

export function buildJungleFoliage(params: {
  theme: GalaxyTheme;
  textures: JungleTexturePack;
  barkTex: { map: THREE.Texture; bumpMap: THREE.Texture };
  waterY: number;
  getRiverCenterX: (z: number) => number;
  getRiverWidth: (z: number) => number;
  getTerrainHeight: (x: number, z: number) => number;
  getZone: (x: number, z: number) => JungleZone;
}): JungleFoliageHandle {
  const {
    theme,
    textures,
    barkTex,
    waterY,
    getRiverCenterX,
    getRiverWidth,
    getTerrainHeight,
    getZone,
  } = params;

  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const perchSpots: THREE.Vector3[] = [];
  const uTime: WindUniformRef = { value: 0 };
  const isDusk = theme.id.startsWith('biolume-dusk');
  const rand = seededRand(20261);

  const barkMat = new THREE.MeshStandardMaterial({
    map: barkTex.map,
    bumpMap: barkTex.bumpMap,
    bumpScale: 0.45,
    roughness: 0.88,
    color: isDusk ? '#6a7875' : '#b89c7c',
  });
  const cypressBarkMat = new THREE.MeshStandardMaterial({
    map: barkTex.map,
    bumpMap: barkTex.bumpMap,
    bumpScale: 0.5,
    roughness: 0.9,
    color: isDusk ? '#5a6b66' : '#9a876f',
  });

  const leafMat = new THREE.MeshStandardMaterial({
    map: textures.leafCluster,
    color: new THREE.Color(isDusk ? '#65c2ab' : '#dce8cc'),
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.78,
    metalness: 0.0,
  });
  applyWindSway(leafMat, uTime, 0.9, 0.9, 'leaf');

  const palmMat = new THREE.MeshStandardMaterial({
    map: textures.palmFrond,
    color: new THREE.Color(isDusk ? '#5cb89f' : '#e6f0d0'),
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.72,
  });
  applyWindSway(palmMat, uTime, 0.7, 1.15, 'palm');

  const fernMat = new THREE.MeshStandardMaterial({
    map: textures.fernFrond,
    color: new THREE.Color(isDusk ? '#5ad4be' : '#e2efd0'),
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.75,
  });
  applyWindSway(fernMat, uTime, 0.28, 1.4, 'fern');

  const reedMat = new THREE.MeshStandardMaterial({
    map: textures.reedClump,
    color: new THREE.Color(isDusk ? '#6ec9ae' : '#e8ebc8'),
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 0.85,
  });
  applyWindSway(reedMat, uTime, 0.52, 1.65, 'reed');

  const mossMat = new THREE.MeshStandardMaterial({
    map: textures.spanishMoss,
    color: new THREE.Color(isDusk ? '#75b5a8' : '#d8dec8'),
    alphaTest: 0.25,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    roughness: 0.92,
    depthWrite: false,
  });
  applyWindSway(mossMat, uTime, 0.65, 0.75, 'moss');

  const farCanopyMat = new THREE.MeshStandardMaterial({
    map: textures.leafCluster,
    color: new THREE.Color(theme.foliageDark ?? '#1c4a2b'),
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.9,
  });

  const shroomMat = new THREE.MeshStandardMaterial({
    color: isDusk ? '#38f7cf' : '#ffd166',
    emissive: isDusk ? '#26f0c8' : '#ff9e3d',
    emissiveIntensity: isDusk ? 1.4 : 0.25,
    roughness: 0.4,
  });

  mats.push(
    barkMat,
    cypressBarkMat,
    leafMat,
    palmMat,
    fernMat,
    reedMat,
    mossMat,
    farCanopyMat,
    shroomMat
  );

  const kapokTrunkGeo = new THREE.CylinderGeometry(2.6, 5.4, 110, 8);
  kapokTrunkGeo.translate(0, 52, 0);
  const buttressGeo = new THREE.ConeGeometry(4.8, 28, 5);
  buttressGeo.translate(0, 12, 0);
  const cypressTrunkGeo = new THREE.CylinderGeometry(1.7, 5.8, 72, 8);
  cypressTrunkGeo.translate(0, 34, 0);
  const palmTrunkGeo = new THREE.CylinderGeometry(0.55, 1.05, 30, 6);
  palmTrunkGeo.translate(0, 15, 0);
  const canopyCardGeo = createCurvedCardGeometry(34, 28, 4.5, false);
  const palmCardGeo = createCurvedCardGeometry(9.5, 21, 5.2, true);
  const fernCardGeo = createCurvedCardGeometry(4.6, 7.2, 2.6, true);
  const reedCardGeo = new THREE.PlaneGeometry(5.6, 8.2);
  reedCardGeo.translate(0, 3.8, 0);
  const mossCardGeo = new THREE.PlaneGeometry(9.5, 22);
  mossCardGeo.translate(0, -11, 0);
  const shroomGeo = new THREE.SphereGeometry(1.6, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55);

  geos.push(
    kapokTrunkGeo,
    buttressGeo,
    cypressTrunkGeo,
    palmTrunkGeo,
    canopyCardGeo,
    palmCardGeo,
    fernCardGeo,
    reedCardGeo,
    mossCardGeo,
    shroomGeo
  );

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  const kapokTransforms: { x: number; y: number; z: number; sc: number; ry: number }[] = [];
  const buttressMatrices: THREE.Matrix4[] = [];
  const canopyMatrices: { mat: THREE.Matrix4; shade: number }[] = [];
  const cypressTransforms: { x: number; y: number; z: number; sc: number; ry: number }[] = [];
  const mossMatrices: THREE.Matrix4[] = [];
  const shroomMatrices: THREE.Matrix4[] = [];

  // Keep temple plateau, waterfall face & central river-delta spawn sightline wide open
  const nearTemple = (x: number, z: number) => Math.hypot(x - -235, z - -255) < 76;
  const nearWaterfall = (x: number, z: number) =>
    Math.hypot(x - (getRiverCenterX(-430) - 24), z - -438) < 62;
  const inRiver = (x: number, z: number, pad: number) =>
    Math.abs(x - getRiverCenterX(z)) < getRiverWidth(z) * 0.5 + pad;
  const inSpawnCorridor = (x: number, z: number) =>
    Math.hypot(x, z - 20) < 62 || (Math.abs(x) < 34 && z > -130 && z < 80);

  // 1. Towering Kapok Emergent Trees (Canopy Grove + dense mid/outer jungle)
  for (let attempt = 0; attempt < 900 && kapokTransforms.length < 165; attempt++) {
    const r = 56 + Math.sqrt(rand()) * 365;
    const a = rand() * Math.PI * 2;
    const tx = Math.cos(a) * r;
    const tz = Math.sin(a) * r;
    if (inRiver(tx, tz, 14) || inSpawnCorridor(tx, tz) || nearTemple(tx, tz) || nearWaterfall(tx, tz)) continue;
    const zone = getZone(tx, tz);
    if (zone === 'delta' && r < 185 && rand() < 0.72) continue;
    if (zone === 'swamp' && rand() < 0.75) continue;

    const ty = getTerrainHeight(tx, tz) - 2.0;
    const sc = (zone === 'canopy' ? 0.85 : 0.72) + rand() * 0.56;
    const ry = rand() * Math.PI * 2;
    kapokTransforms.push({ x: tx, y: ty, z: tz, sc, ry });

    if (perchSpots.length < 14 && r < 190 && rand() < 0.55) {
      perchSpots.push(new THREE.Vector3(tx + Math.cos(ry) * 4.8 * sc, ty + 9.2 * sc, tz + Math.sin(ry) * 4.8 * sc));
    }

    // Flared buttress roots
    for (let b = 0; b < 3; b++) {
      const ba = ry + (b / 3) * Math.PI * 2 + rand() * 0.4;
      dummy.position.set(tx + Math.cos(ba) * 3.8 * sc, ty + 1, tz + Math.sin(ba) * 3.8 * sc);
      dummy.rotation.set(Math.sin(ba) * 0.36, ba, -Math.cos(ba) * 0.36);
      dummy.scale.set(sc, sc * (0.85 + rand() * 0.35), sc);
      dummy.updateMatrix();
      buttressMatrices.push(dummy.matrix.clone());
    }

    // Layered crossed curved leaf-card canopy crown (7 lush cards per tree)
    const crownY = ty + 88 * sc;
    for (let c = 0; c < 7; c++) {
      const ca = (c / 7) * Math.PI * 2 + rand() * 0.4;
      const distOut = c === 0 ? 0 : (11 + rand() * 14) * sc;
      const lift = c === 0 ? 11 * sc : (rand() - 0.35) * 14 * sc;
      dummy.position.set(tx + Math.cos(ca) * distOut, crownY + lift, tz + Math.sin(ca) * distOut);
      dummy.rotation.set(-0.55 - rand() * 0.65, ca + Math.PI * 0.5, (rand() - 0.5) * 0.45);
      dummy.scale.setScalar(sc * (0.95 + rand() * 0.58));
      dummy.updateMatrix();
      canopyMatrices.push({ mat: dummy.matrix.clone(), shade: 0.72 + (c === 0 ? 0.34 : rand() * 0.32) });
    }

    // Bracket glowing mushrooms on trunks visible near serpent height
    if (r < 280 && (isDusk || rand() < 0.55)) {
      const ma = rand() * Math.PI * 2;
      dummy.position.set(tx + Math.cos(ma) * 4.5 * sc, ty + 6 + rand() * 16, tz + Math.sin(ma) * 4.5 * sc);
      dummy.rotation.set(0, ma, 0);
      dummy.scale.setScalar(0.7 + rand() * 0.6);
      dummy.updateMatrix();
      shroomMatrices.push(dummy.matrix.clone());
    }
  }

  // 2. Cypress / Mangrove Swamp Trees + Spanish Moss Curtains
  for (let attempt = 0; attempt < 700 && cypressTransforms.length < 115; attempt++) {
    const pickSwamp = rand() < 0.72;
    let tx: number;
    let tz: number;
    if (pickSwamp) {
      tx = -360 + rand() * 290;
      tz = -40 + rand() * 340;
    } else {
      tz = -360 + rand() * 720;
      const side = rand() < 0.5 ? -1 : 1;
      tx = getRiverCenterX(tz) + side * (getRiverWidth(tz) * 0.55 + 14 + rand() * 24);
    }
    if (inRiver(tx, tz, 12) || inSpawnCorridor(tx, tz) || nearTemple(tx, tz) || nearWaterfall(tx, tz) || Math.hypot(tx, tz) > 410) continue;

    const ty = Math.max(getTerrainHeight(tx, tz), waterY - 0.6) - 1.5;
    const sc = 0.78 + rand() * 0.52;
    const ry = rand() * Math.PI * 2;
    cypressTransforms.push({ x: tx, y: ty, z: tz, sc, ry });

    const crownY = ty + 62 * sc;
    for (let c = 0; c < 4; c++) {
      const ca = (c / 4) * Math.PI * 2 + rand() * 0.5;
      dummy.position.set(tx + Math.cos(ca) * 9 * sc, crownY + (rand() - 0.4) * 10 * sc, tz + Math.sin(ca) * 9 * sc);
      dummy.rotation.set(-0.6 - rand() * 0.5, ca, (rand() - 0.5) * 0.35);
      dummy.scale.setScalar(sc * (0.78 + rand() * 0.38));
      dummy.updateMatrix();
      canopyMatrices.push({ mat: dummy.matrix.clone(), shade: 0.62 + rand() * 0.28 });
    }

    // Dangling Spanish moss curtains hanging from swamp limbs
    for (let m = 0; m < 3; m++) {
      const ma = rand() * Math.PI * 2;
      const mr = (6 + rand() * 11) * sc;
      dummy.position.set(tx + Math.cos(ma) * mr, crownY - 2 * sc, tz + Math.sin(ma) * mr);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.set(sc * (0.75 + rand() * 0.5), sc * (0.8 + rand() * 0.65), 1);
      dummy.updateMatrix();
      mossMatrices.push(dummy.matrix.clone());
    }
  }

  // Build Kapok trunks InstancedMesh
  const kapokInst = new THREE.InstancedMesh(kapokTrunkGeo, barkMat, kapokTransforms.length);
  kapokInst.castShadow = true;
  kapokInst.receiveShadow = true;
  kapokTransforms.forEach((t, i) => {
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set((rand() - 0.5) * 0.06, t.ry, (rand() - 0.5) * 0.06);
    dummy.scale.setScalar(t.sc);
    dummy.updateMatrix();
    kapokInst.setMatrixAt(i, dummy.matrix);
  });
  kapokInst.instanceMatrix.needsUpdate = true;
  group.add(kapokInst);

  // Build Buttress roots InstancedMesh
  const buttressInst = new THREE.InstancedMesh(buttressGeo, barkMat, buttressMatrices.length);
  buttressInst.castShadow = true;
  buttressInst.receiveShadow = true;
  buttressMatrices.forEach((m, i) => buttressInst.setMatrixAt(i, m));
  buttressInst.instanceMatrix.needsUpdate = true;
  group.add(buttressInst);

  // Build Cypress trunks InstancedMesh
  const cypressInst = new THREE.InstancedMesh(cypressTrunkGeo, cypressBarkMat, cypressTransforms.length);
  cypressInst.castShadow = true;
  cypressInst.receiveShadow = true;
  cypressTransforms.forEach((t, i) => {
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set((rand() - 0.5) * 0.08, t.ry, (rand() - 0.5) * 0.08);
    dummy.scale.setScalar(t.sc);
    dummy.updateMatrix();
    cypressInst.setMatrixAt(i, dummy.matrix);
  });
  cypressInst.instanceMatrix.needsUpdate = true;
  group.add(cypressInst);

  // Build Canopy alpha-cutout leaf cards InstancedMesh
  const canopyInst = new THREE.InstancedMesh(canopyCardGeo, leafMat, canopyMatrices.length);
  canopyInst.castShadow = true;
  const baseLeafColor = new THREE.Color(theme.foliageBright ?? '#6ea844');
  const darkLeafColor = new THREE.Color(theme.foliageDark ?? '#1c4223');
  canopyMatrices.forEach((entry, i) => {
    canopyInst.setMatrixAt(i, entry.mat);
    tmpColor.lerpColors(darkLeafColor, baseLeafColor, THREE.MathUtils.clamp((entry.shade - 0.55) / 0.55, 0, 1));
    canopyInst.setColorAt(i, tmpColor);
  });
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  group.add(canopyInst);

  // Build Spanish moss InstancedMesh
  if (mossMatrices.length > 0) {
    const mossInst = new THREE.InstancedMesh(mossCardGeo, mossMat, mossMatrices.length);
    mossMatrices.forEach((m, i) => mossInst.setMatrixAt(i, m));
    mossInst.instanceMatrix.needsUpdate = true;
    group.add(mossInst);
  }

  // Build glowing bracket mushrooms
  if (shroomMatrices.length > 0) {
    const shroomInst = new THREE.InstancedMesh(shroomGeo, shroomMat, shroomMatrices.length);
    shroomMatrices.forEach((m, i) => shroomInst.setMatrixAt(i, m));
    shroomInst.instanceMatrix.needsUpdate = true;
    group.add(shroomInst);
  }

  // 3. Tropical Palms lining the River Delta, sandbars, and sunlit openings
  const palmTransforms: { x: number; y: number; z: number; sc: number; ry: number; tilt: number }[] = [];
  for (let attempt = 0; attempt < 550 && palmTransforms.length < 120; attempt++) {
    let px: number;
    let pz: number;
    if (rand() < 0.65) {
      pz = -260 + rand() * 580;
      const side = rand() < 0.5 ? -1 : 1;
      px = getRiverCenterX(pz) + side * (getRiverWidth(pz) * 0.5 + 4 + rand() * 44);
    } else {
      const r = 32 + rand() * 340;
      const a = rand() * Math.PI * 2;
      px = Math.cos(a) * r;
      pz = Math.sin(a) * r;
    }
    if (inRiver(px, pz, 7) || inSpawnCorridor(px, pz) || nearTemple(px, pz) || nearWaterfall(px, pz)) continue;
    const py = getTerrainHeight(px, pz) - 0.8;
    if (py < waterY - 0.3) continue;
    palmTransforms.push({
      x: px,
      y: py,
      z: pz,
      sc: 0.72 + rand() * 0.62,
      ry: rand() * Math.PI * 2,
      tilt: 0.08 + rand() * 0.24,
    });
  }

  const palmTrunkInst = new THREE.InstancedMesh(palmTrunkGeo, barkMat, palmTransforms.length);
  palmTrunkInst.castShadow = true;
  const frondsPerPalm = 6;
  const palmFrondInst = new THREE.InstancedMesh(palmCardGeo, palmMat, palmTransforms.length * frondsPerPalm);
  palmFrondInst.castShadow = true;
  let fIdx = 0;
  palmTransforms.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(Math.sin(p.ry) * p.tilt, p.ry, Math.cos(p.ry) * p.tilt);
    dummy.scale.setScalar(p.sc);
    dummy.updateMatrix();
    palmTrunkInst.setMatrixAt(i, dummy.matrix);

    const topX = p.x + Math.cos(p.ry) * Math.sin(p.tilt) * 28 * p.sc;
    const topZ = p.z - Math.sin(p.ry) * Math.sin(p.tilt) * 28 * p.sc;
    const topY = p.y + Math.cos(p.tilt) * 28.5 * p.sc;
    for (let f = 0; f < frondsPerPalm; f++) {
      const fa = (f / frondsPerPalm) * Math.PI * 2 + p.ry + rand() * 0.25;
      dummy.position.set(topX, topY, topZ);
      dummy.rotation.set(0.75 + rand() * 0.35, fa, 0);
      dummy.scale.setScalar(p.sc * (0.9 + rand() * 0.3));
      dummy.updateMatrix();
      palmFrondInst.setMatrixAt(fIdx, dummy.matrix);
      fIdx += 1;
    }
  });
  palmTrunkInst.instanceMatrix.needsUpdate = true;
  palmFrondInst.instanceMatrix.needsUpdate = true;
  group.add(palmTrunkInst);
  group.add(palmFrondInst);

  // 4. Lush Understory Fern Rosettes carpeting the rainforest floor (alpha-cutout blades)
  const fernRosettes = 320;
  const bladesPerFern = 3;
  const fernInst = new THREE.InstancedMesh(fernCardGeo, fernMat, fernRosettes * bladesPerFern);
  fernInst.receiveShadow = true;
  let fernIdx = 0;
  for (let i = 0; i < fernRosettes; i++) {
    const r = 12 + Math.sqrt(rand()) * 365;
    const a = rand() * Math.PI * 2;
    const fx = Math.cos(a) * r;
    const fz = Math.sin(a) * r;
    if (inRiver(fx, fz, 2)) continue;
    const fy = getTerrainHeight(fx, fz) - 0.15;
    if (fy < waterY - 0.2) continue;
    const sc = 0.72 + rand() * 0.92;
    const rotBase = rand() * Math.PI * 2;
    tmpColor.lerpColors(darkLeafColor, baseLeafColor, 0.35 + rand() * 0.6);
    for (let b = 0; b < bladesPerFern; b++) {
      dummy.position.set(fx, fy, fz);
      dummy.rotation.set(0.68 + rand() * 0.28, rotBase + (b / bladesPerFern) * Math.PI * 2, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      fernInst.setMatrixAt(fernIdx, dummy.matrix);
      fernInst.setColorAt(fernIdx, tmpColor);
      fernIdx += 1;
    }
  }
  fernInst.count = fernIdx;
  fernInst.instanceMatrix.needsUpdate = true;
  if (fernInst.instanceColor) fernInst.instanceColor.needsUpdate = true;
  group.add(fernInst);

  // 5. Sawgrass / Everglades Reeds lining riverbanks, sandbars & swamp pools
  const reedClumps = 340;
  const reedInst = new THREE.InstancedMesh(reedCardGeo, reedMat, reedClumps * 2);
  let rIdx = 0;
  for (let i = 0; i < reedClumps; i++) {
    let rx: number;
    let rz: number;
    if (rand() < 0.7) {
      rz = -370 + rand() * 760;
      const side = rand() < 0.5 ? -1 : 1;
      const hw = getRiverWidth(rz) * 0.5;
      rx = getRiverCenterX(rz) + side * (hw - 4 + rand() * 20);
    } else {
      rx = -340 + rand() * 270;
      rz = -30 + rand() * 320;
    }
    if (Math.hypot(rx, rz - 28) < 22) continue;
    const ry = Math.max(getTerrainHeight(rx, rz), waterY - 0.55);
    if (ry > waterY + 5.0) continue;
    const sc = 0.75 + rand() * 0.85;
    const yaw = rand() * Math.PI;
    for (let c = 0; c < 2; c++) {
      dummy.position.set(rx, ry - 0.35, rz);
      dummy.rotation.set(0, yaw + c * Math.PI * 0.5, (rand() - 0.5) * 0.14);
      dummy.scale.set(sc, sc * (0.85 + rand() * 0.45), sc);
      dummy.updateMatrix();
      reedInst.setMatrixAt(rIdx, dummy.matrix);
      rIdx += 1;
    }
  }
  reedInst.count = rIdx;
  reedInst.instanceMatrix.needsUpdate = true;
  group.add(reedInst);

  // 6. Distant Mountain Treeline Canopy Ring (miles of hazy emerald jungle to the horizon)
  const farCount = 340;
  const farInst = new THREE.InstancedMesh(canopyCardGeo, farCanopyMat, farCount);
  for (let i = 0; i < farCount; i++) {
    const r = 420 + rand() * 360;
    const a = rand() * Math.PI * 2;
    const fx = Math.cos(a) * r;
    const fz = Math.sin(a) * r;
    const fy = getTerrainHeight(fx, fz) + 18 + rand() * 24;
    dummy.position.set(fx, fy, fz);
    dummy.rotation.set(-0.35 + (rand() - 0.5) * 0.4, rand() * Math.PI * 2, 0);
    dummy.scale.setScalar(1.9 + rand() * 1.9);
    dummy.updateMatrix();
    farInst.setMatrixAt(i, dummy.matrix);
    tmpColor.lerpColors(darkLeafColor, baseLeafColor, rand() * 0.55);
    farInst.setColorAt(i, tmpColor);
  }
  farInst.instanceMatrix.needsUpdate = true;
  if (farInst.instanceColor) farInst.instanceColor.needsUpdate = true;
  group.add(farInst);

  return {
    group,
    perchSpots,
    update: (time) => {
      uTime.value = time;
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

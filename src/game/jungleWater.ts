import * as THREE from 'three';
import { GalaxyTheme } from './types';

export interface RiverWaterHandle {
  group: THREE.Group;
  update: (time: number) => void;
  dispose: () => void;
}

export function buildJungleWaterSystem(params: {
  theme: GalaxyTheme;
  waterY: number;
  terrainSize: number;
  getRiverCenterX: (z: number) => number;
  getRiverWidth: (z: number) => number;
  getTerrainHeight: (x: number, z: number) => number;
  waterfallTex: THREE.Texture;
  mistTex: THREE.Texture;
}): RiverWaterHandle {
  const {
    theme,
    waterY,
    terrainSize,
    getRiverCenterX,
    getRiverWidth,
    getTerrainHeight,
    waterfallTex,
    mistTex,
  } = params;

  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const isDusk = theme.id.startsWith('biolume-dusk');

  // Single continuous water plane across the whole valley basin — zero overlapping edges
  // or abrupt river-border polygons; shoreline feathers smoothly everywhere via aDepth.
  const waterSpan = 1040;
  const waterSegs = 160;
  const geo = new THREE.PlaneGeometry(waterSpan, waterSpan, waterSegs, waterSegs);
  geo.rotateX(-Math.PI / 2);
  const posAttr = geo.attributes.position;
  const depthArr = new Float32Array(posAttr.count);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    posAttr.setY(i, waterY);
    depthArr[i] = waterY - getTerrainHeight(x, z);
  }
  geo.setAttribute('aDepth', new THREE.BufferAttribute(depthArr, 1));
  geo.computeVertexNormals();
  geos.push(geo);

  const waterMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uShallowColor: { value: new THREE.Color(isDusk ? '#196966' : '#266b5f') },
      uDeepColor: { value: new THREE.Color(isDusk ? '#071d24' : '#0c2b26') },
      uSkyColor: { value: new THREE.Color(theme.skyHorizon ?? '#a9c9a2') },
      uSunColor: { value: new THREE.Color(theme.sunColor ?? '#ffeab0') },
      uSunDir: { value: new THREE.Vector3(0.42, isDusk ? 0.36 : 0.48, -0.78).normalize() },
      uFogColor: { value: new THREE.Color(theme.fogHex) },
      uFogDensity: { value: theme.fogDensity ?? 0.00148 },
    },
    vertexShader: /* glsl */ `
      attribute float aDepth;
      varying vec3 vWorldPos;
      varying float vDepth;
      void main() {
        vDepth = aDepth;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uSkyColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vWorldPos;
      varying float vDepth;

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

      void main() {
        if (vDepth < -0.15) discard;
        vec2 wp = vWorldPos.xz;
        float w1 = noise2(wp * 0.095 + vec2(uTime * 0.14, -uTime * 0.45));
        float w2 = noise2(wp * 0.22 + vec2(-uTime * 0.16, -uTime * 0.32));
        float w3 = noise2(wp * 0.48 + vec2(uTime * 0.09, uTime * 0.2));
        float ripples = (w1 * 0.5 + w2 * 0.35 + w3 * 0.15) - 0.5;

        vec3 nrm = normalize(vec3(ripples * 0.36, 1.0, (w2 - w1) * 0.36));
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndv = clamp(dot(nrm, viewDir), 0.0001, 1.0);
        float fresnel = pow(1.0 - ndv, 3.4);

        float depthFactor = clamp(vDepth / 3.2, 0.0, 1.0);
        vec3 baseCol = mix(uShallowColor, uDeepColor, depthFactor);

        // Subtle sunlit underwater caustics in shallow banks
        float caustic = smoothstep(0.6, 0.9, noise2(wp * 0.26 + vec2(w1 * 1.4, -uTime * 0.22)));
        baseCol += vec3(0.16, 0.3, 0.22) * caustic * (1.0 - depthFactor) * 0.28;

        // Restrained moody Everglades sky reflection & sun glints
        vec3 col = mix(baseCol, uSkyColor * 0.72, fresnel * 0.45);
        vec3 halfVec = normalize(uSunDir + viewDir);
        float spec = pow(max(0.0001, dot(nrm, halfVec)), 96.0);
        col += uSunColor * spec * 0.85;

        // Delicate shoreline foam ribbon right where water meets mudbanks & sandbars
        float bankEdge = 1.0 - smoothstep(0.02, 0.55, max(0.0, vDepth) + ripples * 0.22);
        float foamBreak = smoothstep(0.36, 0.78, w2 + w3 * 0.45);
        float foam = bankEdge * foamBreak * smoothstep(0.0, 0.18, vDepth);
        col = mix(col, vec3(0.76, 0.88, 0.82), foam * 0.5);

        // Soft alpha feather into wet mudbanks
        float alpha = smoothstep(0.0, 0.38, vDepth) * mix(0.62, 0.94, depthFactor + fresnel * 0.35);
        alpha = max(alpha, foam * 0.48);

        float dist = length(cameraPosition - vWorldPos);
        float fogAmt = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, clamp(fogAmt, 0.0, 1.0));

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  mats.push(waterMat);
  group.add(new THREE.Mesh(geo, waterMat));

  // Floating scenic lily pads across the widened sunlit river delta
  const padGeo = new THREE.CylinderGeometry(1.7, 1.7, 0.08, 12, 1, false, 0.25, Math.PI * 1.85);
  const padMat = new THREE.MeshStandardMaterial({ color: '#3b8038', roughness: 0.62 });
  const padCount = 96;
  const padInst = new THREE.InstancedMesh(padGeo, padMat, padCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < padCount; i++) {
    const z = -260 + (i / padCount) * 620;
    const hw = getRiverWidth(z) * 0.42;
    const x = getRiverCenterX(z) + Math.sin(i * 4.31) * hw;
    dummy.position.set(x, waterY + 0.07, z);
    const s = 0.65 + (i % 4) * 0.34;
    dummy.scale.set(s, 1, s);
    dummy.rotation.set(0, i * 1.7, 0);
    dummy.updateMatrix();
    padInst.setMatrixAt(i, dummy.matrix);
  }
  padInst.instanceMatrix.needsUpdate = true;
  geos.push(padGeo);
  mats.push(padMat);
  group.add(padInst);

  // Cascading animated waterfall on the northern overgrown cliff ridge!
  const wfX = getRiverCenterX(-430) - 24;
  const wfZ = -448;
  const wfHeight = 108;
  const wfGeo = new THREE.PlaneGeometry(52, wfHeight, 1, 1);
  const wfMat = new THREE.MeshBasicMaterial({
    map: waterfallTex,
    color: isDusk ? '#8efae5' : '#e6fbff',
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  geos.push(wfGeo);
  mats.push(wfMat);
  const waterfallMesh = new THREE.Mesh(wfGeo, wfMat);
  waterfallMesh.position.set(wfX, waterY + wfHeight * 0.48, wfZ);
  waterfallMesh.rotation.y = 0.16;
  group.add(waterfallMesh);

  // Billowing waterfall base mist sprites
  const mistMat = new THREE.MeshBasicMaterial({
    map: mistTex,
    color: isDusk ? '#86ebd9' : '#e8f5ec',
    transparent: true,
    opacity: isDusk ? 0.36 : 0.46,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mistGeo = new THREE.PlaneGeometry(92, 58);
  geos.push(mistGeo);
  mats.push(mistMat);
  const mistSprites: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(mistGeo, mistMat);
    m.position.set(
      wfX + (i - 2.5) * 18,
      waterY + 14 + (i % 3) * 10,
      wfZ + 12 + (i % 2) * 16
    );
    m.rotation.y = (i - 2.5) * 0.12;
    group.add(m);
    mistSprites.push(m);
  }

  // Drifting low-lying humid valley mist sheets across Swamp & River Delta
  const valleyMistGeo = new THREE.PlaneGeometry(180, 180);
  valleyMistGeo.rotateX(-Math.PI / 2);
  const valleyMistMat = new THREE.MeshBasicMaterial({
    map: mistTex,
    color: isDusk ? '#64d4c6' : '#cfe5d2',
    transparent: true,
    opacity: isDusk ? 0.24 : 0.16,
    depthWrite: false,
  });
  geos.push(valleyMistGeo);
  mats.push(valleyMistMat);
  const valleyMistSpecs = [
    [-215, waterY + 2.8, 130, 1.35],
    [-165, waterY + 3.4, 25, 1.1],
    [130, waterY + 3.8, 170, 1.3],
    [220, waterY + 5.2, -110, 1.35],
    [-125, waterY + 4.0, -145, 1.15],
    [-40, waterY + 3.2, -260, 1.4],
    [15, waterY + 2.8, 255, 1.5],
  ];
  const valleyMists: { mesh: THREE.Mesh; baseX: number; baseZ: number; phase: number }[] = [];
  valleyMistSpecs.forEach(([mx, my, mz, sc], idx) => {
    const m = new THREE.Mesh(valleyMistGeo, valleyMistMat);
    m.position.set(mx, my, mz);
    m.scale.setScalar(sc);
    m.rotation.y = idx * 0.9;
    group.add(m);
    valleyMists.push({ mesh: m, baseX: mx, baseZ: mz, phase: idx * 1.3 });
  });

  return {
    group,
    update: (time) => {
      waterMat.uniforms.uTime.value = time;
      waterfallTex.offset.y = time * 0.58;
      for (let i = 0; i < mistSprites.length; i++) {
        const ms = mistSprites[i];
        ms.position.y = waterY + 12 + ((time * 4 + i * 7) % 24);
        ms.scale.setScalar(0.92 + Math.sin(time * 0.6 + i) * 0.14);
      }
      for (let i = 0; i < valleyMists.length; i++) {
        const vm = valleyMists[i];
        vm.mesh.position.x = vm.baseX + Math.sin(time * 0.08 + vm.phase) * 18;
        vm.mesh.position.z = vm.baseZ + Math.cos(time * 0.07 + vm.phase) * 14;
      }
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { getWorldTheme } from './galaxies';
import {
  ActiveFlightInput,
  GalaxyTheme,
  GamePhase,
  HudSnapshot,
  HudToast,
  MouseBubbleState,
  MouseEmote,
  POWERUP_DURATION,
  PowerupKind,
  RadarBlip,
  WaypointState,
  WorldMode,
} from './types';
import {
  buildAmbientDust,
  buildDeepStarfield,
  buildGalaxyPortal,
  buildHeroPlanet,
  buildMilkyWayDome,
  buildMineMesh,
  buildMouseRider,
  buildNebulaClouds,
  buildPowerupMesh,
  buildRocketMesh,
  buildSatelliteMesh,
  buildSecondaryPlanet,
  buildSerpentBody,
  buildSerpentHead,
  buildSpiralGalaxy,
  createAsteroidGeometry,
  MouseRiderHandle,
  PortalHandle,
  RocketHandle,
  SatelliteHandle,
  SerpentBodyHandle,
  SerpentHeadHandle,
  SkyDomeHandle,
  SpiralGalaxyHandle,
} from './worldBuilders';
import {
  AnimatedCritterHandle,
  buildButterflyMesh,
  buildCapuchinMonkeyMesh,
  buildGodRays,
  buildJungleCanopy,
  buildJungleFireflies,
  buildJungleFloorAndRiver,
  buildJungleObstacleMesh,
  buildJunglePowerupMesh,
  buildJungleSkyDome,
  buildMacawMesh,
  buildOrchidCoreMesh,
  buildSporePodMesh,
  buildTemplePortal,
  buildTreeFrogMesh,
  getJungleRiverCenterX,
  getJungleRiverWidth,
  getJungleTerrainHeight,
  getJungleZone,
  JUNGLE_ARENA_RADIUS,
  JUNGLE_RIVER_WATER_Y,
  JUNGLE_TERRAIN_SIZE,
  JungleCanopyHandle,
  JungleFloorHandle,
  JungleSkyHandle,
} from './jungleBuilders';
import { createJungleTexturePack, JungleTexturePack } from './jungleTextures';
import { buildJungleFoliage, JungleFoliageHandle } from './jungleFoliage';
import { buildJungleWaterSystem, RiverWaterHandle } from './jungleWater';
import {
  createBarkTexture,
  createFlareSpriteTexture,
  createMossGroundTexture,
  createStarSpriteTexture,
  createStoneTexture,
  createSunRayTexture,
  createWaterTexture,
} from './textures';
import { SpaceAudio } from './audio';

interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onToast: (toast: HudToast) => void;
  onFlash: (kind: 'warp' | 'hit') => void;
}

interface PathSample {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  dist: number;
}

interface CoreEntity {
  group: THREE.Group;
  ring: THREE.Mesh;
  pos: THREE.Vector3;
  phase: number;
  baseY: number;
}

interface PowerupEntity {
  group: THREE.Group;
  kind: PowerupKind;
  pos: THREE.Vector3;
  phase: number;
}

interface AsteroidEntity {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  radius: number;
  rotVel: THREE.Vector3;
}

interface MineEntity {
  group: THREE.Group;
  pos: THREE.Vector3;
  radius: number;
  phase: number;
  basePos: THREE.Vector3;
}

interface RocketEntity {
  handle: RocketHandle;
  orbitRadius: number;
  orbitSpeed: number;
  angle: number;
  elevation: number;
  tiltX: number;
  tiltZ: number;
  bobAmp: number;
  phase: number;
  trailAccum: number;
  nextPos: THREE.Vector3;
}

interface SatelliteEntity {
  handle: SatelliteHandle;
  orbitRadius: number;
  orbitSpeed: number;
  angle: number;
  elevation: number;
  tilt: number;
  tumble: THREE.Vector3;
  phase: number;
}

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  color: THREE.Color;
}

interface FlierEntity {
  handle: AnimatedCritterHandle;
  orbitRadius: number;
  orbitSpeed: number;
  angle: number;
  elevation: number;
  bobAmp: number;
  phase: number;
  nextPos: THREE.Vector3;
}

const ARENA_RADIUS = 162;
const INITIAL_SEGMENTS = 16;
const MAX_SEGMENTS = 64;
const SEGMENT_SPACING = 1.65;
const UNIT_Z = new THREE.Vector3(0, 0, 1);

function disposeObject3D(
  root: THREE.Object3D,
  shared: ReadonlySet<THREE.BufferGeometry | THREE.Material>
): void {
  const disposed = new Set<THREE.BufferGeometry | THREE.Material>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (!shared.has(obj.geometry) && !disposed.has(obj.geometry)) {
        disposed.add(obj.geometry);
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!shared.has(m) && !disposed.has(m)) {
          disposed.add(m);
          m.dispose();
        }
      }
    } else if (obj instanceof THREE.Sprite) {
      if (!shared.has(obj.material) && !disposed.has(obj.material)) {
        disposed.add(obj.material);
        obj.material.dispose();
      }
    }
  });
}
const COMBO_WINDOW = 6.2;
const HIGH_SCORE_KEY = 'ophidia_high_score_v1';
const WORLD_MODE_KEY = 'ophidia_world_mode_v1';
const PARTICLE_COUNT = 520;

const EMOTE_META: Record<MouseEmote, { emoji: string; label: string; duration: number; color: string }> = {
  cool: { emoji: '😎', label: 'Cruising', duration: 0, color: '#7efaff' },
  joy: { emoji: '🤩', label: 'Star Flip!', duration: 2.35, color: '#ffd975' },
  hype: { emoji: '🔥', label: 'Turbo Mode!', duration: 2.55, color: '#ff8a3d' },
  shock: { emoji: '😱', label: 'Hold On!', duration: 2.25, color: '#ff5d80' },
  party: { emoji: '🥳', label: 'Victory Spin!', duration: 2.75, color: '#5efcc6' },
  love: { emoji: '🫶', label: 'Hey Pilot!', duration: 2.6, color: '#ff8cc6' },
  peace: { emoji: '✌️', label: 'Peace Out!', duration: 2.65, color: '#7cf7ff' },
};

export class GalaxySnakeEngine {
  private container: HTMLElement;
  private cb: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private outputPass: OutputPass;
  private audio = new SpaceAudio();
  private sharedEntityResources = new Set<THREE.BufferGeometry | THREE.Material>();

  private starTex: THREE.CanvasTexture;
  private flareTex: THREE.CanvasTexture;

  // World groups
  private worldGroup = new THREE.Group();
  private entitiesGroup = new THREE.Group();
  private serpentGroup = new THREE.Group();
  private skyDomeHandle: SkyDomeHandle | null = null;
  private galaxyHandle: SpiralGalaxyHandle | null = null;
  private companionGalaxies: SpiralGalaxyHandle[] = [];
  private starfield: THREE.Points | null = null;
  private ambientDust: THREE.Points | null = null;
  private nebulaHandle: { group: THREE.Group; dispose: () => void } | null = null;
  private planetHandle: { group: THREE.Group; dispose: () => void } | null = null;
  private secondaryPlanetHandle: { group: THREE.Group; dispose: () => void } | null = null;
  private rockets: RocketEntity[] = [];
  private satellites: SatelliteEntity[] = [];
  // Jungle environment & wildlife handles
  private jungleSkyHandle: JungleSkyHandle | null = null;
  private jungleFloorHandle: JungleFloorHandle | null = null;
  private jungleCanopyHandle: JungleCanopyHandle | null = null;
  private jungleFoliageHandle: JungleFoliageHandle | null = null;
  private jungleWaterHandle: RiverWaterHandle | null = null;
  private jungleTextures: JungleTexturePack | null = null;
  private godRaysHandle: { group: THREE.Group; update: (t: number) => void; dispose: () => void } | null = null;
  private fireflies: THREE.Points | null = null;
  private jungleFliers: FlierEntity[] = [];
  private junglePerchers: AnimatedCritterHandle[] = [];
  private barkTex: { map: THREE.Texture; bumpMap: THREE.Texture };
  private stoneTex: THREE.Texture;
  private waterTex: THREE.Texture;
  private rayTex: THREE.Texture;
  private groundTex: THREE.Texture | null = null;
  private portalHandle: PortalHandle | null = null;
  private ambientLight: THREE.AmbientLight;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private headLight: THREE.PointLight;

  // Speed streaks / warp tunnel
  private streakLines: THREE.LineSegments;
  private streakPositions: Float32Array;
  private streakSeeds: { x: number; y: number; z: number; len: number; speed: number }[] = [];

  // Serpent & Miniature Mouse Crew (Hero "Pippin" + 3 cute gray mouse buddies!)
  private headHandle: SerpentHeadHandle;
  private bodyHandle: SerpentBodyHandle;
  private mouseRider: MouseRiderHandle;
  private mouseBuddies: {
    handle: MouseRiderHandle;
    segIndex: number;
    delay: number;
    pos: THREE.Vector3;
    yaw: number;
    slotRight: number;
    slotBack: number;
    jungleScale: number;
    spaceScale: number;
    hopPhase: number;
  }[] = [];
  private walkPhase = 0;
  private segmentCount = INITIAL_SEGMENTS;
  private spinePositions: THREE.Vector3[] = [];
  private spineQuats: THREE.Quaternion[] = [];
  private segmentFins: (THREE.Mesh | null)[] = [];
  private history: PathSample[] = [];
  private totalTravelDist = 0;
  private finGeo: THREE.ConeGeometry;
  private finMat: THREE.MeshStandardMaterial;
  private jawOpenTimer = 0;
  private forceTongueFlag = false;

  // Shared entity resources
  private coreGeo: THREE.OctahedronGeometry;
  private coreRingGeo: THREE.TorusGeometry;
  private coreMat: THREE.MeshStandardMaterial;
  private coreRingMat: THREE.MeshBasicMaterial;
  private asteroidMat: THREE.MeshStandardMaterial;

  // Dynamic entities
  private cores: CoreEntity[] = [];
  private powerups: PowerupEntity[] = [];
  private asteroids: AsteroidEntity[] = [];
  private mines: MineEntity[] = [];
  private portalActive = false;
  private portalPos = new THREE.Vector3();

  // Particle system pool
  private particles: Particle[] = [];
  private particlePoints: THREE.Points;
  private particlePosArr: Float32Array;
  private particleColArr: Float32Array;

  // State
  private phase: GamePhase = 'menu';
  private worldMode: WorldMode = 'jungle';
  private galaxyIndex = 0;
  private theme: GalaxyTheme = getWorldTheme('jungle', 0);
  private score = 0;
  private highScore = 0;
  private isNewRecord = false;
  private combo = 0;
  private bestCombo = 0;
  private comboTimer = 0;
  private coresCollected = 0;
  private totalCoresRun = 0;
  private galaxiesCrossed = 0;
  private boost = 100;
  private isBoosting = false;
  private isBraking = false;
  private hasShield = false;
  private invulnTimer = 0;
  private magnetTimer = 0;
  private surgeTimer = 0;
  private deathReason = '';
  private bannerNonce = 0;
  private toastId = 0;

  // Mouse Rider Emote & Cinematic Camera State
  private currentEmote: MouseEmote = 'cool';
  private emoteTimer = 0;
  private emoteDuration = 1.65;
  private emotePulseKey = 0;
  private nearMissCooldown = 0;
  private boostEmoteCooldown = 0;
  private warpTimer = 0;
  private warpSwitched = false;

  // Flight kinematics
  private headPos = new THREE.Vector3(0, 0, 40);
  private headQuat = new THREE.Quaternion();
  private yaw = 0;
  private pitch = 0;
  private bankRoll = 0;
  private currentSpeed = 28;
  private turnYawVel = 0;
  private turnPitchVel = 0;

  // Camera smoothing
  private camPos = new THREE.Vector3(0, 10, 70);
  private camLookAt = new THREE.Vector3(0, 0, 20);
  private camShake = 0;

  // Controls
  private keys = new Set<string>();
  private virtualInput: ActiveFlightInput = {
    up: false,
    down: false,
    left: false,
    right: false,
    boost: false,
    brake: false,
  };
  private lastActiveInput: ActiveFlightInput = {
    up: false,
    down: false,
    left: false,
    right: false,
    boost: false,
    brake: false,
  };
  private pointerMode = false;
  private pointerActive = false;
  private pointerX = 0; // -1..1
  private pointerY = 0; // -1..1
  private invertPitch = false;
  private turnSensitivity = 1.0;

  // Loop
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private hudAccum = 0;
  private trailAccum = 0;
  private disposed = false;

  // Reusable temporaries
  private tmpVec = new THREE.Vector3();
  private tmpVec2 = new THREE.Vector3();
  private tmpVec3 = new THREE.Vector3();
  private tmpForward = new THREE.Vector3();
  private tmpRight = new THREE.Vector3();
  private tmpUp = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();
  private tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private tmpColor = new THREE.Color();
  private tmpVel = new THREE.Vector3();

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.cb = callbacks;

    try {
      const saved = Number(localStorage.getItem(HIGH_SCORE_KEY) || '0');
      if (Number.isFinite(saved) && saved > 0) this.highScore = saved;
      const savedMode = localStorage.getItem(WORLD_MODE_KEY);
      if (savedMode === 'space' || savedMode === 'jungle') {
        this.worldMode = savedMode;
      } else {
        this.worldMode = 'jungle';
      }
    } catch {
      // ignore storage errors
    }
    this.theme = getWorldTheme(this.worldMode, 0);
    this.audio.setWorldMode(this.worldMode);

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.theme.bgHex);
    this.scene.fog = new THREE.FogExp2(this.theme.fogHex, 0.0022);

    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.5, 2600);
    this.camera.position.copy(this.camPos);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.48, // crisp controlled glow without washout
      0.42, // tight radius
      0.46 // threshold preserves metallic scales & crisp stars
    );
    this.composer.addPass(this.bloomPass);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    // Textures
    this.starTex = createStarSpriteTexture();
    this.flareTex = createFlareSpriteTexture();
    this.barkTex = createBarkTexture();
    this.stoneTex = createStoneTexture();
    this.waterTex = createWaterTexture();
    this.rayTex = createSunRayTexture();

    // Lighting
    this.ambientLight = new THREE.AmbientLight('#8fb0ff', 0.42);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight('#d9f0c8', '#2a4224', 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fff0d4', 1.65);
    this.keyLight.position.set(120, 140, 80);
    this.keyLight.castShadow = false;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 20;
    this.keyLight.shadow.camera.far = 420;
    this.keyLight.shadow.camera.left = -165;
    this.keyLight.shadow.camera.right = 165;
    this.keyLight.shadow.camera.top = 165;
    this.keyLight.shadow.camera.bottom = -165;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight('#4be0ff', 0.9);
    this.rimLight.position.set(-140, -60, -120);
    this.scene.add(this.rimLight);

    this.headLight = new THREE.PointLight('#32f5e6', 5.5, 38, 1.4);
    this.scene.add(this.headLight);

    this.scene.add(this.worldGroup);
    this.scene.add(this.entitiesGroup);
    this.scene.add(this.serpentGroup);

    // Shared entity geometries/materials
    this.coreGeo = new THREE.OctahedronGeometry(1.45, 0);
    this.coreRingGeo = new THREE.TorusGeometry(2.35, 0.1, 8, 36);
    this.coreMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#ffbe4a',
      emissiveIntensity: 2.0,
      metalness: 0.35,
      roughness: 0.1,
    });
    this.coreRingMat = new THREE.MeshBasicMaterial({
      color: '#ffe599',
      transparent: true,
      opacity: 0.85,
    });
    this.asteroidMat = new THREE.MeshStandardMaterial({
      color: '#6b7591',
      emissive: '#14192b',
      emissiveIntensity: 0.35,
      roughness: 0.88,
      metalness: 0.25,
      flatShading: true,
    });
    this.sharedEntityResources.add(this.coreGeo);
    this.sharedEntityResources.add(this.coreRingGeo);
    this.sharedEntityResources.add(this.coreMat);
    this.sharedEntityResources.add(this.coreRingMat);
    this.sharedEntityResources.add(this.asteroidMat);

    // Build realistic Serpent + Miniature Mouse Crew perched along neck/spine!
    this.headHandle = buildSerpentHead(this.theme);
    this.serpentGroup.add(this.headHandle.group);

    this.bodyHandle = buildSerpentBody(MAX_SEGMENTS, 16, this.theme);
    this.serpentGroup.add(this.bodyHandle.mesh);

    this.mouseRider = buildMouseRider({ worldMode: this.worldMode });
    this.mouseRider.group.position.set(0, 0.72, 0.85);
    this.mouseRider.group.scale.setScalar(1.38);
    this.headHandle.group.add(this.mouseRider.group);

    // 3 cute small gray mouse buddies riding behind Pippin along the serpent's spine!
    const buddySpecs = [
      { segIndex: 1, spaceScale: 0.92, jungleScale: 1.38, slotRight: -2.5, slotBack: 4.1, furHex: '#a5aec0', vestHex: '#3f536e', scarfHex: '#32f5e6', delay: 0.08 },
      { segIndex: 3, spaceScale: 0.84, jungleScale: 1.24, slotRight: 2.6, slotBack: 4.9, furHex: '#949eb0', vestHex: '#4b456b', scarfHex: '#ffd975', delay: 0.16 },
      { segIndex: 5, spaceScale: 0.76, jungleScale: 1.12, slotRight: -0.2, slotBack: 7.4, furHex: '#b4bccb', vestHex: '#36585c', scarfHex: '#ff8cc6', delay: 0.24 },
    ];
    buddySpecs.forEach((b) => {
      const handle = buildMouseRider({
        isBuddy: true,
        furHex: b.furHex,
        vestHex: b.vestHex,
        scarfHex: b.scarfHex,
        worldMode: this.worldMode,
      });
      handle.group.scale.setScalar(this.worldMode === 'jungle' ? b.jungleScale : b.spaceScale);
      this.serpentGroup.add(handle.group);
      this.mouseBuddies.push({
        handle,
        segIndex: b.segIndex,
        delay: b.delay,
        pos: new THREE.Vector3(),
        yaw: 0,
        slotRight: b.slotRight,
        slotBack: b.slotBack,
        jungleScale: b.jungleScale,
        spaceScale: b.spaceScale,
        hopPhase: b.delay * 18,
      });
    });
    this.syncCrewAttachment();

    this.finGeo = new THREE.ConeGeometry(0.24, 1.35, 4);
    this.finGeo.rotateX(Math.PI * 0.34);

    this.finMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(this.theme.snakeFin),
      emissive: new THREE.Color(this.theme.snakeFin),
      emissiveIntensity: 1.0,
      roughness: 0.22,
      metalness: 0.42,
    });

    // Pre-build matching mode portal (hidden until charged)
    this.portalHandle = this.createPortalForMode(this.theme);
    this.portalHandle.group.visible = false;
    this.entitiesGroup.add(this.portalHandle.group);

    // Build speed streaks
    const streakCount = 200;
    this.streakPositions = new Float32Array(streakCount * 2 * 3);
    for (let i = 0; i < streakCount; i++) {
      this.streakSeeds.push({
        x: (Math.random() - 0.5) * 140,
        y: (Math.random() - 0.5) * 100,
        z: -Math.random() * 180,
        len: 3 + Math.random() * 7,
        speed: 0.75 + Math.random() * 0.65,
      });
    }
    const streakGeo = new THREE.BufferGeometry();
    streakGeo.setAttribute('position', new THREE.BufferAttribute(this.streakPositions, 3));
    const streakMat = new THREE.LineBasicMaterial({
      color: '#bfe8ff',
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.streakLines = new THREE.LineSegments(streakGeo, streakMat);
    this.scene.add(this.streakLines);

    // Build pooled particle system
    this.particlePosArr = new Float32Array(PARTICLE_COUNT * 3);
    this.particleColArr = new Float32Array(PARTICLE_COUNT * 3);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        color: new THREE.Color('#ffffff'),
      });
      this.particlePosArr[i * 3 + 1] = -9999;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.particlePosArr, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(this.particleColArr, 3));
    const pMat = new THREE.PointsMaterial({
      size: 1.55,
      map: this.starTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.particlePoints = new THREE.Points(pGeo, pMat);
    this.scene.add(this.particlePoints);

    // Build initial galaxy sector & serpent
    this.buildGalaxyEnvironment(this.theme);
    this.resetSerpentPose(INITIAL_SEGMENTS);
    this.populateSectorEntities(this.theme);

    this.bindEvents();
    this.emitHud();

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
  }

  private handleWindowBlur = (): void => {
    this.keys.clear();
    this.pointerActive = false;
    this.clearVirtualInput();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.keys.clear();
      this.pointerActive = false;
      this.clearVirtualInput();
    }
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (code === 'KeyP' || code === 'Escape') {
      if (this.phase === 'playing') this.pause();
      else if (this.phase === 'paused') this.resume();
      return;
    }

    if (code === 'Enter' && (this.phase === 'menu' || this.phase === 'gameover')) {
      this.startNewRun();
      return;
    }

    if (this.phase === 'playing') {
      if (code === 'Digit1') { this.triggerMouseEmote('joy', true); return; }
      if (code === 'Digit2') { this.triggerMouseEmote('hype', true); return; }
      if (code === 'Digit3') { this.triggerMouseEmote('shock', true); return; }
      if (code === 'Digit4') { this.triggerMouseEmote('party', true); return; }
      if (code === 'Digit5') { this.triggerMouseEmote('love', true); return; }
      if (code === 'Digit6') { this.triggerMouseEmote('peace', true); return; }
    }

    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerX = THREE.MathUtils.clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    this.pointerY = THREE.MathUtils.clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    if (e.button === 0) {
      this.pointerActive = true;
      this.handlePointerMove(e);
    }
  };

  private handlePointerUp = (): void => {
    this.pointerActive = false;
  };

  // ---------------- PUBLIC CONTROLS ----------------

  public setWorldMode(mode: WorldMode): void {
    if (this.worldMode === mode) return;
    this.worldMode = mode;
    try {
      localStorage.setItem(WORLD_MODE_KEY, mode);
    } catch {
      // ignore storage errors
    }
    this.galaxyIndex = 0;
    this.theme = getWorldTheme(this.worldMode, 0);
    this.audio.setWorldMode(this.worldMode);
    this.audio.setGalaxyRoot(this.theme.rootMidi);

    // Swap mouse crew outfits & snake vs free-roam attachment immediately
    this.mouseRider.setGearMode(mode);
    this.mouseBuddies.forEach((b) => b.handle.setGearMode(mode));
    this.syncCrewAttachment();

    // Swap portal mesh style for active mode
    if (this.portalHandle) {
      this.entitiesGroup.remove(this.portalHandle.group);
      this.portalHandle.dispose();
    }
    this.portalHandle = this.createPortalForMode(this.theme);
    this.portalHandle.group.visible = false;
    this.entitiesGroup.add(this.portalHandle.group);

    this.buildGalaxyEnvironment(this.theme);
    this.resetRunTransientState(0);
    this.resetSerpentPose(INITIAL_SEGMENTS);
    this.populateSectorEntities(this.theme);
    this.emitHud();
  }

  private resetRunTransientState(invulnSeconds: number): void {
    this.score = 0;
    this.isNewRecord = false;
    this.combo = 0;
    this.bestCombo = 0;
    this.comboTimer = 0;
    this.coresCollected = 0;
    this.totalCoresRun = 0;
    this.galaxiesCrossed = 0;
    this.boost = 100;
    this.isBoosting = false;
    this.isBraking = false;
    this.pointerActive = false;
    this.clearVirtualInput();
    this.lastActiveInput.up = false;
    this.lastActiveInput.down = false;
    this.lastActiveInput.left = false;
    this.lastActiveInput.right = false;
    this.lastActiveInput.boost = false;
    this.lastActiveInput.brake = false;
    this.hasShield = false;
    this.invulnTimer = invulnSeconds;
    this.magnetTimer = 0;
    this.surgeTimer = 0;
    this.deathReason = '';
    this.portalActive = false;
    this.warpTimer = 0;
    this.warpSwitched = false;
    this.camShake = 0;
    this.currentEmote = 'cool';
    this.emoteTimer = 0;
    this.emoteDuration = 1.65;
    this.nearMissCooldown = 0;
    this.boostEmoteCooldown = 0;
    this.jawOpenTimer = 0;
    this.forceTongueFlag = false;
    this.trailAccum = 0;
    this.hudAccum = 0;
    this.headHandle.shieldMesh.visible = false;
    this.headHandle.group.visible = true;
    this.bodyHandle.mesh.visible = true;
  }

  private syncCrewAttachment(): void {
    const isJungle = this.worldMode === 'jungle';
    if (isJungle) {
      this.headHandle.group.visible = false;
      this.bodyHandle.mesh.visible = false;
      this.segmentFins.forEach((fin) => {
        if (fin) fin.visible = false;
      });
      if (this.mouseRider.group.parent !== this.serpentGroup) {
        this.serpentGroup.add(this.mouseRider.group);
      }
      this.mouseRider.group.scale.setScalar(2.15);
      this.mouseBuddies.forEach((b) => {
        b.handle.group.scale.setScalar(b.jungleScale);
        b.handle.group.visible = true;
      });
    } else {
      this.headHandle.group.visible = true;
      this.bodyHandle.mesh.visible = true;
      if (this.mouseRider.group.parent !== this.headHandle.group) {
        this.headHandle.group.add(this.mouseRider.group);
      }
      this.mouseRider.group.position.set(0, 0.72, 0.85);
      this.mouseRider.group.rotation.set(0, 0, 0);
      this.mouseRider.group.scale.setScalar(1.38);
      this.mouseBuddies.forEach((b) => {
        b.handle.group.scale.setScalar(b.spaceScale);
      });
    }
  }

  private createPortalForMode(theme: GalaxyTheme): PortalHandle {
    if (theme.worldMode === 'jungle') {
      return buildTemplePortal(theme.accentHex, theme.armInnerColor, this.stoneTex);
    }
    return buildGalaxyPortal(theme.accentHex, theme.armOuterColor);
  }

  public startNewRun(): void {
    this.audio.unlock();
    this.galaxyIndex = 0;
    this.theme = getWorldTheme(this.worldMode, 0);
    this.resetRunTransientState(2.0);

    this.audio.setWorldMode(this.worldMode);
    this.audio.setGalaxyRoot(this.theme.rootMidi);
    this.buildGalaxyEnvironment(this.theme);
    this.resetSerpentPose(INITIAL_SEGMENTS);
    this.populateSectorEntities(this.theme);

    this.phase = 'playing';
    this.bannerNonce += 1;
    this.pushToast(
      this.worldMode === 'jungle'
        ? 'FREE ROAM — EXPLORE WITH YOUR MOUSE CREW'
        : 'COLLECT STAR CORES TO OPEN THE GATE',
      'gold'
    );
    this.emitHud();
  }

  public pause(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.clearVirtualInput();
    this.audio.setBoostIntensity(0);
    this.emitHud();
  }

  public resume(): void {
    if (this.phase !== 'paused') return;
    this.phase = 'playing';
    this.lastTime = performance.now();
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud();
  }

  public togglePointerMode(): void {
    this.pointerMode = !this.pointerMode;
    this.pushToast(this.pointerMode ? 'POINTER STEERING ON' : 'KEYBOARD STEERING ON', 'cyan');
    this.emitHud();
  }

  public toggleInvertPitch(): void {
    this.invertPitch = !this.invertPitch;
    this.emitHud();
  }

  public setTurnSensitivity(value: number): void {
    this.turnSensitivity = THREE.MathUtils.clamp(value, 0.6, 1.5);
    this.emitHud();
  }

  public setVirtualInput(key: keyof ActiveFlightInput, pressed: boolean): void {
    this.audio.unlock();
    this.virtualInput[key] = pressed;
    this.emitHud();
  }

  public triggerMouseEmote(emote: MouseEmote, playSound = true): void {
    if (emote === 'cool') {
      this.currentEmote = 'cool';
      this.emoteTimer = 0;
      return;
    }
    this.audio.unlock();
    const meta = EMOTE_META[emote];
    this.currentEmote = emote;
    this.emoteDuration = meta.duration;
    this.emoteTimer = meta.duration;
    this.emotePulseKey += 1;

    // Dramatic burst of cosmic sparkles around Pippin on every cinematic emote!
    const mouseWorld = this.tmpVec2;
    this.mouseRider.group.getWorldPosition(mouseWorld);
    this.spawnBurst(mouseWorld, meta.color, emote === 'party' ? 36 : 22, emote === 'hype' ? 18 : 13);

    if (emote === 'shock') {
      this.camShake = Math.max(this.camShake, 0.85);
    } else if (emote === 'hype') {
      this.camShake = Math.max(this.camShake, 0.45);
    }
    if (playSound) {
      this.audio.playMouseEmote(emote);
    }
    this.emitHud();
  }

  public clearVirtualInput(): void {
    this.virtualInput.up = false;
    this.virtualInput.down = false;
    this.virtualInput.left = false;
    this.virtualInput.right = false;
    this.virtualInput.boost = false;
    this.virtualInput.brake = false;
  }

  public returnToMenu(): void {
    this.phase = 'menu';
    this.audio.setBoostIntensity(0);
    this.keys.clear();
    this.resetRunTransientState(0);
    this.emitHud();
  }

  // ---------------- WORLD BUILDING ----------------

  private clearGalaxyEnvironment(): void {
    if (this.skyDomeHandle) {
      this.worldGroup.remove(this.skyDomeHandle.mesh);
      this.skyDomeHandle.dispose();
      this.skyDomeHandle = null;
    }
    if (this.galaxyHandle) {
      this.worldGroup.remove(this.galaxyHandle.group);
      this.galaxyHandle.dispose();
      this.galaxyHandle = null;
    }
    this.companionGalaxies.forEach((g) => {
      this.worldGroup.remove(g.group);
      g.dispose();
    });
    this.companionGalaxies = [];
    if (this.starfield) {
      this.worldGroup.remove(this.starfield);
      this.starfield.geometry.dispose();
      (this.starfield.material as THREE.Material).dispose();
      this.starfield = null;
    }
    if (this.ambientDust) {
      this.worldGroup.remove(this.ambientDust);
      this.ambientDust.geometry.dispose();
      (this.ambientDust.material as THREE.Material).dispose();
      this.ambientDust = null;
    }
    if (this.nebulaHandle) {
      this.worldGroup.remove(this.nebulaHandle.group);
      this.nebulaHandle.dispose();
      this.nebulaHandle = null;
    }
    if (this.planetHandle) {
      this.worldGroup.remove(this.planetHandle.group);
      this.planetHandle.dispose();
      this.planetHandle = null;
    }
    if (this.secondaryPlanetHandle) {
      this.worldGroup.remove(this.secondaryPlanetHandle.group);
      this.secondaryPlanetHandle.dispose();
      this.secondaryPlanetHandle = null;
    }
    this.rockets.forEach((r) => {
      this.worldGroup.remove(r.handle.group);
      r.handle.dispose();
    });
    this.rockets = [];
    this.satellites.forEach((s) => {
      this.worldGroup.remove(s.handle.group);
      s.handle.dispose();
    });
    this.satellites = [];

    // Clear Jungle world handles
    if (this.jungleSkyHandle) {
      this.worldGroup.remove(this.jungleSkyHandle.mesh);
      this.jungleSkyHandle.dispose();
      this.jungleSkyHandle = null;
    }
    if (this.jungleFloorHandle) {
      this.worldGroup.remove(this.jungleFloorHandle.group);
      this.jungleFloorHandle.dispose();
      this.jungleFloorHandle = null;
    }
    if (this.jungleCanopyHandle) {
      this.worldGroup.remove(this.jungleCanopyHandle.group);
      this.jungleCanopyHandle.dispose();
      this.jungleCanopyHandle = null;
    }
    if (this.jungleFoliageHandle) {
      this.worldGroup.remove(this.jungleFoliageHandle.group);
      this.jungleFoliageHandle.dispose();
      this.jungleFoliageHandle = null;
    }
    if (this.jungleWaterHandle) {
      this.worldGroup.remove(this.jungleWaterHandle.group);
      this.jungleWaterHandle.dispose();
      this.jungleWaterHandle = null;
    }
    if (this.jungleTextures) {
      this.jungleTextures.dispose();
      this.jungleTextures = null;
    }
    if (this.godRaysHandle) {
      this.worldGroup.remove(this.godRaysHandle.group);
      this.godRaysHandle.dispose();
      this.godRaysHandle = null;
    }
    if (this.fireflies) {
      this.worldGroup.remove(this.fireflies);
      this.fireflies.geometry.dispose();
      (this.fireflies.material as THREE.Material).dispose();
      this.fireflies = null;
    }
    if (this.groundTex) {
      this.groundTex.dispose();
      this.groundTex = null;
    }
    this.jungleFliers.forEach((f) => {
      this.worldGroup.remove(f.handle.group);
      f.handle.dispose();
    });
    this.jungleFliers = [];
    this.junglePerchers.forEach((p) => {
      this.worldGroup.remove(p.group);
      p.dispose();
    });
    this.junglePerchers = [];
  }

  private buildGalaxyEnvironment(theme: GalaxyTheme): void {
    this.clearGalaxyEnvironment();
    const isJungle = theme.worldMode === 'jungle';
    const isDusk = theme.id.startsWith('biolume-dusk');

    this.scene.background = new THREE.Color(theme.bgHex);
    this.scene.fog = new THREE.FogExp2(
      theme.fogHex,
      theme.fogDensity ?? (isJungle ? 0.0024 : 0.00052)
    );

    if (isJungle) {
      // Humid tropical sky-to-moss hemisphere bounce + soft directional sun shadows
      this.ambientLight.color.set(isDusk ? '#3c6d6b' : '#b8d4b5');
      this.ambientLight.intensity = isDusk ? 0.48 : 0.54;
      this.hemiLight.color.set(isDusk ? '#4a8f94' : '#e4f4d8');
      this.hemiLight.groundColor.set(isDusk ? '#1f3b32' : '#4a6b38');
      this.hemiLight.intensity = isDusk ? 0.78 : 1.28;
      this.keyLight.color.set(theme.sunColor ?? '#fff1b0');
      this.keyLight.intensity = isDusk ? 1.35 : 2.15;
      this.keyLight.castShadow = true;
      this.rimLight.color.set(theme.foliageBright ?? '#8ce949');
      this.rimLight.intensity = isDusk ? 0.72 : 0.62;
      this.headLight.intensity = isDusk ? 3.5 : 1.05;
      this.bloomPass.strength = isDusk ? 0.38 : 0.16;
      this.bloomPass.threshold = isDusk ? 0.58 : 0.85;

      // 1. Atmospheric tropical sky dome (radius 1320) with clouds & sun/moon disc
      this.jungleSkyHandle = buildJungleSkyDome(theme);
      this.worldGroup.add(this.jungleSkyHandle.mesh);

      // 2. Vertex-color splatted 1800x1800 valley terrain (wet mud, sandbars, moss, cliff rock)
      this.groundTex = createMossGroundTexture(
        theme.groundA ?? '#2b5e2c',
        theme.groundB ?? '#3d3320'
      );
      this.jungleFloorHandle = buildJungleFloorAndRiver(theme, this.groundTex);
      this.worldGroup.add(this.jungleFloorHandle.group);

      // 3. Procedural alpha-cutout foliage & mist textures
      this.jungleTextures = createJungleTexturePack();

      // 4. Reflective river shader with shoreline foam, waterfall cliff & drifting valley mist
      this.jungleWaterHandle = buildJungleWaterSystem({
        theme,
        waterY: JUNGLE_RIVER_WATER_Y,
        terrainSize: JUNGLE_TERRAIN_SIZE,
        getRiverCenterX: getJungleRiverCenterX,
        getRiverWidth: getJungleRiverWidth,
        getTerrainHeight: getJungleTerrainHeight,
        waterfallTex: this.jungleTextures.waterfall,
        mistTex: this.jungleTextures.mist,
      });
      this.worldGroup.add(this.jungleWaterHandle.group);

      // 5. Dense 4-zone InstancedMesh rainforest foliage with wind sway
      this.jungleFoliageHandle = buildJungleFoliage({
        theme,
        textures: this.jungleTextures,
        barkTex: this.barkTex,
        waterY: JUNGLE_RIVER_WATER_Y,
        getRiverCenterX: getJungleRiverCenterX,
        getRiverWidth: getJungleRiverWidth,
        getTerrainHeight: getJungleTerrainHeight,
        getZone: getJungleZone,
      });
      this.worldGroup.add(this.jungleFoliageHandle.group);

      // 6. Stepped stone temple complex, courtyard braziers & waterfall cliff outcrops
      this.jungleCanopyHandle = buildJungleCanopy(theme, this.barkTex, this.stoneTex);
      this.worldGroup.add(this.jungleCanopyHandle.group);

      // 7. Diagonal golden god-rays piercing the canopy & delta
      this.godRaysHandle = buildGodRays(theme, this.rayTex);
      this.worldGroup.add(this.godRaysHandle.group);

      // 8. Drifting golden pollen motes & glowing fireflies across the 380-unit valley
      this.fireflies = buildJungleFireflies(this.starTex, theme, 1800);
      this.worldGroup.add(this.fireflies);

      // 9. Living Jungle Wildlife Cast — Scarlet Macaws / Toucans soaring across the valley!
      for (let i = 0; i < 14; i++) {
        const handle = buildMacawMesh(i);
        handle.group.scale.setScalar(1.35 + (i % 3) * 0.28);
        this.worldGroup.add(handle.group);
        this.jungleFliers.push({
          handle,
          orbitRadius: i === 0 ? 52 : 64 + (i % 5) * 44,
          orbitSpeed: (i % 2 === 0 ? 1 : -1) * (0.09 + (i % 3) * 0.03),
          angle: i === 0 ? -1.15 : (i / 14) * Math.PI * 2,
          elevation: 18 + (i % 4) * 7.5,
          bobAmp: 3.5 + (i % 3) * 1.8,
          phase: i * 1.1,
          nextPos: new THREE.Vector3(),
        });
      }

      // 10. Iridescent Blue Morpho & Golden Butterflies fluttering above ferns & riverbanks
      const bColors = ['#3bc9db', '#ffd43b', '#ff8787', '#74c0fc', '#a9e34b'];
      for (let i = 0; i < 24; i++) {
        const handle = buildButterflyMesh(bColors[i % bColors.length], i * 0.9);
        handle.group.scale.setScalar(1.25 + (i % 3) * 0.32);
        this.worldGroup.add(handle.group);
        this.jungleFliers.push({
          handle,
          orbitRadius: 22 + (i % 6) * 28,
          orbitSpeed: (i % 2 === 0 ? -1 : 1) * (0.18 + (i % 4) * 0.04),
          angle: (i / 24) * Math.PI * 2,
          elevation: 4.5 + (i % 5) * 2.8,
          bobAmp: 2.2 + (i % 3) * 1.4,
          phase: i * 1.7,
          nextPos: new THREE.Vector3(),
        });
      }

      // 11. Perched Capuchin Monkeys & Red-Eyed Tree Frogs on trees & temple pillars
      const spots = [
        ...this.jungleCanopyHandle.perchSpots,
        ...this.jungleFoliageHandle.perchSpots,
      ];
      spots.forEach((spot, idx) => {
        const critter =
          idx % 2 === 0 ? buildCapuchinMonkeyMesh(idx) : buildTreeFrogMesh(idx);
        critter.group.position.copy(spot);
        critter.group.scale.setScalar(idx % 2 === 0 ? 2.4 : 2.1);
        critter.group.lookAt(0, spot.y, 0);
        this.worldGroup.add(critter.group);
        this.junglePerchers.push(critter);
      });
    } else {
      // Restore crisp Space lighting & bloom (disable shadows for Space)
      this.ambientLight.color.set('#8fb0ff');
      this.ambientLight.intensity = 0.42;
      this.hemiLight.intensity = 0;
      this.keyLight.intensity = 1.65;
      this.keyLight.castShadow = false;
      this.rimLight.intensity = 0.9;
      this.bloomPass.strength = 0.48;
      this.bloomPass.threshold = 0.46;

      // 1. 360° Procedural GLSL Milky Way Sky Dome
      this.skyDomeHandle = buildMilkyWayDome(theme);
      this.worldGroup.add(this.skyDomeHandle.mesh);

      // 2. Massive main spiral galaxy swept majestically across the upper-right horizon
      this.galaxyHandle = buildSpiralGalaxy(this.starTex, theme, {
        count: 14500,
        radius: 390,
        arms: 4,
        spin: 3.8,
        randomness: 0.78,
        verticalSpread: 16,
        includeAccretionCore: true,
      });
      this.galaxyHandle.group.position.set(165, -24, -345);
      this.galaxyHandle.group.rotation.x = 0.56;
      this.galaxyHandle.group.rotation.z = -0.26;
      this.worldGroup.add(this.galaxyHandle.group);

      // 3. 3 distant companion spiral galaxies visible in different sky quadrants
      const companions = [
        { pos: [290, 125, -340], rot: [0.95, 0.25, 0.22], r: 145, idxOffset: 1 },
        { pos: [-320, -105, 250], rot: [1.1, -0.35, 0.48], r: 125, idxOffset: 2 },
        { pos: [240, -135, 310], rot: [0.48, 0.62, -0.38], r: 115, idxOffset: 3 },
      ];
      companions.forEach((c) => {
        const cTheme = getWorldTheme('space', (this.galaxyIndex + c.idxOffset) % 5);
        const gh = buildSpiralGalaxy(this.starTex, cTheme, {
          count: 2400,
          radius: c.r,
          arms: 3,
          spin: 3.1,
          randomness: 0.78,
          verticalSpread: 10,
        });
        gh.group.position.set(c.pos[0], c.pos[1], c.pos[2]);
        gh.group.rotation.set(c.rot[0], c.rot[1], c.rot[2]);
        this.companionGalaxies.push(gh);
        this.worldGroup.add(gh.group);
      });

      // 4. Deep spectral starfield + drifting interstellar dust inside the flight arena
      this.starfield = buildDeepStarfield(this.starTex, theme.starTint, 4200);
      this.worldGroup.add(this.starfield);

      this.ambientDust = buildAmbientDust(this.starTex, theme, 1200);
      this.worldGroup.add(this.ambientDust);

      // 5. Layered volumetric nebula clouds
      this.nebulaHandle = buildNebulaClouds(theme);
      this.worldGroup.add(this.nebulaHandle.group);

      // 6. Hero ringed gas giant & secondary planet on opposite horizon
      this.planetHandle = buildHeroPlanet(theme, this.flareTex);
      this.worldGroup.add(this.planetHandle.group);

      this.secondaryPlanetHandle = buildSecondaryPlanet(theme);
      this.worldGroup.add(this.secondaryPlanetHandle.group);

      // 7. Cruising Deep-Space Rockets
      const rocketAccents = [theme.accentHex, '#ff6e4a', '#4bc6ff', '#ffd66b', '#4fffa8', '#ff85b3'];
      for (let i = 0; i < 6; i++) {
        const handle = buildRocketMesh(rocketAccents[i % rocketAccents.length], this.flareTex);
        const scale = 1.2 + (i % 3) * 0.28;
        handle.group.scale.setScalar(scale);
        this.worldGroup.add(handle.group);
        this.rockets.push({
          handle,
          orbitRadius: i === 0 ? 58 : 70 + (i % 4) * 32,
          orbitSpeed: (i % 2 === 0 ? 1 : -1) * (0.16 + (i % 3) * 0.045),
          angle: i === 0 ? -1.1 : (i / 6) * Math.PI * 2 + 0.3,
          elevation: i === 0 ? 8 : -24 + (i % 5) * 13,
          tiltX: i === 0 ? 0.12 : (i % 3 - 1) * 0.28,
          tiltZ: i === 0 ? -0.1 : (i % 2 === 0 ? 1 : -1) * 0.22,
          bobAmp: 5 + (i % 3) * 3.5,
          phase: i * 1.4,
          trailAccum: 0,
          nextPos: new THREE.Vector3(),
        });
      }

      // 8. Orbiting Sci-Fi Satellites
      for (let i = 0; i < 8; i++) {
        const handle = buildSatelliteMesh(theme.accentHex, this.flareTex);
        const scale = 1.05 + (i % 3) * 0.22;
        handle.group.scale.setScalar(scale);
        this.worldGroup.add(handle.group);
        this.satellites.push({
          handle,
          orbitRadius: i === 0 ? 54 : 60 + (i % 4) * 34,
          orbitSpeed: (i % 2 === 0 ? -1 : 1) * (0.04 + (i % 3) * 0.018),
          angle: i === 0 ? -2.05 : (i / 8) * Math.PI * 2 + 0.15,
          elevation: i === 0 ? 6 : -30 + (i % 5) * 16,
          tilt: i === 0 ? 0.08 : (i % 3 - 1) * 0.32,
          tumble: new THREE.Vector3(0.08 + (i % 2) * 0.06, 0.18 + (i % 3) * 0.05, 0.05),
          phase: i * 0.95,
        });
      }
    }

    // Update realistic serpent head & seamless lofted body textures/markings for this biome!
    this.headHandle.setTheme(theme);
    this.bodyHandle.setTheme(theme);
    this.finMat.color.set(theme.snakeFin);
    this.finMat.emissive.set(theme.snakeFin);
    this.finMat.emissiveIntensity = isJungle ? 0.05 : 1.0;
    this.headLight.color.set(theme.snakePrimary);
    if (!isJungle) {
      this.keyLight.color.set(theme.coreColor);
      this.rimLight.color.set(theme.accentHex);
    }
    (this.streakLines.material as THREE.LineBasicMaterial).color.set(
      isJungle ? theme.rayColor ?? '#fff2c4' : theme.starTint
    );

    if (this.portalHandle) {
      const nextTheme = getWorldTheme(this.worldMode, this.galaxyIndex + 1);
      this.portalHandle.setColors(nextTheme.accentHex, isJungle ? nextTheme.armInnerColor : nextTheme.armOuterColor);
      this.portalHandle.group.visible = false;
    }
  }

  private resetSerpentPose(segmentCount: number): void {
    this.segmentFins.forEach((f) => {
      if (f) this.serpentGroup.remove(f);
    });
    this.segmentFins = [];
    this.segmentCount = 0;
    this.spinePositions = [];
    this.spineQuats = [];

    const startX = 0;
    const startZ = 28;
    const startY =
      this.worldMode === 'jungle'
        ? Math.max(getJungleTerrainHeight(startX, startZ), JUNGLE_RIVER_WATER_Y) + 0.85
        : 0;
    this.headPos.set(startX, startY, startZ);
    this.yaw = 0;
    this.pitch = 0;
    this.bankRoll = 0;
    this.turnYawVel = 0;
    this.turnPitchVel = 0;
    this.currentSpeed = this.worldMode === 'jungle' ? 0 : this.theme.baseSpeed;
    this.headQuat.identity();
    this.walkPhase = 0;
    this.syncCrewAttachment();

    // Seed buddy positions right behind Pippin for Jungle free-roam squad
    this.mouseBuddies.forEach((b) => {
      const bx = startX + b.slotRight;
      const bz = startZ + b.slotBack;
      const by =
        this.worldMode === 'jungle'
          ? Math.max(getJungleTerrainHeight(bx, bz), JUNGLE_RIVER_WATER_Y) + 0.08
          : 0;
      b.pos.set(bx, by, bz);
      b.yaw = 0;
    });

    // Seed smooth initial trailing history behind the serpent (+Z), hugging terrain in Jungle!
    this.history = [];
    this.totalTravelDist = 0;
    const neededDist = MAX_SEGMENTS * SEGMENT_SPACING + 20;
    const steps = 260;
    for (let i = steps; i >= 0; i--) {
      const d = (i / steps) * neededDist;
      const hz = this.headPos.z + d;
      const hy =
        this.worldMode === 'jungle'
          ? Math.max(getJungleTerrainHeight(this.headPos.x, hz), JUNGLE_RIVER_WATER_Y) + 1.12
          : this.headPos.y;
      const p = new THREE.Vector3(this.headPos.x, hy, hz);
      this.history.push({
        pos: p,
        quat: new THREE.Quaternion(),
        dist: this.totalTravelDist - d,
      });
    }

    for (let i = 0; i < segmentCount; i++) {
      this.addSegmentMesh();
    }

    this.camPos.set(0, startY + 7.5, 51);
    this.camLookAt.set(0, startY + 0.5, 12);
    this.updateSerpentVisuals(0);
  }

  private addSegmentMesh(): void {
    if (this.segmentCount >= MAX_SEGMENTS) return;
    const idx = this.segmentCount;
    this.segmentCount += 1;
    this.spinePositions.push(new THREE.Vector3());
    this.spineQuats.push(new THREE.Quaternion());

    // Space-only subtle dorsal finlets (Jungle stays sleek realistic reptile!)
    if (idx % 3 === 1 && idx < 38) {
      const fin = new THREE.Mesh(this.finGeo, this.finMat);
      fin.visible = this.worldMode === 'space';
      this.serpentGroup.add(fin);
      this.segmentFins.push(fin);
    } else {
      this.segmentFins.push(null);
    }
  }

  private clearEntities(): void {
    this.cores.forEach((c) => {
      this.entitiesGroup.remove(c.group);
      disposeObject3D(c.group, this.sharedEntityResources);
    });
    this.cores = [];
    this.powerups.forEach((p) => {
      this.entitiesGroup.remove(p.group);
      disposeObject3D(p.group, this.sharedEntityResources);
    });
    this.powerups = [];
    this.asteroids.forEach((a) => {
      this.entitiesGroup.remove(a.mesh);
      disposeObject3D(a.mesh, this.sharedEntityResources);
    });
    this.asteroids = [];
    this.mines.forEach((m) => {
      this.entitiesGroup.remove(m.group);
      disposeObject3D(m.group, this.sharedEntityResources);
    });
    this.mines = [];
    this.portalActive = false;
    if (this.portalHandle) this.portalHandle.group.visible = false;
  }

  private populateSectorEntities(theme: GalaxyTheme): void {
    this.clearEntities();

    const isJungle = theme.worldMode === 'jungle';
    const coreCount = isJungle ? 14 : 10;
    for (let i = 0; i < coreCount; i++) {
      this.spawnStarCore(i === 0 ? 44 : i === 1 ? 84 : undefined);
    }

    // Powerups (always include 1 shield early so players discover it!)
    this.spawnPowerup('shield');
    this.spawnPowerup(Math.random() < 0.5 ? 'magnet' : 'surge');
    if (isJungle) this.spawnPowerup(Math.random() < 0.5 ? 'magnet' : 'surge');

    // Drifting Asteroids (Space) or Mossy Boulders & Hollow Logs (Jungle)
    for (let i = 0; i < theme.asteroidCount; i++) {
      const radius = 2.6 + Math.random() * 4.8;
      let mesh: THREE.Mesh;
      if (isJungle) {
        mesh = buildJungleObstacleMesh(i + this.galaxyIndex * 31, radius, this.stoneTex, this.barkTex);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      } else {
        const geo = createAsteroidGeometry(i + this.galaxyIndex * 31, radius);
        mesh = new THREE.Mesh(geo, this.asteroidMat);
      }
      const pos = this.findSafeSpawn(isJungle ? 310 : 135, 36, 14);
      if (isJungle) {
        const gy = Math.max(getJungleTerrainHeight(pos.x, pos.z), JUNGLE_RIVER_WATER_Y);
        pos.y = gy + radius * 0.45;
      }
      mesh.position.copy(pos);
      if (isJungle) {
        mesh.rotation.set(0, Math.random() * 6, (Math.random() - 0.5) * 0.14);
      } else {
        mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      }
      this.entitiesGroup.add(mesh);
      this.asteroids.push({
        mesh,
        pos,
        radius: radius * 0.92,
        rotVel: isJungle
          ? new THREE.Vector3(0, 0, 0) // Grounded boulders & fallen logs stay firmly planted!
          : new THREE.Vector3(
              (Math.random() - 0.5) * 0.55,
              (Math.random() - 0.5) * 0.55,
              (Math.random() - 0.5) * 0.45
            ),
      });
    }

    // Corrupted Gravity Mines (Space) or Thorny Venom-Spore Pods (Jungle)
    for (let i = 0; i < theme.mineCount; i++) {
      const group = isJungle ? buildSporePodMesh(this.flareTex) : buildMineMesh(this.flareTex);
      const pos = this.findSafeSpawn(isJungle ? 300 : 130, 44, 18);
      if (isJungle) {
        pos.y = Math.max(getJungleTerrainHeight(pos.x, pos.z), JUNGLE_RIVER_WATER_Y) + 2.5;
      }
      group.position.copy(pos);
      this.entitiesGroup.add(group);
      this.mines.push({
        group,
        pos: pos.clone(),
        basePos: pos.clone(),
        radius: 3.1,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private findSafeSpawn(maxRadius: number, minFromHead: number, minFromOthers: number): THREE.Vector3 {
    const p = new THREE.Vector3();
    const isJungle = this.worldMode === 'jungle';
    for (let attempt = 0; attempt < 40; attempt++) {
      if (isJungle) {
        // Uniform grounded placement across the walkable rainforest clearing
        const r = 18 + Math.sqrt(Math.random()) * (maxRadius - 18);
        const theta = Math.random() * Math.PI * 2;
        const x = Math.cos(theta) * r;
        const z = Math.sin(theta) * r;
        const y = Math.max(getJungleTerrainHeight(x, z), JUNGLE_RIVER_WATER_Y) + 2.2;
        p.set(x, y, z);
      } else {
        const r = 18 + Math.cbrt(Math.random()) * (maxRadius - 18);
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        p.set(
          r * Math.sin(phi) * Math.cos(theta),
          r * Math.cos(phi) * 0.62,
          r * Math.sin(phi) * Math.sin(theta)
        );
      }
      if (p.distanceTo(this.headPos) < minFromHead) continue;

      let tooClose = false;
      for (let i = 0; i < this.asteroids.length; i++) {
        if (p.distanceTo(this.asteroids[i].pos) < this.asteroids[i].radius + minFromOthers) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      for (let i = 0; i < this.mines.length; i++) {
        if (p.distanceTo(this.mines[i].pos) < minFromOthers + 6) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) return p;
    }
    return p;
  }

  private spawnStarCore(aheadDist?: number): void {
    let group: THREE.Group;
    let ring: THREE.Mesh;
    if (this.worldMode === 'jungle') {
      const orchid = buildOrchidCoreMesh(this.theme, this.flareTex);
      group = orchid.group;
      ring = orchid.ring;
    } else {
      group = new THREE.Group();
      const crystal = new THREE.Mesh(this.coreGeo, this.coreMat);
      group.add(crystal);

      ring = new THREE.Mesh(this.coreRingGeo, this.coreRingMat);
      group.add(ring);

      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.flareTex,
          color: '#ffd06b',
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      glow.scale.set(9.5, 9.5, 1);
      group.add(glow);
    }

    let pos: THREE.Vector3;
    if (aheadDist !== undefined) {
      // Place opening Cores directly in view as an unmistakable leading line
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.headQuat);
      pos = this.headPos.clone().addScaledVector(fwd, aheadDist);
      if (this.worldMode === 'jungle') {
        pos.y = Math.max(getJungleTerrainHeight(pos.x, pos.z), JUNGLE_RIVER_WATER_Y) + 2.1;
      }
    } else {
      pos = this.findSafeSpawn(this.worldMode === 'jungle' ? 240 : 96, 26, 12);
    }
    group.position.copy(pos);
    this.entitiesGroup.add(group);
    this.cores.push({
      group,
      ring,
      pos,
      phase: Math.random() * Math.PI * 2,
      baseY: pos.y,
    });
  }

  private spawnPowerup(kind?: PowerupKind): void {
    const k: PowerupKind =
      kind ??
      (Math.random() < 0.36 ? 'shield' : Math.random() < 0.55 ? 'magnet' : 'surge');
    const group =
      this.worldMode === 'jungle'
        ? buildJunglePowerupMesh(k, this.flareTex)
        : buildPowerupMesh(k, this.flareTex);
    const pos = this.findSafeSpawn(this.worldMode === 'jungle' ? 280 : 120, 38, 16);
    group.position.copy(pos);
    this.entitiesGroup.add(group);
    this.powerups.push({
      group,
      kind: k,
      pos,
      phase: Math.random() * Math.PI * 2,
    });
  }

  private activatePortal(): void {
    if (this.portalActive || !this.portalHandle) return;
    this.portalActive = true;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.headQuat);
    this.portalPos.copy(this.headPos).addScaledVector(fwd, 78);
    // Keep comfortably inside active mode arena
    const portalLimit = this.worldMode === 'jungle' ? 320 : 110;
    if (this.portalPos.length() > portalLimit) {
      this.portalPos.normalize().multiplyScalar(portalLimit - 22);
    }
    if (this.worldMode === 'jungle') {
      // Plant the ancient stone temple archway solidly on the rainforest floor!
      this.portalPos.y =
        Math.max(getJungleTerrainHeight(this.portalPos.x, this.portalPos.z), JUNGLE_RIVER_WATER_Y) +
        7.6;
    }
    this.portalHandle.group.position.copy(this.portalPos);
    this.portalHandle.group.lookAt(
      this.headPos.x,
      this.worldMode === 'jungle' ? this.portalPos.y : this.headPos.y,
      this.headPos.z
    );
    this.portalHandle.group.visible = true;
    this.audio.playPortalReady();
    this.pushToast(
      this.worldMode === 'jungle'
        ? 'TEMPLE GATE AWAKENED — SLITHER THROUGH'
        : 'GALAXY GATE AWAKENED — FLY THROUGH',
      'gold'
    );
    this.spawnBurst(this.portalPos, this.theme.accentHex, 48, 22);
  }

  // ---------------- PARTICLES ----------------

  private spawnParticle(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    colorHex: string,
    maxLife: number
  ): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.pos.copy(pos);
        p.vel.copy(vel);
        p.life = 0;
        p.maxLife = maxLife;
        p.color.set(colorHex);
        return;
      }
    }
  }

  private spawnBurst(center: THREE.Vector3, colorHex: string, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const dir = new THREE.Vector3(
        Math.random() * 2 - 1,
        Math.random() * 2 - 1,
        Math.random() * 2 - 1
      ).normalize();
      const vel = dir.multiplyScalar(speed * (0.35 + Math.random() * 0.85));
      this.spawnParticle(center, vel, colorHex, 0.55 + Math.random() * 0.65);
    }
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const i3 = i * 3;
      if (!p.active) {
        this.particlePosArr[i3 + 1] = -9999;
        continue;
      }
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.particlePosArr[i3 + 1] = -9999;
        continue;
      }
      p.pos.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(0.96);
      const fade = 1 - p.life / p.maxLife;
      this.particlePosArr[i3] = p.pos.x;
      this.particlePosArr[i3 + 1] = p.pos.y;
      this.particlePosArr[i3 + 2] = p.pos.z;
      this.particleColArr[i3] = p.color.r * fade;
      this.particleColArr[i3 + 1] = p.color.g * fade;
      this.particleColArr[i3 + 2] = p.color.b * fade;
    }
    this.particlePoints.geometry.attributes.position.needsUpdate = true;
    this.particlePoints.geometry.attributes.color.needsUpdate = true;
  }

  // ---------------- MAIN LOOP ----------------

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (this.phase === 'paused') {
      return;
    }

    this.elapsed += dt;

    // Animate sky dome, spiral nebula disks, twinkling stars & ambient planets
    if (this.skyDomeHandle) {
      this.skyDomeHandle.update(this.elapsed);
    }
    if (this.galaxyHandle) {
      this.galaxyHandle.update(this.elapsed, dt);
    }
    this.companionGalaxies.forEach((g) => {
      g.update(this.elapsed, dt);
    });
    if (this.ambientDust) {
      this.ambientDust.rotation.y += dt * 0.008;
    }
    if (this.planetHandle) {
      this.planetHandle.group.rotation.y += dt * 0.012;
    }
    if (this.secondaryPlanetHandle) {
      this.secondaryPlanetHandle.group.rotation.y -= dt * 0.008;
    }
    if (this.starfield) {
      this.starfield.rotation.y += dt * 0.0025;
    }

    if (this.phase === 'menu') {
      this.updateAttractFlight(dt);
    } else if (this.phase === 'playing') {
      this.updatePlaying(dt);
    } else if (this.phase === 'warping') {
      this.updateWarpTransition(dt);
    } else if (this.phase === 'gameover') {
      this.camShake *= Math.pow(0.04, dt);
      this.updateParticles(dt);
    }

    this.updateEntitiesVisuals(dt);
    this.updateStreaks(dt);
    this.composer.render();

    this.hudAccum += dt;
    if (this.hudAccum >= 0.065) {
      this.hudAccum = 0;
      this.emitHud();
    }
  };

  private updateAttractFlight(dt: number): void {
    const isJungle = this.worldMode === 'jungle';
    const targetYaw = isJungle
      ? Math.sin(this.elapsed * 0.28) * 0.85 + this.elapsed * 0.11
      : Math.sin(this.elapsed * 0.34) * 1.15 + this.elapsed * 0.14;
    const targetPitch = isJungle ? 0 : Math.sin(this.elapsed * 0.52) * 0.24;
    const prevYaw = this.yaw;
    this.yaw = THREE.MathUtils.lerp(this.yaw, targetYaw, dt * 1.6);
    if (!isJungle) {
      this.pitch = THREE.MathUtils.lerp(this.pitch, targetPitch, dt * 1.6);
    } else {
      this.pitch = 0;
    }
    this.bankRoll = isJungle
      ? THREE.MathUtils.clamp((this.yaw - prevYaw) * -4, -0.14, 0.14)
      : THREE.MathUtils.clamp((this.yaw - prevYaw) * -14, -0.42, 0.42);
    this.currentSpeed = isJungle ? 11.5 : 24;

    this.advanceSerpent(dt);
    this.updateSerpentVisuals(dt);
    this.updateParticles(dt);

    // Sweeping scenic three-quarter camera framing the mouse squad & rainforest
    const orbitAngle = Math.sin(this.elapsed * 0.22) * (isJungle ? 0.55 : 0.85);
    this.tmpForward.set(0, 0, -1).applyQuaternion(this.headQuat);
    this.tmpRight.set(1, 0, 0).applyQuaternion(this.headQuat);
    this.tmpUp.set(0, 1, 0).applyQuaternion(this.headQuat);

    this.tmpVec
      .copy(this.headPos)
      .addScaledVector(this.tmpForward, isJungle ? -16.5 : -18)
      .addScaledVector(this.tmpRight, Math.sin(orbitAngle) * (isJungle ? 9 : 19))
      .addScaledVector(this.tmpUp, isJungle ? 8.2 + Math.cos(this.elapsed * 0.3) * 1.1 : 7.5 + Math.cos(this.elapsed * 0.3) * 2.5);

    if (isJungle) {
      const camGround = Math.max(getJungleTerrainHeight(this.tmpVec.x, this.tmpVec.z), JUNGLE_RIVER_WATER_Y);
      this.tmpVec.y = Math.max(this.tmpVec.y, camGround + 5.2);
    }

    this.camPos.lerp(this.tmpVec, 1 - Math.pow(0.06, dt));
    this.tmpVec2.copy(this.headPos).addScaledVector(this.tmpForward, isJungle ? 6 : 10);
    this.camLookAt.lerp(this.tmpVec2, 1 - Math.pow(0.02, dt));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLookAt);
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 60, dt * 3);
    this.camera.updateProjectionMatrix();
  }

  private updatePlaying(dt: number): void {
    // Steering input (keyboard + on-screen controls)
    const leftPressed =
      this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.virtualInput.left;
    const rightPressed =
      this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.virtualInput.right;
    const upPressed =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.virtualInput.up;
    const downPressed =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.virtualInput.down;
    const wantsBoost =
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.keys.has('Space') ||
      this.virtualInput.boost;
    const wantsBrake =
      this.keys.has('KeyC') ||
      this.keys.has('ControlLeft') ||
      this.keys.has('ControlRight') ||
      this.virtualInput.brake;

    this.lastActiveInput.up = upPressed;
    this.lastActiveInput.down = downPressed;
    this.lastActiveInput.left = leftPressed;
    this.lastActiveInput.right = rightPressed;
    this.lastActiveInput.boost = wantsBoost;
    this.lastActiveInput.brake = wantsBrake;

    const isJungle = this.worldMode === 'jungle';
    let yawIn = 0;
    let pitchIn = 0;
    let moveIn = 0;

    if (leftPressed) yawIn += 1;
    if (rightPressed) yawIn -= 1;

    if (isJungle) {
      if (upPressed) moveIn += 1;
      if (downPressed) moveIn -= 0.55;
      if ((this.pointerMode || this.pointerActive) && yawIn === 0 && moveIn === 0) {
        yawIn = -THREE.MathUtils.clamp(this.pointerX * 1.25, -1, 1);
        if (Math.abs(yawIn) < 0.08) yawIn = 0;
        moveIn = 1;
      }
    } else {
      if (upPressed) pitchIn += this.invertPitch ? -1 : 1;
      if (downPressed) pitchIn += this.invertPitch ? 1 : -1;
      if ((this.pointerMode || this.pointerActive) && yawIn === 0 && pitchIn === 0) {
        yawIn = -THREE.MathUtils.clamp(this.pointerX * 1.25, -1, 1);
        pitchIn = THREE.MathUtils.clamp(
          this.invertPitch ? this.pointerY * 1.2 : -this.pointerY * 1.2,
          -1,
          1
        );
        if (Math.abs(yawIn) < 0.08) yawIn = 0;
        if (Math.abs(pitchIn) < 0.08) pitchIn = 0;
      }
    }

    const baseTurn = isJungle ? 2.85 : this.isBoosting ? 2.1 : this.isBraking ? 2.65 : 2.35;
    const turnRate = baseTurn * this.turnSensitivity;
    this.turnYawVel = THREE.MathUtils.lerp(this.turnYawVel, yawIn * turnRate, 1 - Math.pow(0.0005, dt));
    this.turnPitchVel = isJungle
      ? 0
      : THREE.MathUtils.lerp(
          this.turnPitchVel,
          pitchIn * (turnRate * 0.82),
          1 - Math.pow(0.0005, dt)
        );

    this.yaw += this.turnYawVel * dt;
    this.pitch = isJungle ? 0 : THREE.MathUtils.clamp(this.pitch + this.turnPitchVel * dt, -1.16, 1.16);
    if (!isJungle && pitchIn === 0) {
      this.pitch *= Math.pow(0.72, dt);
    }

    const targetBank = THREE.MathUtils.clamp(this.turnYawVel * (isJungle ? 0.09 : 0.24), -0.58, 0.58);
    this.bankRoll = THREE.MathUtils.lerp(this.bankRoll, targetBank, 1 - Math.pow(0.005, dt));

    // Boost/Sprint, Surge & Brake/Sneak
    const inSurge = this.surgeTimer > 0;
    const isMoving = !isJungle || Math.abs(moveIn) > 0.05;
    if (inSurge) {
      this.surgeTimer = Math.max(0, this.surgeTimer - dt);
      this.isBoosting = isMoving;
      this.isBraking = false;
      this.boost = Math.min(100, this.boost + dt * 22);
    } else if (wantsBoost && isMoving && this.boost > 2) {
      this.isBoosting = true;
      this.isBraking = false;
      this.boost = Math.max(0, this.boost - dt * 26);
    } else {
      this.isBoosting = false;
      this.isBraking = wantsBrake;
      this.boost = Math.min(100, this.boost + dt * (isMoving ? 15 : 28));
    }

    const speedMult = inSurge ? 1.85 : this.isBoosting ? 1.65 : this.isBraking ? 0.56 : 1.0;
    const targetSpeed = isJungle
      ? moveIn * this.theme.baseSpeed * 0.72 * speedMult
      : this.theme.baseSpeed * speedMult;
    this.currentSpeed = THREE.MathUtils.lerp(this.currentSpeed, targetSpeed, 1 - Math.pow(0.01, dt));
    this.audio.setBoostIntensity(this.isBoosting ? 1 : this.isBraking ? -0.35 : 0);

    // Timers
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
    if (this.nearMissCooldown > 0) this.nearMissCooldown = Math.max(0, this.nearMissCooldown - dt);
    if (this.boostEmoteCooldown > 0) this.boostEmoteCooldown = Math.max(0, this.boostEmoteCooldown - dt);
    if (this.emoteTimer > 0) {
      this.emoteTimer = Math.max(0, this.emoteTimer - dt);
      if (this.emoteTimer === 0) this.currentEmote = 'cool';
    }
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) this.combo = 0;
    }

    // Trigger hype emote automatically when kicking into Starlight Boost
    if (this.isBoosting && this.boostEmoteCooldown === 0 && this.currentEmote === 'cool') {
      this.boostEmoteCooldown = 4.2;
      this.triggerMouseEmote('hype', false);
    }

    this.advanceSerpent(dt);

    // Soft boundary steer-back scaled to active mode arena
    const arenaRadius = this.worldMode === 'jungle' ? JUNGLE_ARENA_RADIUS : ARENA_RADIUS;
    const distFromCenter = this.headPos.length();
    if (distFromCenter > arenaRadius - 22) {
      const toCenter = this.tmpVec.copy(this.headPos).negate().normalize();
      const pull = THREE.MathUtils.clamp((distFromCenter - (arenaRadius - 22)) / 28, 0, 1);
      this.headPos.addScaledVector(toCenter, pull * dt * 26);
      const desiredYaw = Math.atan2(-toCenter.x, -toCenter.z);
      let diff = desiredYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * pull * dt * 1.4;
    }

    this.updateSerpentVisuals(dt);
    this.checkCollisions(dt);
    this.updateParticles(dt);

    // Dynamic chase camera with bank, FOV warp & CINEMATIC SIDE-PROFILE shot
    // held smoothly for the ENTIRE duration of any active emoji!
    this.tmpForward.set(0, 0, -1).applyQuaternion(this.headQuat);
    this.tmpRight.set(1, 0, 0).applyQuaternion(this.headQuat);
    this.tmpUp.set(0, 1, 0).applyQuaternion(this.headQuat);

    let chaseDist = isJungle ? (this.isBoosting ? 17.0 : 14.8) : this.isBoosting ? 20.5 : 17.8;
    let chaseHeight = isJungle ? 5.8 : 5.9;
    let camSideOffset = -this.bankRoll * (isJungle ? 2.5 : 4.5);
    let lookAhead = isJungle ? 6.5 : 12;
    let extraRoll = 0;
    let extraFov = 0;
    let lerpCamRate = 0.0008;

    if (this.emoteTimer > 0 && this.emoteDuration > 0) {
      const elapsedEmote = this.emoteDuration - this.emoteTimer;
      const rampIn = THREE.MathUtils.smoothstep(elapsedEmote, 0, 0.38);
      const rampOut = THREE.MathUtils.smoothstep(this.emoteTimer, 0, 0.45);
      const sideBlend = Math.min(rampIn, rampOut); // holds at 1.0 throughout the emote!

      // Frame the serpent + Pippin + all 3 gray mouse buddies from a dramatic side angle!
      const sideDist = this.currentEmote === 'love' || this.currentEmote === 'peace' ? 14.5 : 17.0;
      const sideBack = 4.2; // slightly rear-quarter side shot showing whole mouse crew
      const sideHeight = this.currentEmote === 'hype' ? 2.1 : 3.1;

      chaseDist = THREE.MathUtils.lerp(chaseDist, sideBack, sideBlend);
      chaseHeight = THREE.MathUtils.lerp(chaseHeight, sideHeight, sideBlend);
      camSideOffset = THREE.MathUtils.lerp(camSideOffset, sideDist, sideBlend);
      lookAhead = THREE.MathUtils.lerp(lookAhead, -3.5, sideBlend); // center on Pippin + buddies!
      lerpCamRate = 0.00018;

      if (this.currentEmote === 'joy') {
        extraFov = sideBlend * 5;
      } else if (this.currentEmote === 'hype') {
        extraFov = sideBlend * 11;
      } else if (this.currentEmote === 'shock') {
        extraRoll = Math.sin(elapsedEmote * 11) * 0.1 * sideBlend;
        extraFov = sideBlend * 7;
      } else if (this.currentEmote === 'party') {
        camSideOffset += Math.sin(elapsedEmote * 2.4) * 2.2 * sideBlend;
      } else if (this.currentEmote === 'peace') {
        extraRoll = -0.05 * sideBlend;
      }
    }

    this.tmpVec
      .copy(this.headPos)
      .addScaledVector(this.tmpForward, -chaseDist)
      .addScaledVector(this.tmpUp, chaseHeight)
      .addScaledVector(this.tmpRight, camSideOffset);

    this.camPos.lerp(this.tmpVec, 1 - Math.pow(lerpCamRate, dt));
    if (this.worldMode === 'jungle') {
      const camGround = Math.max(getJungleTerrainHeight(this.camPos.x, this.camPos.z), JUNGLE_RIVER_WATER_Y);
      if (this.camPos.y < camGround + 3.2) this.camPos.y = camGround + 3.2;
    }
    this.tmpVec2.copy(this.headPos).addScaledVector(this.tmpForward, lookAhead);
    this.camLookAt.lerp(this.tmpVec2, 1 - Math.pow(0.00008, dt));

    this.camera.position.copy(this.camPos);
    if (this.camShake > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.camShake;
      this.camera.position.y += (Math.random() - 0.5) * this.camShake;
      this.camShake *= Math.pow(0.01, dt);
    }
    this.camera.lookAt(this.camLookAt);
    this.camera.rotateZ(this.bankRoll * 0.16 + extraRoll);

    const targetFov = (inSurge ? 84 : this.isBoosting ? 76 : 62) + extraFov;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.pow(0.01, dt));
    this.camera.updateProjectionMatrix();
  }

  private advanceSerpent(dt: number): void {
    this.tmpEuler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.headQuat.setFromEuler(this.tmpEuler);

    const step = this.currentSpeed * dt;
    this.tmpForward.set(0, 0, -1).applyQuaternion(this.headQuat);
    this.headPos.addScaledVector(this.tmpForward, step);

    // In Jungle free-roam mode, keep Pippin grounded across the full 380-unit rainforest valley
    if (this.worldMode === 'jungle') {
      const groundHere = Math.max(
        getJungleTerrainHeight(this.headPos.x, this.headPos.z),
        JUNGLE_RIVER_WATER_Y
      );
      this.headPos.y = groundHere + 0.08;
      this.walkPhase += Math.abs(this.currentSpeed) * dt * 0.55;
      const rDist = Math.hypot(this.headPos.x, this.headPos.z);
      if (rDist > JUNGLE_ARENA_RADIUS - 18) {
        const inv = (JUNGLE_ARENA_RADIUS - 18) / rDist;
        this.headPos.x *= inv;
        this.headPos.z *= inv;
      }
      return;
    }
    this.totalTravelDist += step;

    const last = this.history[this.history.length - 1];
    if (!last || this.totalTravelDist - last.dist >= 0.32) {
      this.history.push({
        pos: this.headPos.clone(),
        quat: this.headQuat.clone(),
        dist: this.totalTravelDist,
      });
      // Trim far-behind samples
      const maxKeep = (this.segmentCount + 12) * SEGMENT_SPACING + 24;
      while (this.history.length > 4 && this.totalTravelDist - this.history[0].dist > maxKeep) {
        this.history.shift();
      }
    }
  }

  private sampleHistory(targetDist: number, outPos: THREE.Vector3, outQuat: THREE.Quaternion): void {
    const h = this.history;
    if (h.length === 0) return;
    if (targetDist <= h[0].dist) {
      outPos.copy(h[0].pos);
      outQuat.copy(h[0].quat);
      return;
    }
    for (let i = h.length - 1; i >= 1; i--) {
      if (targetDist >= h[i - 1].dist && targetDist <= h[i].dist) {
        const span = Math.max(0.0001, h[i].dist - h[i - 1].dist);
        const t = THREE.MathUtils.clamp((targetDist - h[i - 1].dist) / span, 0, 1);
        outPos.copy(h[i - 1].pos).lerp(h[i].pos, t);
        outQuat.copy(h[i - 1].quat).slerp(h[i].quat, t);
        return;
      }
    }
    outPos.copy(h[h.length - 1].pos);
    outQuat.copy(h[h.length - 1].quat);
  }

  private updateSerpentVisuals(dt: number): void {
    const emoteProgress =
      this.emoteTimer > 0 && this.emoteDuration > 0
        ? Math.min(1, 1 - this.emoteTimer / this.emoteDuration)
        : 1;

    // Jungle Free-Roam: Pippin leads on foot and all 3 small gray mice follow organically!
    if (this.worldMode === 'jungle') {
      const speedNorm = THREE.MathUtils.clamp(Math.abs(this.currentSpeed) / 22, 0, 1.3);
      const runHop = speedNorm > 0.08 ? Math.abs(Math.sin(this.walkPhase)) * 0.24 * speedNorm : 0;
      const groundHero = Math.max(
        getJungleTerrainHeight(this.headPos.x, this.headPos.z),
        JUNGLE_RIVER_WATER_Y
      );
      this.headLight.position.set(this.headPos.x, groundHero + 3.2, this.headPos.z);

      this.mouseRider.group.position.set(this.headPos.x, groundHero + 0.08 + runHop, this.headPos.z);
      this.mouseRider.group.rotation.set(0, this.yaw, this.bankRoll * 0.6);
      this.mouseRider.group.visible = true;
      this.mouseRider.update(this.elapsed, dt, {
        emote: this.currentEmote,
        emoteProgress,
        isBoosting: this.isBoosting || speedNorm > 0.85,
        bankRoll: this.bankRoll,
        moveSpeed: speedNorm,
        walkPhase: this.walkPhase,
      });

      this.tmpForward.set(0, 0, -1).applyQuaternion(this.headQuat);
      this.tmpRight.set(1, 0, 0).applyQuaternion(this.headQuat);
      for (let b = 0; b < this.mouseBuddies.length; b++) {
        const buddy = this.mouseBuddies[b];
        this.tmpVec
          .copy(this.headPos)
          .addScaledVector(this.tmpRight, buddy.slotRight)
          .addScaledVector(this.tmpForward, -buddy.slotBack);
        const dx = this.tmpVec.x - buddy.pos.x;
        const dz = this.tmpVec.z - buddy.pos.z;
        const dist = Math.hypot(dx, dz);
        let buddySpeed = 0;
        if (dist > 0.18) {
          const followSpeed = Math.min(dist * 3.8, Math.max(14, Math.abs(this.currentSpeed) * 1.18 + 6));
          const step = Math.min(dist, followSpeed * dt);
          buddySpeed = dt > 0 ? THREE.MathUtils.clamp((step / dt) / 20, 0, 1.4) : 0;
          buddy.pos.x += (dx / dist) * step;
          buddy.pos.z += (dz / dist) * step;
          const targetYaw = Math.atan2(-dx, -dz);
          let diff = targetYaw - buddy.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          buddy.yaw += diff * Math.min(1, dt * 8.5);
          buddy.hopPhase += step * 0.72;
        } else {
          let diff = this.yaw - buddy.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          buddy.yaw += diff * Math.min(1, dt * 5.0);
        }
        const bGround = Math.max(
          getJungleTerrainHeight(buddy.pos.x, buddy.pos.z),
          JUNGLE_RIVER_WATER_Y
        );
        const bHop = dist > 0.35 ? Math.abs(Math.sin(buddy.hopPhase)) * 0.32 : 0;
        buddy.pos.y = bGround + 0.08 + bHop;
        buddy.handle.group.position.copy(buddy.pos);
        buddy.handle.group.rotation.set(0, buddy.yaw, 0);
        buddy.handle.group.visible = true;

        const buddyProg =
          this.emoteTimer > 0 && this.emoteDuration > 0
            ? THREE.MathUtils.clamp(emoteProgress - buddy.delay * 0.5, 0, 1)
            : 1;
        buddy.handle.update(this.elapsed + buddy.delay * 2.5, dt, {
          emote: this.currentEmote,
          emoteProgress: buddyProg,
          isBoosting: dist > 3.5 || this.isBoosting,
          bankRoll: 0,
          moveSpeed: buddySpeed,
          walkPhase: buddy.hopPhase,
        });
      }

      if (speedNorm > 0.15) {
        this.trailAccum += dt;
        if (this.trailAccum >= (this.isBoosting ? 0.05 : 0.11)) {
          this.trailAccum = 0;
          this.tmpVec.set(this.headPos.x, groundHero + 0.35, this.headPos.z);
          this.tmpVel.set(
            (Math.random() - 0.5) * 1.4,
            0.8 + Math.random() * 1.2,
            (Math.random() - 0.5) * 1.4
          );
          this.spawnParticle(this.tmpVec, this.tmpVel, this.isBoosting ? '#ffe68c' : '#a9e34b', 0.55);
        }
      }
      return;
    }

    // Space mode: Head transform with bank roll
    this.headHandle.group.position.copy(this.headPos);
    this.tmpQuat.setFromAxisAngle(UNIT_Z, this.bankRoll);
    this.headHandle.group.quaternion.copy(this.headQuat).multiply(this.tmpQuat);
    this.headLight.position.copy(this.headPos);

    // Shield halo visibility + spin
    this.headHandle.shieldMesh.visible = this.hasShield;
    if (this.hasShield) {
      this.headHandle.shieldMesh.rotation.y += dt * 1.4;
      this.headHandle.shieldMesh.rotation.x += dt * 0.6;
    }

    // Animate miniature cosmic mouse rider ("Pippin") atop the serpent!
    this.mouseRider.update(this.elapsed, dt, {
      emote: this.currentEmote,
      emoteProgress,
      isBoosting: this.isBoosting || this.phase === 'warping',
      bankRoll: this.bankRoll,
    });

    // Soft invulnerability shimmer (keep serpent visible instead of vanishing on spawn!)
    const shimmer = this.invulnTimer > 0 && Math.floor(this.elapsed * 14) % 2 === 0;
    this.headHandle.group.visible = true;

    // Update realistic serpent head (flickering forked tongue & articulated jaw!)
    if (this.jawOpenTimer > 0) this.jawOpenTimer = Math.max(0, this.jawOpenTimer - dt);
    this.headHandle.update(this.elapsed, dt, {
      isBoosting: this.isBoosting || this.phase === 'warping',
      jawOpen: this.jawOpenTimer > 0 ? Math.sin((this.jawOpenTimer / 0.36) * Math.PI) * 0.42 : 0,
      forceTongue: this.forceTongueFlag,
    });
    this.forceTongueFlag = false;

    // Space-only glow intensity scaling dynamically with boost/surge/combo
    const energyGlow =
      this.surgeTimer > 0
        ? 2.2
        : this.isBoosting
        ? 1.75
        : (shimmer ? 1.55 : 0.9) + Math.min(this.combo, 8) * 0.1;
    this.finMat.emissiveIntensity = energyGlow;
    this.headHandle.accentMat.emissiveIntensity = energyGlow;
    this.headLight.intensity = this.isBoosting ? 8.5 : 5.2;

    if (this.surgeTimer > 0) {
      this.tmpColor.set('#ffd66b');
    } else if (this.isBoosting) {
      this.tmpColor.set('#7efaff');
    } else {
      this.tmpColor.set(this.theme.snakeFin);
    }
    this.finMat.emissive.lerp(this.tmpColor, 0.12);

    // Sample traveling serpentine lateral slither wave along the seamless lofted body!
    const total = this.segmentCount;
    for (let i = 0; i < total; i++) {
      const targetDist = this.totalTravelDist - i * SEGMENT_SPACING;
      this.sampleHistory(targetDist, this.spinePositions[i], this.spineQuats[i]);

      if (i > 0) {
        const t = i / Math.max(1, total - 1);
        const waveAmp = (0.08 + t * 0.58) * (this.isBoosting ? 1.25 : 1.0);
        const wave =
          Math.sin(this.elapsed * (this.isBoosting ? 11.2 : 6.8) - i * 0.54) * waveAmp;
        this.tmpRight.set(1, 0, 0).applyQuaternion(this.spineQuats[i]);
        this.spinePositions[i].addScaledVector(this.tmpRight, wave);
      } else {
        // Anchor neck ring cleanly into rear of head
        this.spinePositions[0].copy(this.headPos);
        this.spineQuats[0].copy(this.headQuat);
        this.tmpForward.set(0, 0, 1).applyQuaternion(this.headQuat);
        this.spinePositions[0].addScaledVector(this.tmpForward, 1.35);
      }

      const fin = this.segmentFins[i];
      if (fin) {
        const t = i / Math.max(1, total - 1);
        const radius = THREE.MathUtils.lerp(0.95, 0.12, Math.pow(t, 1.05));
        this.tmpUp.set(0, 1, 0).applyQuaternion(this.spineQuats[i]);
        fin.position.copy(this.spinePositions[i]).addScaledVector(this.tmpUp, radius * 0.86);
        fin.quaternion.copy(this.spineQuats[i]);
        const fs = THREE.MathUtils.lerp(0.95, 0.25, t);
        fin.scale.set(fs, fs, fs);
        fin.visible = true;
      }

      // Mount our 3 cute small mouse buddies along the serpent's smooth back!
      for (let b = 0; b < this.mouseBuddies.length; b++) {
        const buddy = this.mouseBuddies[b];
        if (buddy.segIndex === i) {
          const t = i / Math.max(1, total - 1);
          const radius =
            t < 0.32
              ? THREE.MathUtils.lerp(0.95, 1.08, t / 0.32)
              : THREE.MathUtils.lerp(1.08, 0.055, Math.pow((t - 0.32) / 0.68, 1.18));
          this.tmpUp.set(0, 1, 0).applyQuaternion(this.spineQuats[i]);
          buddy.handle.group.position
            .copy(this.spinePositions[i])
            .addScaledVector(this.tmpUp, radius * 0.78);
          buddy.handle.group.quaternion.copy(this.spineQuats[i]);
          buddy.handle.group.visible = true;
        }
      }
    }

    // Update seamless tapered lofted serpent body mesh!
    this.bodyHandle.update(this.spinePositions, this.spineQuats, total, this.elapsed, this.isBoosting);
    this.bodyHandle.mesh.visible = true;

    // Animate the 3 mouse buddies with staggered playful timing!
    for (let b = 0; b < this.mouseBuddies.length; b++) {
      const buddy = this.mouseBuddies[b];
      const buddyProg =
        this.emoteTimer > 0 && this.emoteDuration > 0
          ? THREE.MathUtils.clamp(emoteProgress - buddy.delay * 0.5, 0, 1)
          : 1;
      buddy.handle.update(this.elapsed + buddy.delay * 2.5, dt, {
        emote: this.currentEmote,
        emoteProgress: buddyProg,
        isBoosting: this.isBoosting || this.phase === 'warping',
        bankRoll: this.bankRoll,
      });
    }

    // Emit stardust trail from the actual tail tip
    this.trailAccum += dt;
    if (this.trailAccum >= (this.isBoosting ? 0.018 : 0.04)) {
      this.trailAccum = 0;
      const tailIdx = Math.max(0, this.segmentCount - 1);
      this.tmpVec.copy(this.spinePositions[tailIdx]);
      this.tmpVel.set(
        (Math.random() - 0.5) * 2.5,
        (Math.random() - 0.5) * 2.5,
        (Math.random() - 0.5) * 2.5
      );
      const trailCol =
        this.surgeTimer > 0
          ? '#ffdb73'
          : this.isBoosting
          ? '#6bf9ff'
          : this.theme.snakePrimary;
      this.spawnParticle(
        this.tmpVec,
        this.tmpVel,
        trailCol,
        this.isBoosting ? 0.68 : 0.45
      );
    }
  }

  private checkCollisions(dt: number): void {
    const magnetRange = this.magnetTimer > 0 ? 44 : 11;
    const pickupDist = 4.2;

    // 1. Star Cores
    for (let i = this.cores.length - 1; i >= 0; i--) {
      const c = this.cores[i];
      const d = this.headPos.distanceTo(c.pos);
      if (d < magnetRange) {
        const pullSpeed = this.magnetTimer > 0 ? 58 : 24;
        this.tmpVec.copy(this.headPos).sub(c.pos).normalize();
        c.pos.addScaledVector(this.tmpVec, pullSpeed * dt);
        c.baseY = c.pos.y;
        c.group.position.copy(c.pos);
      }

      if (d < pickupDist) {
        this.entitiesGroup.remove(c.group);
        disposeObject3D(c.group, this.sharedEntityResources);
        this.cores.splice(i, 1);

        this.combo = this.comboTimer > 0 ? this.combo + 1 : 1;
        this.bestCombo = Math.max(this.bestCombo, this.combo);
        this.comboTimer = COMBO_WINDOW;
        const mult = Math.min(this.combo, 12) * (this.surgeTimer > 0 ? 2 : 1);
        const pts = 100 * mult;
        this.addScore(pts);

        this.coresCollected += 1;
        this.totalCoresRun += 1;
        this.boost = Math.min(100, this.boost + 18);
        this.jawOpenTimer = 0.36;
        this.forceTongueFlag = true;
        this.addSegmentMesh();
        this.addSegmentMesh();
        this.camShake = Math.max(this.camShake, 0.35);

        this.spawnBurst(c.pos, this.worldMode === 'jungle' ? '#ffe99e' : '#ffd975', 28, 18);
        this.audio.playCorePickup(this.combo);
        this.triggerMouseEmote(this.combo >= 3 ? 'hype' : 'joy', false);
        this.pushToast(
          this.combo > 1 ? `+${pts}  ×${this.combo} COMBO` : `+${pts}`,
          this.combo >= 4 ? 'gold' : 'cyan'
        );

        this.spawnStarCore();

        if (!this.portalActive && this.coresCollected >= this.theme.coresRequired) {
          this.activatePortal();
        }
      }
    }

    // 2. Power-ups
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const p = this.powerups[i];
      if (this.headPos.distanceTo(p.pos) < 4.5) {
        this.entitiesGroup.remove(p.group);
        disposeObject3D(p.group, this.sharedEntityResources);
        this.powerups.splice(i, 1);
        this.audio.playPowerup();
        this.addScore(150);
        this.triggerMouseEmote('party', false);

        if (p.kind === 'shield') {
          this.hasShield = true;
          this.spawnBurst(p.pos, '#4fffa8', 30, 16);
          this.pushToast('PHASE SHIELD ACTIVE', 'emerald');
        } else if (p.kind === 'magnet') {
          this.magnetTimer = POWERUP_DURATION.magnet;
          this.spawnBurst(p.pos, '#4bc6ff', 30, 16);
          this.pushToast(`STAR MAGNET — ${POWERUP_DURATION.magnet}s`, 'cyan');
        } else {
          this.surgeTimer = POWERUP_DURATION.surge;
          this.boost = 100;
          this.spawnBurst(p.pos, '#ffd257', 34, 20);
          this.pushToast('STARLIGHT SURGE — 2× SCORE', 'gold');
        }

        // Respawn a fresh powerup after a brief beat via immediate safe spawn elsewhere
        this.spawnPowerup();
      }
    }

    // 3. Galaxy Gate Portal
    if (this.portalActive && this.headPos.distanceTo(this.portalPos) < 11.8) {
      this.triggerGalaxyWarp();
      return;
    }

    // Jungle Free-Roam: gentle push-out on rocks and playful bounce on spore pods (no death!)
    if (this.worldMode === 'jungle') {
      for (let i = 0; i < this.asteroids.length; i++) {
        const a = this.asteroids[i];
        const dx = this.headPos.x - a.pos.x;
        const dz = this.headPos.z - a.pos.z;
        const minDist = a.radius + 1.5;
        const d = Math.hypot(dx, dz);
        if (d < minDist && d > 0.001) {
          const push = (minDist - d) / d;
          this.headPos.x += dx * push;
          this.headPos.z += dz * push;
        }
      }
      for (let i = 0; i < this.mines.length; i++) {
        const m = this.mines[i];
        const dx = this.headPos.x - m.pos.x;
        const dz = this.headPos.z - m.pos.z;
        const minDist = m.radius + 1.4;
        const d = Math.hypot(dx, dz);
        if (d < minDist && d > 0.001) {
          this.headPos.x += (dx / d) * (minDist - d + 2.2);
          this.headPos.z += (dz / d) * (minDist - d + 2.2);
          if (this.nearMissCooldown === 0) {
            this.nearMissCooldown = 1.6;
            this.camShake = Math.max(this.camShake, 0.45);
            this.spawnBurst(m.pos, '#c6ff66', 18, 12);
            this.triggerMouseEmote('shock', true);
          }
        }
      }
      return;
    }

    if (this.invulnTimer > 0) return;

    // 4. Asteroids (plus dramatic near-miss mouse reaction!)
    for (let i = 0; i < this.asteroids.length; i++) {
      const a = this.asteroids[i];
      const distA = this.headPos.distanceTo(a.pos);
      if (distA < a.radius + 1.15) {
        if (this.handleImpact('SHATTERED ON AN ASTEROID', a.pos, '#8cd6ff')) {
          a.pos.copy(this.findSafeSpawn(135, 58, 14));
          a.mesh.position.copy(a.pos);
        }
        return;
      } else if (distA < a.radius + 4.8 && this.nearMissCooldown === 0) {
        this.nearMissCooldown = 3.2;
        this.triggerMouseEmote('shock', true);
      }
    }

    // 5. Corrupted Gravity Mines
    for (let i = 0; i < this.mines.length; i++) {
      const m = this.mines[i];
      if (this.headPos.distanceTo(m.pos) < m.radius + 1.25) {
        if (this.handleImpact('STRUCK A GRAVITY MINE', m.pos, '#ff4d72')) {
          m.basePos.copy(this.findSafeSpawn(130, 62, 18));
          m.pos.copy(m.basePos);
        }
        return;
      }
    }

    // 6. Self-collision (generous forgiving index start so tight coils feel fun)
    for (let i = 20; i < this.segmentCount; i++) {
      if (this.headPos.distanceTo(this.spinePositions[i]) < 1.32) {
        this.handleImpact('TANGLED IN YOUR OWN STAR-COIL', this.headPos, this.theme.snakeFin);
        return;
      }
    }
  }

  private handleImpact(reason: string, hitPos: THREE.Vector3, burstHex: string): boolean {
    if (this.hasShield) {
      this.hasShield = false;
      this.invulnTimer = 1.85;
      this.camShake = 2.0;
      this.audio.playShieldBreak();
      this.triggerMouseEmote('shock', false);
      this.spawnBurst(hitPos, '#5efcc6', 44, 24);
      this.pushToast('SHIELD ABSORBED IMPACT', 'emerald');
      return true;
    }

    this.deathReason = reason;
    this.phase = 'gameover';
    this.camShake = 2.8;
    this.audio.setBoostIntensity(0);
    this.audio.playGameOver();
    this.spawnBurst(this.headPos, burstHex, 70, 26);
    this.cb.onFlash('hit');
    this.emitHud();
    return false;
  }

  private triggerGalaxyWarp(): void {
    this.phase = 'warping';
    this.warpTimer = 0;
    this.warpSwitched = false;
    this.portalActive = false;
    if (this.portalHandle) this.portalHandle.group.visible = false;

    const bonus = 1000 + this.galaxyIndex * 250;
    this.addScore(bonus);
    this.galaxiesCrossed += 1;
    this.boost = 100;
    this.invulnTimer = 2.5;
    this.audio.playWarpJump();
    this.triggerMouseEmote('party', false);
    this.pushToast(`WARP BONUS +${bonus}`, 'gold');
    this.spawnBurst(this.headPos, '#fff5cc', 60, 28);
    this.emitHud();
  }

  private updateWarpTransition(dt: number): void {
    this.warpTimer += dt;
    this.currentSpeed = THREE.MathUtils.lerp(this.currentSpeed, 115, dt * 3.5);
    this.advanceSerpent(dt);
    this.updateSerpentVisuals(dt);
    this.updateParticles(dt);

    // Thrilling FOV tunnel rush
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 108, dt * 4.5);
    this.camera.updateProjectionMatrix();

    this.tmpForward.set(0, 0, -1).applyQuaternion(this.headQuat);
    this.tmpUp.set(0, 1, 0).applyQuaternion(this.headQuat);
    this.tmpVec
      .copy(this.headPos)
      .addScaledVector(this.tmpForward, -15)
      .addScaledVector(this.tmpUp, 4.2);
    this.camPos.lerp(this.tmpVec, dt * 8);
    this.camera.position.copy(this.camPos);
    this.tmpVec2.copy(this.headPos).addScaledVector(this.tmpForward, 18);
    this.camera.lookAt(this.tmpVec2);

    if (!this.warpSwitched && this.warpTimer >= 0.95) {
      this.warpSwitched = true;
      this.cb.onFlash('warp');
      this.galaxyIndex += 1;
      this.theme = getWorldTheme(this.worldMode, this.galaxyIndex);
      this.coresCollected = 0;
      this.audio.setGalaxyRoot(this.theme.rootMidi);
      this.buildGalaxyEnvironment(this.theme);
      this.populateSectorEntities(this.theme);
      this.bannerNonce += 1;
    }

    if (this.warpTimer >= 1.95) {
      this.phase = 'playing';
      this.currentSpeed = this.theme.baseSpeed;
      this.invulnTimer = 2.0;
      this.emitHud();
    }
  }

  private updateEntitiesVisuals(dt: number): void {
    for (let i = 0; i < this.cores.length; i++) {
      const c = this.cores[i];
      c.group.rotation.y += dt * 1.45;
      c.ring.rotation.x += dt * 2.1;
      c.ring.rotation.y += dt * 1.1;
      c.pos.y = c.baseY + Math.sin(this.elapsed * 2.2 + c.phase) * 0.65;
      c.group.position.y = c.pos.y;
    }

    for (let i = 0; i < this.powerups.length; i++) {
      const p = this.powerups[i];
      p.group.rotation.y += dt * 1.9;
      p.group.rotation.x += dt * 0.8;
      p.group.position.y = p.pos.y + Math.sin(this.elapsed * 2.6 + p.phase) * 0.7;
    }

    for (let i = 0; i < this.asteroids.length; i++) {
      const a = this.asteroids[i];
      a.mesh.rotation.x += a.rotVel.x * dt;
      a.mesh.rotation.y += a.rotVel.y * dt;
      a.mesh.rotation.z += a.rotVel.z * dt;
    }

    for (let i = 0; i < this.mines.length; i++) {
      const m = this.mines[i];
      m.group.rotation.y += dt * 0.9;
      m.group.rotation.x += dt * 0.5;
      m.pos.y = m.basePos.y + Math.sin(this.elapsed * 1.4 + m.phase) * 1.8;
      m.group.position.copy(m.pos);
    }

    if (this.portalActive && this.portalHandle) {
      this.portalHandle.update(this.elapsed, dt);
    }

    // Animate cruising rockets with flickering plasma plumes & spark trails
    for (let i = 0; i < this.rockets.length; i++) {
      const r = this.rockets[i];
      r.angle += r.orbitSpeed * dt;
      const calcPos = (a: number, out: THREE.Vector3) => {
        const cx = Math.cos(a) * r.orbitRadius;
        const cz = Math.sin(a) * r.orbitRadius;
        const cy =
          r.elevation +
          Math.sin(a * 2 + r.phase) * r.bobAmp +
          cz * r.tiltX +
          cx * r.tiltZ;
        out.set(cx, cy, cz);
      };
      calcPos(r.angle, this.tmpVec);
      calcPos(r.angle + r.orbitSpeed * 0.18, r.nextPos);
      r.handle.group.position.copy(this.tmpVec);
      // Forward is -Z, so orient nose toward direction of motion
      r.handle.group.lookAt(r.nextPos);
      r.handle.group.rotateY(Math.PI);

      // Flicker thruster flame cones
      const flick = 0.85 + Math.sin(this.elapsed * 32 + r.phase) * 0.18 + Math.random() * 0.1;
      r.handle.flameOuter.scale.set(0.95 + flick * 0.12, 0.95 + flick * 0.12, flick * 1.18);
      r.handle.flameInner.scale.set(0.95, 0.95, flick * 1.05);

      r.trailAccum += dt;
      if (r.trailAccum >= 0.055) {
        r.trailAccum = 0;
        r.handle.flameOuter.getWorldPosition(this.tmpVec2);
        this.tmpVel.set(
          (Math.random() - 0.5) * 1.6,
          (Math.random() - 0.5) * 1.6,
          (Math.random() - 0.5) * 1.6
        );
        this.spawnParticle(this.tmpVec2, this.tmpVel, '#ffaa4f', 0.55);
      }
    }

    // Animate orbiting satellites with rotating comms dish & blinking beacon
    for (let i = 0; i < this.satellites.length; i++) {
      const s = this.satellites[i];
      s.angle += s.orbitSpeed * dt;
      const sx = Math.cos(s.angle) * s.orbitRadius;
      const sz = Math.sin(s.angle) * s.orbitRadius;
      const sy = s.elevation + Math.sin(this.elapsed * 0.45 + s.phase) * 4.5 + sz * s.tilt;
      s.handle.group.position.set(sx, sy, sz);
      s.handle.group.rotation.x += s.tumble.x * dt;
      s.handle.group.rotation.y += s.tumble.y * dt;
      s.handle.group.rotation.z += s.tumble.z * dt;
      s.handle.dishPivot.rotation.y = Math.sin(this.elapsed * 0.8 + s.phase) * 0.6;

      const blinkOn = Math.sin(this.elapsed * 4.2 + s.phase) > 0.35;
      s.handle.beaconMat.color.set(blinkOn ? '#ff4f73' : '#2a121b');
      s.handle.beaconSprite.visible = blinkOn;
    }

    // Animate Jungle sky, reflective river/waterfall/mist, foliage wind sway, god-rays & wildlife
    if (this.jungleSkyHandle) this.jungleSkyHandle.update(this.elapsed);
    if (this.jungleFloorHandle) this.jungleFloorHandle.update(this.elapsed);
    if (this.jungleWaterHandle) this.jungleWaterHandle.update(this.elapsed);
    if (this.jungleFoliageHandle) {
      this.jungleFoliageHandle.update(this.elapsed);
      // Keep directional sun shadow frustum centered lightly on the serpent (snapped to prevent shimmer)
      const sx = Math.round(this.headPos.x / 8) * 8;
      const sz = Math.round(this.headPos.z / 8) * 8;
      this.keyLight.target.position.set(sx, 0, sz);
      this.keyLight.position.set(sx + 100, 145, sz - 125);
    }
    if (this.godRaysHandle) this.godRaysHandle.update(this.elapsed);
    if (this.fireflies) {
      this.fireflies.rotation.y += dt * 0.015;
    }
    for (let i = 0; i < this.jungleFliers.length; i++) {
      const f = this.jungleFliers[i];
      f.angle += f.orbitSpeed * dt;
      const calcPos = (a: number, out: THREE.Vector3) => {
        out.set(
          Math.cos(a) * f.orbitRadius,
          f.elevation + Math.sin(a * 3 + f.phase) * f.bobAmp,
          Math.sin(a) * f.orbitRadius
        );
      };
      calcPos(f.angle, this.tmpVec);
      // Macaws/butterflies face -Z locally, so lookAt behind to fly head-first!
      calcPos(f.angle - Math.sign(f.orbitSpeed) * 0.08, f.nextPos);
      f.handle.group.position.copy(this.tmpVec);
      f.handle.group.lookAt(f.nextPos);
      f.handle.update(this.elapsed, dt);
    }
    for (let i = 0; i < this.junglePerchers.length; i++) {
      this.junglePerchers[i].update(this.elapsed, dt);
    }
  }

  private updateStreaks(dt: number): void {
    const isWarp = this.phase === 'warping';
    const stretch = isWarp ? 7.5 : this.isBoosting ? 3.2 : 1.0;
    const speedFactor = (isWarp ? 210 : this.currentSpeed * (this.isBoosting ? 2.4 : 1.45)) * dt;

    this.tmpForward.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this.tmpRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this.tmpUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);

    const mat = this.streakLines.material as THREE.LineBasicMaterial;
    const isJungle = this.worldMode === 'jungle';
    mat.opacity = isWarp ? 0.72 : this.isBoosting ? (isJungle ? 0.28 : 0.45) : isJungle ? 0.04 : 0.16;

    for (let i = 0; i < this.streakSeeds.length; i++) {
      const s = this.streakSeeds[i];
      s.z += speedFactor * s.speed;
      if (s.z > 20) {
        s.z = -175 - Math.random() * 45;
        s.x = (Math.random() - 0.5) * 140;
        s.y = (Math.random() - 0.5) * 95;
      }
      const baseX = this.camera.position.x + this.tmpRight.x * s.x + this.tmpUp.x * s.y + this.tmpForward.x * (-s.z);
      const baseY = this.camera.position.y + this.tmpRight.y * s.x + this.tmpUp.y * s.y + this.tmpForward.y * (-s.z);
      const baseZ = this.camera.position.z + this.tmpRight.z * s.x + this.tmpUp.z * s.y + this.tmpForward.z * (-s.z);

      const tailLen = s.len * stretch;
      const i6 = i * 6;
      this.streakPositions[i6] = baseX;
      this.streakPositions[i6 + 1] = baseY;
      this.streakPositions[i6 + 2] = baseZ;
      this.streakPositions[i6 + 3] = baseX - this.tmpForward.x * tailLen;
      this.streakPositions[i6 + 4] = baseY - this.tmpForward.y * tailLen;
      this.streakPositions[i6 + 5] = baseZ - this.tmpForward.z * tailLen;
    }
    this.streakLines.geometry.attributes.position.needsUpdate = true;
  }

  private addScore(points: number): void {
    this.score += points;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this.isNewRecord = true;
      try {
        localStorage.setItem(HIGH_SCORE_KEY, String(this.highScore));
      } catch {
        // ignore storage errors
      }
    }
  }

  private pushToast(text: string, tone: HudToast['tone']): void {
    this.toastId += 1;
    this.cb.onToast({ id: this.toastId, text, tone });
  }

  private computeRadarAndWaypoint(): { radar: RadarBlip[]; waypoint: WaypointState } {
    const radar: RadarBlip[] = [];
    const range = this.worldMode === 'jungle' ? 155 : 95;
    this.tmpForward.set(0, 0, -1).applyQuaternion(this.headQuat);
    this.tmpRight.set(1, 0, 0).applyQuaternion(this.headQuat);
    this.tmpUp.set(0, 1, 0).applyQuaternion(this.headQuat);

    const addBlip = (p: THREE.Vector3, kind: RadarBlip['kind']) => {
      this.tmpVec.copy(p).sub(this.headPos);
      const dist = this.tmpVec.length();
      if (dist > range && kind !== 'portal') return;
      const fwd = this.tmpVec.dot(this.tmpForward) / range;
      const rgt = this.tmpVec.dot(this.tmpRight) / range;
      const up = this.tmpVec.dot(this.tmpUp) / range;
      const len = Math.hypot(rgt, fwd);
      const clamp = len > 0.94 ? 0.94 / len : 1;
      radar.push({ x: rgt * clamp, y: fwd * clamp, dz: up, kind });
    };

    this.asteroids.forEach((a) => addBlip(a.pos, 'asteroid'));
    this.mines.forEach((m) => addBlip(m.pos, 'mine'));
    this.powerups.forEach((p) => addBlip(p.pos, 'powerup'));
    this.cores.forEach((c) => addBlip(c.pos, 'core'));
    if (this.portalActive) addBlip(this.portalPos, 'portal');

    // Waypoint points to portal if awake, otherwise nearest Star Core
    let targetPos: THREE.Vector3 | null = null;
    let wpKind: 'core' | 'portal' = 'core';
    if (this.portalActive) {
      targetPos = this.portalPos;
      wpKind = 'portal';
    } else if (this.cores.length > 0) {
      let bestDist = Infinity;
      for (const c of this.cores) {
        const d = this.headPos.distanceTo(c.pos);
        if (d < bestDist) {
          bestDist = d;
          targetPos = c.pos;
        }
      }
    }

    const waypoint: WaypointState = {
      visible: false,
      onScreen: false,
      screenX: 0,
      screenY: 0,
      angleRad: 0,
      distance: 0,
      kind: wpKind,
    };

    if (targetPos && this.phase === 'playing') {
      const dist = this.headPos.distanceTo(targetPos);
      waypoint.distance = Math.round(dist);
      const proj = this.tmpVec3.copy(targetPos).project(this.camera);
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      const inFront = proj.z < 1;
      const sx = (proj.x * 0.5 + 0.5) * w;
      const sy = (-proj.y * 0.5 + 0.5) * h;

      const onScreen = inFront && sx > 52 && sx < w - 52 && sy > 76 && sy < h - 76;
      if (onScreen && wpKind === 'portal') {
        waypoint.visible = true;
        waypoint.onScreen = true;
        waypoint.screenX = sx;
        waypoint.screenY = sy;
      } else if (!onScreen) {
        waypoint.visible = true;
        waypoint.onScreen = false;
        let dx = sx - w * 0.5;
        let dy = sy - h * 0.5;
        if (!inFront) {
          dx = -dx;
          dy = -dy;
        }
        const angle = Math.atan2(dy, dx);
        // Safe inner ellipse clear of HUD cards, radar, D-pad & Boost/Slow buttons
        const rx = Math.max(120, Math.min(w * 0.5 - 205, w * 0.3));
        const ry = Math.max(90, Math.min(h * 0.5 - 155, h * 0.29));
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const t = Math.min(
          Math.abs(cos) > 0.001 ? rx / Math.abs(cos) : Infinity,
          Math.abs(sin) > 0.001 ? ry / Math.abs(sin) : Infinity
        );
        waypoint.screenX = w * 0.5 + cos * t;
        waypoint.screenY = h * 0.5 + sin * t;
        waypoint.angleRad = angle + Math.PI * 0.5;
      }
    }

    return { radar, waypoint };
  }

  private emitHud(): void {
    const { radar, waypoint } = this.computeRadarAndWaypoint();

    // Project Pippin's floating emoji anchor right above his head in 3D space
    this.mouseRider.anchor.getWorldPosition(this.tmpVec3);
    this.tmpVec3.project(this.camera);
    const meta = EMOTE_META[this.currentEmote];
    const cw = this.container.clientWidth;
    const ch = this.container.clientHeight;
    const sx = (this.tmpVec3.x * 0.5 + 0.5) * cw;
    const sy = (-this.tmpVec3.y * 0.5 + 0.5) * ch;
    const bubbleVisible =
      (this.phase === 'playing' || this.phase === 'warping' || this.phase === 'menu') &&
      this.tmpVec3.z < 1 &&
      sx > 24 &&
      sx < cw - 24 &&
      sy > 24 &&
      sy < ch - 24;
    const mouseBubble: MouseBubbleState = {
      visible: bubbleVisible,
      screenX: sx,
      screenY: sy,
      emoji: meta.emoji,
      label: meta.label,
      emote: this.currentEmote,
      pulseKey: this.emotePulseKey,
    };

    this.cb.onHudUpdate({
      phase: this.phase,
      worldMode: this.worldMode,
      score: this.score,
      highScore: this.highScore,
      isNewRecord: this.isNewRecord,
      length: this.worldMode === 'jungle' ? 1 + this.mouseBuddies.length : this.segmentCount,
      speed: Math.round(Math.abs(this.currentSpeed)),
      combo: this.combo,
      comboTimeRatio: this.combo > 0 ? this.comboTimer / COMBO_WINDOW : 0,
      boost: this.boost,
      isBoosting: this.isBoosting,
      isBraking: this.isBraking,
      hasShield: this.hasShield,
      magnetRatio: this.magnetTimer / POWERUP_DURATION.magnet,
      surgeRatio: this.surgeTimer / POWERUP_DURATION.surge,
      galaxyIndex: this.galaxyIndex,
      galaxyNumeral: this.theme.numeral,
      galaxyName: this.theme.name,
      galaxySubtitle: this.theme.subtitle,
      galaxyAccent: this.theme.accentHex,
      coresCollected: this.coresCollected,
      coresRequired: this.theme.coresRequired,
      portalActive: this.portalActive,
      muted: this.audio.isMuted(),
      pointerMode: this.pointerMode,
      invertPitch: this.invertPitch,
      turnSensitivity: this.turnSensitivity,
      activeInput: { ...this.lastActiveInput },
      deathReason: this.deathReason,
      totalCoresRun: this.totalCoresRun,
      galaxiesCrossed: this.galaxiesCrossed,
      bestCombo: this.bestCombo,
      radar,
      waypoint,
      mouseBubble,
      bannerNonce: this.bannerNonce,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);

    this.clearGalaxyEnvironment();
    this.clearEntities();
    this.portalHandle?.dispose();
    this.mouseRider.dispose();
    this.mouseBuddies.forEach((b) => b.handle.dispose());
    this.mouseBuddies = [];
    this.coreGeo.dispose();
    this.coreRingGeo.dispose();
    this.coreMat.dispose();
    this.coreRingMat.dispose();
    this.asteroidMat.dispose();
    this.headHandle.dispose();
    this.bodyHandle.dispose();
    this.finGeo.dispose();
    this.finMat.dispose();
    this.starTex.dispose();
    this.flareTex.dispose();
    this.barkTex.map.dispose();
    this.barkTex.bumpMap.dispose();
    this.stoneTex.dispose();
    this.waterTex.dispose();
    this.rayTex.dispose();
    this.streakLines.geometry.dispose();
    (this.streakLines.material as THREE.Material).dispose();
    this.particlePoints.geometry.dispose();
    (this.particlePoints.material as THREE.Material).dispose();
    this.audio.dispose();
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { MediterraneanAudio } from './audio.js';

// ============================================================================
// SANT MATEU — 19 CARRER DE SANT FRANCESC (Photorealistic WebGL2 Desktop+Phone)
// Uses exact Blender v2 HQ house, Google Maps/Street View Sant Mateu village,
// and 54-bone rigged protagonist with Idle/Walk/Run animations + real HDRIs.
//
// Three.js glTF Coordinate System (Blender X, Y, Z -> Three X, Z, -Y):
//   X: -X East (#17..#9, C. Sant Antoni -25), +X West (#21..#37, C. Verge +41)
//   Y: Height (-0.05 street, 0.00 RDC, 2.85 1F, 5.65 2F, 8.46 3F/Terrace)
//   Z: +Z Street (0..+3.80), -Z Into #19 (0..-8.37) & Parc del Pla de Sant Pere (-47)
// ============================================================================

const isTouchDevice =
  'ontouchstart' in window ||
  navigator.maxTouchPoints > 0 ||
  window.matchMedia('(pointer: coarse)').matches;

const audio = new MediterraneanAudio();

// DOM references
const canvas = document.getElementById('game-canvas');
const loadingScreen = document.getElementById('loading-screen');
const loadBar = document.getElementById('load-bar');
const loadStatus = document.getElementById('load-status');
const titleScreen = document.getElementById('title-screen');
const btnPlay = document.getElementById('btn-play');
const hud = document.getElementById('hud');
const zoneLabel = document.getElementById('zone-label');
const discoveryPill = document.getElementById('discovery-pill');
const toastBanner = document.getElementById('toast-banner');
const btnDoorPrompt = document.getElementById('btn-door-prompt');
const btnTime = document.getElementById('btn-time');
const btnPlaces = document.getElementById('btn-places');
const btnShades = document.getElementById('btn-shades');
const btnTouchToggle = document.getElementById('btn-touch-toggle');
const btnPause = document.getElementById('btn-pause');
const placesDrawer = document.getElementById('places-drawer');
const btnPlacesClose = document.getElementById('btn-places-close');
const pauseModal = document.getElementById('pause-modal');
const btnResume = document.getElementById('btn-resume');
const btnRestart = document.getElementById('btn-restart');
const sliderSfx = document.getElementById('slider-sfx');
const wonModal = document.getElementById('won-modal');
const wonSummary = document.getElementById('won-summary');
const btnContinue = document.getElementById('btn-continue');
const btnWonRestart = document.getElementById('btn-won-restart');
const touchLayer = document.getElementById('touch-layer');
const touchLookZone = document.getElementById('touch-look-zone');
const joyZone = document.getElementById('joy-zone');
const joyKnob = document.getElementById('joy-knob');
const tbtnDoor = document.getElementById('tbtn-door');
const tbtnJump = document.getElementById('tbtn-jump');
const tbtnRun = document.getElementById('tbtn-run');
const minimapCanvas = document.getElementById('minimap');
const minimapCtx = minimapCanvas.getContext('2d');

// Renderer & Scene
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouchDevice ? 1.5 : 2.0));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xc4d3e0, 0.0016);

const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.12, 650);
const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();

// Lighting
const hemiLight = new THREE.HemisphereLight(0x96c0e8, 0x5c4f42, 0.65);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff0d4, 2.2);
sunLight.position.set(28, 52, 34);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(isTouchDevice ? 1024 : 2048, isTouchDevice ? 1024 : 2048);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 140;
sunLight.shadow.camera.left = -45;
sunLight.shadow.camera.right = 45;
sunLight.shadow.camera.top = 45;
sunLight.shadow.camera.bottom = -45;
sunLight.shadow.bias = -0.0005;
sunLight.shadow.normalBias = 0.03;
scene.add(sunLight);

// 6 Warm interior point lights inside #19 (RDC, 1F, 2F, 3F Bulkhead)
const interiorLightSpecs = [
  [0.0, 2.38, -1.95, 7.5],
  [0.0, 2.38, -6.20, 7.0],
  [0.0, 5.18, -2.05, 7.5],
  [0.0, 5.18, -6.20, 7.0],
  [0.0, 7.65, -2.00, 7.0],
  [-0.45, 10.05, -2.10, 6.0],
];
const interiorLights = interiorLightSpecs.map(([x, y, z, dist]) => {
  const lt = new THREE.PointLight(0xffe4bc, 3.2, dist, 1.5);
  lt.position.set(x, y, z);
  scene.add(lt);
  return lt;
});

// Game State
const state = {
  mode: 'loading', // loading | title | playing | paused | won
  timeIdx: 0,      // 0 Day, 1 Sunset, 2 Night
  discovered: new Set(),
  freeRoamAfterWin: false,
  elapsed: 0,
  toastTimer: 0,
  touchEnabled: isTouchDevice,
  touchRunToggle: false,
  nearDoor: null,
  currentZone: 'CARRER DE SANT FRANCESC',
};

// Fast-Travel Spots (Three.js world coordinates aligned to real OSM Sant Mateu map)
const PLACES = {
  street:   { pos: new THREE.Vector3(0.0, -0.04, 2.05),   yaw: Math.PI, camYaw: 0.25 },
  rdc:      { pos: new THREE.Vector3(-0.05, 0.02, -1.35), yaw: Math.PI, camYaw: 0.0 },
  floor1:   { pos: new THREE.Vector3(0.0, 2.88, -1.85),   yaw: Math.PI, camYaw: 0.0 },
  floor2:   { pos: new THREE.Vector3(-0.05, 5.68, -1.85), yaw: Math.PI, camYaw: 0.0 },
  bulkhead: { pos: new THREE.Vector3(-0.35, 8.48, -1.85), yaw: 0.0,     camYaw: Math.PI },
  terrace:  { pos: new THREE.Vector3(2.25, 8.49, -1.35),  yaw: -0.6,    camYaw: -2.4 },
  park:     { pos: new THREE.Vector3(-2.5, 0.08, -42.5),  yaw: Math.PI, camYaw: 0.15 },
};

// 6 Iconic Landmarks (aligned to real OSM Sant Mateu map)
const LANDMARKS = [
  { id: 'entry',   label: '19 Carrer de Sant Francesc', pos: new THREE.Vector3(0.0, 0.65, 1.05) },
  { id: 'rdc',     label: 'RDC Catalan-Vault Stairs',   pos: new THREE.Vector3(-0.1, 0.65, -2.75) },
  { id: 'floor1',  label: '1st Floor Living & Kitchen', pos: new THREE.Vector3(0.0, 3.45, -2.20) },
  { id: 'floor2',  label: '2nd Floor Beamed Bedroom',   pos: new THREE.Vector3(0.0, 6.25, -2.05) },
  { id: 'terrace', label: 'L-Shaped Rooftop Terrace',   pos: new THREE.Vector3(2.2, 9.05, -1.65) },
  { id: 'park',    label: 'Parc del Pla de Sant Pere',  pos: new THREE.Vector3(-2.5, 0.75, -49.0) },
];
const beaconMeshes = [];
let realMapData = { streets: [], parks: [] };

// World, Doors & Character Containers
const collidableMeshes = [];
const doors = [];
let playerRoot = new THREE.Group();
scene.add(playerRoot);
let playerVisual = null;
let playerMixer = null;
let animActions = {};
let activeAction = null;
let sunglassesNode = null;

// Player Physics State
const player = {
  pos: new THREE.Vector3(0.0, -0.04, 2.05),
  velY: 0,
  yaw: Math.PI, // Facing -Z (looking straight at #19's green double doors!)
  grounded: true,
  speedNorm: 0,
  stepTimer: 0,
  jumpQueued: false,
};

// Camera Orbit State
const camRig = {
  yaw: -0.78,      // Title angle looking down sunlit Carrer de Sant Francesc toward #19
  pitch: 0.16,
  distance: 3.4,
  desiredDist: 3.6,
  smoothPos: new THREE.Vector3(2.2, 1.8, 3.2),
  smoothLook: new THREE.Vector3(0.0, 1.45, 1.0),
};

// Input State
const keys = {};
const joyInput = { x: 0, y: 0, active: false, id: null };
const mouseOrbit = { dragging: false, lastX: 0, lastY: 0 };
const touchLook = { id: null, lastX: 0, lastY: 0, pinchDist: 0 };

// HDRI Cache
const hdriEnvCache = {};
const rgbeLoader = new RGBELoader();
const TIME_CONFIGS = [
  {
    name: '☀ DAY',
    hdr: './assets/hdri/day.hdr',
    sunColor: 0xfff0d4,
    sunInt: 2.35,
    sunPos: [28, 54, 32],
    hemiSky: 0x98c4ec,
    hemiGnd: 0x5c4f42,
    hemiInt: 0.72,
    fogColor: 0xc4d4e2,
    fogDens: 0.0014,
    exposure: 1.08,
    intLight: 3.0,
  },
  {
    name: '🌇 SUNSET',
    hdr: './assets/hdri/sunset.hdr',
    sunColor: 0xffa65c,
    sunInt: 2.1,
    sunPos: [56, 17, 16],
    hemiSky: 0xd1947c,
    hemiGnd: 0x3b2a22,
    hemiInt: 0.58,
    fogColor: 0xd4a07e,
    fogDens: 0.0021,
    exposure: 1.02,
    intLight: 4.8,
  },
  {
    name: '🌙 NIGHT',
    hdr: './assets/hdri/night.hdr',
    sunColor: 0x8eb4e8,
    sunInt: 0.55,
    sunPos: [-22, 42, -26],
    hemiSky: 0x263552,
    hemiGnd: 0x13161d,
    hemiInt: 0.42,
    fogColor: 0x161d2b,
    fogDens: 0.0030,
    exposure: 0.85,
    intLight: 7.5,
  },
];

async function applyTimeOfDay(idx) {
  state.timeIdx = idx % TIME_CONFIGS.length;
  const cfg = TIME_CONFIGS[state.timeIdx];
  btnTime.textContent = cfg.name;

  sunLight.color.setHex(cfg.sunColor);
  sunLight.intensity = cfg.sunInt;
  sunLight.position.set(...cfg.sunPos);
  hemiLight.color.setHex(cfg.hemiSky);
  hemiLight.groundColor.setHex(cfg.hemiGnd);
  hemiLight.intensity = cfg.hemiInt;
  scene.fog.color.setHex(cfg.fogColor);
  scene.fog.density = cfg.fogDens;
  renderer.toneMappingExposure = cfg.exposure;
  interiorLights.forEach((lt) => { lt.intensity = cfg.intLight; });

  if (!hdriEnvCache[cfg.hdr]) {
    try {
      const tex = await rgbeLoader.loadAsync(cfg.hdr);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const envRT = pmrem.fromEquirectangular(tex);
      hdriEnvCache[cfg.hdr] = { env: envRT.texture, bg: tex };
    } catch (e) {
      console.warn('HDRI load fallback:', e);
    }
  }
  const cached = hdriEnvCache[cfg.hdr];
  if (cached) {
    scene.environment = cached.env;
    scene.background = cached.bg;
  }
}

// ============================================================================
// ASSET LOADING (Parallel progress across 3 GLBs + Day HDRI)
// ============================================================================
const gltfLoader = new GLTFLoader();
const loadProgress = { house: 0, village: 0, player: 0, hdr: 0 };

function updateLoadUI() {
  const total =
    loadProgress.house * 0.45 +
    loadProgress.village * 0.35 +
    loadProgress.player * 0.14 +
    loadProgress.hdr * 0.06;
  const pct = Math.min(99, Math.round(total * 100));
  loadBar.style.width = `${pct}%`;
  loadStatus.textContent = `Loading Sant Mateu & 19 Carrer de Sant Francesc… ${pct}%`;
}

function loadGLB(url, key) {
  return new Promise((resolve, reject) => {
    gltfLoader.load(
      url,
      (gltf) => {
        loadProgress[key] = 1;
        updateLoadUI();
        resolve(gltf);
      },
      (ev) => {
        if (ev.total > 0) {
          loadProgress[key] = Math.min(0.98, ev.loaded / ev.total);
          updateLoadUI();
        }
      },
      reject
    );
  });
}

function calibrateMaterial(mat) {
  if (!mat) return;
  const n = (mat.name || '').toLowerCase();
  if (n.includes('glass') || n.includes('skylight') || n.includes('sunglass')) {
    mat.transparent = true;
    mat.opacity = n.includes('sunglass') ? 0.85 : (n.includes('amber') ? 0.56 : 0.30);
    mat.roughness = 0.12;
    mat.depthWrite = false;
  }
  if (n.includes('plaster') || n.includes('stucco') || n.includes('stone') || n.includes('brick') || n.includes('concrete') || n.includes('hill')) {
    if (typeof mat.roughness === 'number') mat.roughness = Math.max(mat.roughness, 0.78);
  }
  mat.needsUpdate = true;
}

function setupDoors(houseScene) {
  const doorSpecs = {
    Door_Entry_Front_Left:  { label: 'Front Door',      deltaY: +1.72, group: 'front' },
    Door_Entry_Front_Right: { label: 'Front Door',      deltaY: -1.72, group: 'front' },
    Door_1F_Balcony_Left:   { label: '1F Balcony Door', deltaY: +1.60, group: 'balc' },
    Door_1F_Balcony_Right:  { label: '1F Balcony Door', deltaY: -1.60, group: 'balc' },
    Door_2F_Bedroom_Flush:  { label: '2F Bedroom Door', deltaY: +1.36, group: null, startsOpen: true },
    Door_3F_Terrace_3Pane:  { label: '3F Terrace Door', deltaY: -0.73, group: null, startsOpen: true },
  };

  houseScene.traverse((obj) => {
    if (!doorSpecs[obj.name]) return;
    const spec = doorSpecs[obj.name];
    const baseY = obj.rotation.y;
    const meshes = [];
    obj.traverse((c) => {
      if (c.isMesh) {
        c.userData.isDoorMesh = true;
        meshes.push(c);
      }
    });
    const entry = {
      name: obj.name,
      node: obj,
      label: spec.label,
      group: spec.group,
      baseY,
      openY: spec.startsOpen ? baseY : baseY + spec.deltaY,
      closedY: spec.startsOpen ? baseY + spec.deltaY : baseY,
      isOpen: !!spec.startsOpen,
      targetY: baseY,
      meshes,
      worldPos: new THREE.Vector3(),
    };
    obj.getWorldPosition(entry.worldPos);
    doors.push(entry);
  });
}

function toggleDoor(doorEntry) {
  if (!doorEntry) return;
  const targetOpen = !doorEntry.isOpen;
  const apply = (d) => {
    d.isOpen = targetOpen;
    d.targetY = targetOpen ? d.openY : d.closedY;
  };
  apply(doorEntry);
  if (doorEntry.group) {
    doors.forEach((other) => {
      if (other !== doorEntry && other.group === doorEntry.group) apply(other);
    });
  }
  audio.playDoor(targetOpen);
}

function findNearestDoor() {
  let best = null;
  let bestDist = 2.35;
  const pEye = new THREE.Vector3(player.pos.x, player.pos.y + 0.9, player.pos.z);
  for (const d of doors) {
    const dp = new THREE.Vector3(d.worldPos.x, d.worldPos.y + 0.9, d.worldPos.z);
    const dist = pEye.distanceTo(dp);
    if (dist < bestDist) {
      bestDist = dist;
      best = d;
    }
  }
  return best;
}

function buildLandmarkBeacons() {
  const geo = new THREE.OctahedronGeometry(0.22, 0);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xf2b134,
    emissive: 0xf2b134,
    emissiveIntensity: 1.6,
    roughness: 0.25,
    metalness: 0.2,
  });
  for (const lm of LANDMARKS) {
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(lm.pos);
    m.position.y += 0.5;
    m.userData.lm = lm;
    m.userData.baseY = m.position.y;
    scene.add(m);
    beaconMeshes.push(m);
  }
}

async function initWorld() {
  try {
    const [houseGltf, villageGltf, playerGltf, mapJson] = await Promise.all([
      loadGLB('./assets/web/house_web.glb', 'house'),
      loadGLB('./assets/web/village_web.glb', 'village'),
      loadGLB('./assets/web/player_web.glb', 'player'),
      fetch('./assets/web/sant_mateu_map.json').then((r) => r.json()).catch(() => ({ streets: [], parks: [] })),
      applyTimeOfDay(0).then(() => { loadProgress.hdr = 1; updateLoadUI(); }),
    ]);
    realMapData = mapJson || { streets: [], parks: [] };

    // 1. House
    const houseRoot = houseGltf.scene;
    houseRoot.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = !isTouchDevice;
        o.receiveShadow = true;
        if (Array.isArray(o.material)) o.material.forEach(calibrateMaterial);
        else calibrateMaterial(o.material);
        const ln = o.name.toLowerCase();
        // Exclude tiny clotheslines/wires/lamps from blocking collision
        if (!ln.includes('antenna') && !ln.includes('pendant') && !ln.includes('electrical') && !ln.includes('plaque')) {
          collidableMeshes.push(o);
        }
      }
    });
    scene.add(houseRoot);
    houseRoot.updateMatrixWorld(true);
    setupDoors(houseRoot);

    // 2. Village
    const villageRoot = villageGltf.scene;
    villageRoot.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = !isTouchDevice && o.name.includes('Hero');
        o.receiveShadow = true;
        if (Array.isArray(o.material)) o.material.forEach(calibrateMaterial);
        else calibrateMaterial(o.material);
        collidableMeshes.push(o);
      }
    });
    scene.add(villageRoot);
    villageRoot.updateMatrixWorld(true);

    // 3. Rigged Character + Idle/Walk/Run Animations
    playerVisual = playerGltf.scene;
    playerVisual.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        if (Array.isArray(o.material)) o.material.forEach(calibrateMaterial);
        else calibrateMaterial(o.material);
        if (o.name.toLowerCase().includes('sunglass')) sunglassesNode = o;
      }
    });
    // Blender character faces -Y -> glTF faces +Z! Keep facing forward (+Z) in local PlayerRoot!
    playerRoot.add(playerVisual);
    playerRoot.position.copy(player.pos);
    playerRoot.rotation.y = player.yaw;

    if (playerGltf.animations && playerGltf.animations.length > 0) {
      playerMixer = new THREE.AnimationMixer(playerVisual);
      for (const clip of playerGltf.animations) {
        const cn = clip.name.toLowerCase();
        const act = playerMixer.clipAction(clip);
        if (cn.includes('idle')) animActions.idle = act;
        else if (cn.includes('walk')) animActions.walk = act;
        else if (cn.includes('run')) animActions.run = act;
      }
      activeAction = animActions.idle || Object.values(animActions)[0];
      if (activeAction) activeAction.play();
    }

    buildLandmarkBeacons();

    // Done loading -> Show Title Screen!
    loadBar.style.width = '100%';
    loadStatus.textContent = 'Ready!';
    setTimeout(() => {
      loadingScreen.classList.add('hidden');
      setMode('title');
      syncTouchUI();
    }, 220);
  } catch (err) {
    console.error('World load error:', err);
    loadStatus.textContent = `Load error: ${err.message || err}`;
  }
}

// ============================================================================
// COLLISION & STAIR CLIMBING (Raycaster against real House + Village meshes)
// ============================================================================
const raycaster = new THREE.Raycaster();
const downDir = new THREE.Vector3(0, -1, 0);
const tmpOrigin = new THREE.Vector3();
const tmpDir = new THREE.Vector3();

function getActiveColliders() {
  // Filter out open door meshes dynamically so walking through open doors is effortless
  return collidableMeshes.filter((m) => {
    if (!m.userData.isDoorMesh) return true;
    const parentDoor = doors.find((d) => d.meshes.includes(m));
    return parentDoor ? !parentDoor.isOpen : true;
  });
}

function sampleGroundHeight(x, y, z, activeColliders) {
  tmpOrigin.set(x, y + 0.62, z);
  raycaster.set(tmpOrigin, downDir);
  raycaster.near = 0.02;
  raycaster.far = 3.2;
  const hits = raycaster.intersectObjects(activeColliders, false);
  for (const h of hits) {
    if (h.face && h.face.normal) {
      // Check world-space normal points upward enough to walk on (stairs/floors/ramps)
      const wn = h.face.normal.clone().transformDirection(h.object.matrixWorld);
      if (wn.y > 0.45) return h.point.y;
    } else {
      return h.point.y;
    }
  }
  return null;
}

function resolveHorizontalMove(curPos, dx, dz, activeColliders) {
  const moveLen = Math.hypot(dx, dz);
  if (moveLen < 0.0001) return { x: curPos.x, z: curPos.z };

  const radius = 0.23;
  const tryStep = (sx, sz) => {
    const len = Math.hypot(sx, sz);
    if (len < 0.0001) return false;
    tmpDir.set(sx / len, 0, sz / len);
    // Cast at knee/waist (0.58) and chest (1.28) so steps <= 0.45m don't block climbing!
    for (const h of [0.58, 1.28]) {
      tmpOrigin.set(curPos.x, curPos.y + h, curPos.z);
      raycaster.set(tmpOrigin, tmpDir);
      raycaster.near = 0.01;
      raycaster.far = len + radius;
      const hits = raycaster.intersectObjects(activeColliders, false);
      if (hits.length > 0) return true;
    }
    return false;
  };

  if (!tryStep(dx, dz)) return { x: curPos.x + dx, z: curPos.z + dz };
  // Wall sliding fallback (try X alone, then Z alone)
  if (Math.abs(dx) > 0.0005 && !tryStep(dx, 0)) return { x: curPos.x + dx, z: curPos.z };
  if (Math.abs(dz) > 0.0005 && !tryStep(0, dz)) return { x: curPos.x, z: curPos.z + dz };
  return { x: curPos.x, z: curPos.z };
}

// ============================================================================
// STATE, UI & LANDMARKS
// ============================================================================
function setMode(m) {
  state.mode = m;
  titleScreen.classList.toggle('hidden', m !== 'title');
  hud.classList.toggle('hidden', m !== 'playing');
  pauseModal.classList.toggle('hidden', m !== 'paused');
  wonModal.classList.toggle('hidden', m !== 'won');
  placesDrawer.classList.add('hidden');
  syncTouchUI();
}

function syncTouchUI() {
  const show = state.mode === 'playing' && state.touchEnabled;
  touchLayer.classList.toggle('hidden', !show);
  document.body.classList.toggle('touch-mode', state.touchEnabled);
  btnTouchToggle.classList.toggle('active', state.touchEnabled);
}

function showToast(text) {
  toastBanner.textContent = text;
  toastBanner.classList.remove('hidden');
  state.toastTimer = 3.2;
}

function discoverLandmark(lm) {
  if (state.discovered.has(lm.id)) return;
  state.discovered.add(lm.id);
  discoveryPill.textContent = `DISCOVERED ${state.discovered.size} / ${LANDMARKS.length}`;
  showToast(`DISCOVERED: ${lm.label.toUpperCase()}`);
  audio.playChime();

  const b = beaconMeshes.find((m) => m.userData.lm.id === lm.id);
  if (b) b.visible = false;

  if (!state.freeRoamAfterWin && state.discovered.size >= LANDMARKS.length) {
    wonSummary.textContent = `You explored all ${LANDMARKS.length} landmarks across 19 Carrer de Sant Francesc & Sant Mateu in ${Math.round(state.elapsed)}s!`;
    setMode('won');
  }
}

function distPointSeg2D(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const wx = px - ax, wy = py - ay;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - ax, py - ay);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - bx, py - by);
  const t = c1 / c2;
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function updateZoneLabel() {
  const p = player.pos;
  const inHouse = p.x >= -1.6 && p.x <= 1.6 && p.z >= -8.5 && p.z <= 0.2;
  const onTerrace = p.x >= 0.4 && p.x <= 4.3 && p.z >= -4.25 && p.z <= 0.2 && p.y >= 8.0;
  let z = 'CARRER DE SANT FRANCESC';

  if (onTerrace) z = '#19 — L-SHAPED ROOFTOP TERRACE';
  else if (inHouse) {
    if (p.y >= 8.0) z = '#19 — 3F WATER TANK BULKHEAD';
    else if (p.y >= 5.2) z = '#19 — 2F BEDROOM & ATTIC';
    else if (p.y >= 2.4) z = '#19 — 1ST FLOOR LIVING & KITCHEN';
    else z = '#19 — GROUND FLOOR (RDC)';
  } else if (p.x >= -16.5 && p.x <= 11.5 && p.z <= -29.0 && p.z >= -70.0) {
    z = 'PARC DEL PLA DE SANT PERE';
  } else if (realMapData.streets && realMapData.streets.length > 0) {
    // Match exact real Spanish street name from OpenStreetMap! (Three Z = -Blender Y)
    const bx = p.x;
    const by = -p.z;
    let bestName = null;
    let bestD = 18.0;
    for (const st of realMapData.streets) {
      if (!st.name || !st.pts || st.pts.length < 2) continue;
      for (let i = 0; i < st.pts.length - 1; i++) {
        const d = distPointSeg2D(bx, by, st.pts[i][0], st.pts[i][1], st.pts[i + 1][0], st.pts[i + 1][1]);
        if (d < bestD) {
          bestD = d;
          bestName = st.name;
        }
      }
    }
    if (bestName) z = bestName.toUpperCase();
  }

  if (z !== state.currentZone) {
    state.currentZone = z;
    zoneLabel.textContent = z;
  }
}

function teleportTo(placeKey) {
  const sp = PLACES[placeKey];
  if (!sp) return;
  player.pos.copy(sp.pos);
  player.velY = 0;
  player.yaw = sp.yaw;
  camRig.yaw = sp.camYaw;
  camRig.pitch = 0.14;
  // Auto-open front door if teleporting to RDC
  if (placeKey === 'rdc') {
    const fd = doors.find((d) => d.name === 'Door_Entry_Front_Left');
    if (fd && !fd.isOpen) toggleDoor(fd);
  }
  placesDrawer.classList.add('hidden');
}

function restartGame() {
  state.discovered.clear();
  state.freeRoamAfterWin = false;
  state.elapsed = 0;
  discoveryPill.textContent = `DISCOVERED 0 / ${LANDMARKS.length}`;
  beaconMeshes.forEach((b) => { b.visible = true; });
  doors.forEach((d) => {
    const startOpen = d.name.includes('2F') || d.name.includes('3F');
    d.isOpen = startOpen;
    d.targetY = startOpen ? d.openY : d.closedY;
  });
  teleportTo('street');
  setMode('playing');
}

function switchAnim(targetName) {
  const next = animActions[targetName];
  if (!next || next === activeAction) return;
  next.reset().fadeIn(0.18).play();
  if (activeAction) activeAction.fadeOut(0.18);
  activeAction = next;
}

// ============================================================================
// MINIMAP (Real Sant Mateu OpenStreetMap GTA Radar!)
// ============================================================================
function drawMinimap() {
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const scale = 1.65; // pixels per meter

  minimapCtx.clearRect(0, 0, w, h);
  minimapCtx.fillStyle = '#181e28';
  minimapCtx.fillRect(0, 0, w, h);

  minimapCtx.save();
  minimapCtx.translate(cx, cy);

  // Blender (bx, by) -> Three.js (bx, -by); Minimap: +X right, +Z (North) UP -> canvasY = -(wz - pz)
  const toMapThree = (wx, wz) => [(wx - player.pos.x) * scale, -(wz - player.pos.z) * scale];
  const toMapOSM = (bx, by) => toMapThree(bx, -by);

  // 1. Real OSM Park polygons (Parc del Pla de Sant Pere)
  if (realMapData.parks) {
    minimapCtx.fillStyle = '#2d613c';
    for (const pk of realMapData.parks) {
      if (!pk.pts || pk.pts.length < 3) continue;
      minimapCtx.beginPath();
      pk.pts.forEach(([bx, by], idx) => {
        const [mx, my] = toMapOSM(bx, by);
        if (idx === 0) minimapCtx.moveTo(mx, my);
        else minimapCtx.lineTo(mx, my);
      });
      minimapCtx.closePath();
      minimapCtx.fill();
    }
  }

  // 2. Real OSM Street Polylines of Sant Mateu!
  if (realMapData.streets) {
    minimapCtx.lineCap = 'round';
    minimapCtx.lineJoin = 'round';
    for (const st of realMapData.streets) {
      if (!st.pts || st.pts.length < 2) continue;
      minimapCtx.strokeStyle = st.highway === 'tertiary' ? '#6c7685' : '#505966';
      minimapCtx.lineWidth = Math.max(2.5, (st.width || 4.2) * scale);
      minimapCtx.beginPath();
      st.pts.forEach(([bx, by], idx) => {
        const [mx, my] = toMapOSM(bx, by);
        if (idx === 0) minimapCtx.moveTo(mx, my);
        else minimapCtx.lineTo(mx, my);
      });
      minimapCtx.stroke();
    }
  }

  // 3. #19 Carrer de Sant Francesc highlight
  minimapCtx.fillStyle = '#378b53';
  const [hX, hY] = toMapThree(-1.47, 0);
  minimapCtx.fillRect(hX, hY, 3.0 * scale, 8.4 * scale);

  // 4. Undiscovered Landmark Dots
  for (const lm of LANDMARKS) {
    if (state.discovered.has(lm.id)) continue;
    const [lx, ly] = toMapThree(lm.pos.x, lm.pos.z);
    minimapCtx.fillStyle = '#f2b134';
    minimapCtx.beginPath();
    minimapCtx.arc(lx, ly, 4.0, 0, Math.PI * 2);
    minimapCtx.fill();
  }

  // 5. Player heading arrow
  minimapCtx.rotate(-player.yaw + Math.PI);
  minimapCtx.fillStyle = '#ffffff';
  minimapCtx.beginPath();
  minimapCtx.moveTo(0, -7);
  minimapCtx.lineTo(5, 6);
  minimapCtx.lineTo(0, 3);
  minimapCtx.lineTo(-5, 6);
  minimapCtx.closePath();
  minimapCtx.fill();

  minimapCtx.restore();
}

// ============================================================================
// EVENTS (Keyboard, Mouse, Multi-Touch Virtual Joystick + Orbit + Pinch)
// ============================================================================
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (state.mode === 'title' && (e.code === 'Space' || e.code === 'Enter')) {
    audio.unlock();
    setMode('playing');
    return;
  }
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (state.mode === 'playing') setMode('paused');
    else if (state.mode === 'paused') setMode('playing');
  }
  if (state.mode !== 'playing') return;
  if (e.code === 'Space') player.jumpQueued = true;
  if (e.code === 'KeyE' && state.nearDoor) toggleDoor(state.nearDoor);
  if (e.code === 'KeyT') applyTimeOfDay(state.timeIdx + 1);
  if (e.code === 'KeyG' && sunglassesNode) sunglassesNode.visible = !sunglassesNode.visible;
  if (e.code === 'KeyF') placesDrawer.classList.toggle('hidden');
  if (e.code === 'KeyM') { state.touchEnabled = !state.touchEnabled; syncTouchUI(); }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

// Mouse drag orbit + scroll zoom on Desktop
canvas.addEventListener('mousedown', (e) => {
  if (state.mode !== 'playing') return;
  mouseOrbit.dragging = true;
  mouseOrbit.lastX = e.clientX;
  mouseOrbit.lastY = e.clientY;
});
window.addEventListener('mousemove', (e) => {
  if (!mouseOrbit.dragging || state.mode !== 'playing') return;
  const dx = e.clientX - mouseOrbit.lastX;
  const dy = e.clientY - mouseOrbit.lastY;
  mouseOrbit.lastX = e.clientX;
  mouseOrbit.lastY = e.clientY;
  camRig.yaw -= dx * 0.0065;
  camRig.pitch = Math.max(-0.22, Math.min(1.05, camRig.pitch + dy * 0.005));
});
window.addEventListener('mouseup', () => { mouseOrbit.dragging = false; });
canvas.addEventListener('wheel', (e) => {
  if (state.mode !== 'playing') return;
  camRig.desiredDist = Math.max(1.4, Math.min(6.2, camRig.desiredDist + e.deltaY * 0.0025));
}, { passive: true });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Auto-enable touch controls if user touches screen on a hybrid device
window.addEventListener('touchstart', () => {
  if (!state.touchEnabled) {
    state.touchEnabled = true;
    syncTouchUI();
  }
}, { once: true, passive: true });

// Virtual Thumbstick (Left)
const JOY_MAX = 44;
joyZone.addEventListener('touchstart', (e) => {
  e.preventDefault();
  audio.unlock();
  const t = e.changedTouches[0];
  joyInput.active = true;
  joyInput.id = t.identifier;
  updateJoy(t);
}, { passive: false });

joyZone.addEventListener('touchmove', (e) => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.identifier === joyInput.id) updateJoy(t);
  }
}, { passive: false });

const endJoy = (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === joyInput.id) {
      joyInput.active = false;
      joyInput.id = null;
      joyInput.x = 0;
      joyInput.y = 0;
      joyKnob.style.transform = 'translate(0px, 0px)';
    }
  }
};
joyZone.addEventListener('touchend', endJoy);
joyZone.addEventListener('touchcancel', endJoy);

function updateJoy(touch) {
  const rect = joyZone.getBoundingClientRect();
  const cx = rect.left + rect.width * 0.5;
  const cy = rect.top + rect.height * 0.5;
  let dx = touch.clientX - cx;
  let dy = touch.clientY - cy;
  const dist = Math.hypot(dx, dy);
  if (dist > JOY_MAX) {
    dx = (dx / dist) * JOY_MAX;
    dy = (dy / dist) * JOY_MAX;
  }
  joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  joyInput.x = dx / JOY_MAX;
  joyInput.y = -dy / JOY_MAX; // up = +1 forward
}

// Right-side Touch Camera Orbit & 2-Finger Pinch Zoom
touchLookZone.addEventListener('touchstart', (e) => {
  e.preventDefault();
  audio.unlock();
  if (e.touches.length === 2) {
    touchLook.pinchDist = Math.hypot(
      e.touches[0].clientX - e.touches[1].clientX,
      e.touches[0].clientY - e.touches[1].clientY
    );
  } else if (touchLook.id === null) {
    const t = e.changedTouches[0];
    touchLook.id = t.identifier;
    touchLook.lastX = t.clientX;
    touchLook.lastY = t.clientY;
  }
}, { passive: false });

touchLookZone.addEventListener('touchmove', (e) => {
  e.preventDefault();
  if (e.touches.length === 2 && touchLook.pinchDist > 0) {
    const nd = Math.hypot(
      e.touches[0].clientX - e.touches[1].clientX,
      e.touches[0].clientY - e.touches[1].clientY
    );
    camRig.desiredDist = Math.max(1.4, Math.min(6.2, camRig.desiredDist - (nd - touchLook.pinchDist) * 0.012));
    touchLook.pinchDist = nd;
    return;
  }
  for (const t of e.changedTouches) {
    if (t.identifier === touchLook.id) {
      const dx = t.clientX - touchLook.lastX;
      const dy = t.clientY - touchLook.lastY;
      touchLook.lastX = t.clientX;
      touchLook.lastY = t.clientY;
      camRig.yaw -= dx * 0.0085;
      camRig.pitch = Math.max(-0.22, Math.min(1.05, camRig.pitch + dy * 0.0065));
    }
  }
}, { passive: false });

const endLook = (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === touchLook.id) touchLook.id = null;
  }
  if (e.touches.length < 2) touchLook.pinchDist = 0;
};
touchLookZone.addEventListener('touchend', endLook);
touchLookZone.addEventListener('touchcancel', endLook);

// UI Button Bindings
btnPlay.addEventListener('click', () => { audio.unlock(); setMode('playing'); });
btnTime.addEventListener('click', () => { audio.unlock(); applyTimeOfDay(state.timeIdx + 1); });
btnPlaces.addEventListener('click', () => placesDrawer.classList.toggle('hidden'));
btnPlacesClose.addEventListener('click', () => placesDrawer.classList.add('hidden'));
btnShades.addEventListener('click', () => { if (sunglassesNode) sunglassesNode.visible = !sunglassesNode.visible; });
btnTouchToggle.addEventListener('click', () => { state.touchEnabled = !state.touchEnabled; syncTouchUI(); });
btnPause.addEventListener('click', () => setMode('paused'));
btnResume.addEventListener('click', () => setMode('playing'));
btnRestart.addEventListener('click', restartGame);
btnWonRestart.addEventListener('click', restartGame);
btnContinue.addEventListener('click', () => { state.freeRoamAfterWin = true; setMode('playing'); });
btnDoorPrompt.addEventListener('click', () => { if (state.nearDoor) toggleDoor(state.nearDoor); });
tbtnDoor.addEventListener('click', () => { audio.unlock(); if (state.nearDoor) toggleDoor(state.nearDoor); });
tbtnJump.addEventListener('click', () => { audio.unlock(); player.jumpQueued = true; });
tbtnRun.addEventListener('click', () => {
  state.touchRunToggle = !state.touchRunToggle;
  tbtnRun.classList.toggle('active', state.touchRunToggle);
});
sliderSfx.addEventListener('input', (e) => audio.setSfxVolume(parseFloat(e.target.value)));

document.querySelectorAll('.place-btn').forEach((b) => {
  b.addEventListener('click', () => {
    audio.unlock();
    teleportTo(b.dataset.place);
  });
});

// ============================================================================
// MAIN LOOP
// ============================================================================
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  const now = clock.elapsedTime;

  // Animate swinging doors smoothly
  for (const d of doors) {
    d.node.rotation.y += (d.targetY - d.node.rotation.y) * Math.min(1, dt * 7.5);
  }

  // Animate discovery beacons
  for (const b of beaconMeshes) {
    if (!b.visible) continue;
    b.position.y = b.userData.baseY + Math.sin(now * 2.4) * 0.14;
    b.rotation.y += dt * 1.4;
  }

  // Toast fadeout
  if (state.toastTimer > 0) {
    state.toastTimer -= dt;
    if (state.toastTimer <= 0) toastBanner.classList.add('hidden');
  }

  if (state.mode === 'title') {
    if (playerMixer) playerMixer.update(dt);
    // Gentle unobstructed cinematic sway down sunlit Carrer de Sant Francesc onto #19
    const swayYaw = -1.08 + Math.sin(now * 0.28) * 0.18;
    const tx = player.pos.x + 0.0;
    const ty = player.pos.y + 1.55;
    const tz = player.pos.z - 0.55;
    const rad = 3.25;
    camera.position.set(
      tx + Math.sin(swayYaw) * rad,
      ty + 0.55,
      tz + Math.cos(swayYaw) * rad
    );
    camera.lookAt(0.0, 2.0, -0.15);
    renderer.render(scene, camera);
    return;
  }

  if (state.mode === 'playing') {
    state.elapsed += dt;
    const activeColliders = getActiveColliders();

    // Gather move input (Keyboard + Virtual Joystick)
    let inX = 0;
    let inY = 0;
    if (keys['KeyW'] || keys['ArrowUp']) inY += 1;
    if (keys['KeyS'] || keys['ArrowDown']) inY -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) inX += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) inX -= 1;

    if (joyInput.active) {
      inX += joyInput.x;
      inY += joyInput.y;
    }

    const mag = Math.hypot(inX, inY);
    const joyOuterSprint = joyInput.active && mag > 0.86;
    const sprinting = !!(keys['ShiftLeft'] || keys['ShiftRight'] || state.touchRunToggle || joyOuterSprint);

    if (mag > 0.08) {
      const nx = inX / Math.max(1, mag);
      const ny = inY / Math.max(1, mag);

      // Camera-relative horizontal basis
      const fwdX = -Math.sin(camRig.yaw);
      const fwdZ = -Math.cos(camRig.yaw);
      const rightX = Math.cos(camRig.yaw);
      const rightZ = -Math.sin(camRig.yaw);

      const moveX = fwdX * ny + rightX * nx;
      const moveZ = fwdZ * ny + rightZ * nx;
      const moveMag = Math.min(1, Math.hypot(moveX, moveZ));

      const spd = (sprinting ? 4.8 : 2.45) * moveMag;
      const nextXZ = resolveHorizontalMove(player.pos, moveX * spd * dt, moveZ * spd * dt, activeColliders);
      player.pos.x = nextXZ.x;
      player.pos.z = nextXZ.z;

      // Turn character smoothly toward movement direction
      const targetYaw = Math.atan2(moveX, moveZ);
      let diff = targetYaw - player.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.yaw += diff * Math.min(1, dt * 11);

      player.speedNorm += ((sprinting ? 1.0 : 0.5) - player.speedNorm) * Math.min(1, dt * 10);
      switchAnim(sprinting ? 'run' : 'walk');

      // Footsteps
      if (player.grounded) {
        player.stepTimer += dt;
        const interval = sprinting ? 0.33 : 0.48;
        if (player.stepTimer >= interval) {
          player.stepTimer = 0;
          audio.playFootstep(sprinting);
        }
      }
    } else {
      player.speedNorm += (0 - player.speedNorm) * Math.min(1, dt * 10);
      switchAnim('idle');
      player.stepTimer = 0.25;
    }

    // Jump & Gravity & Exact Floor/Catalan-Stair Grounding
    if (player.jumpQueued && player.grounded) {
      player.velY = 6.2;
      player.grounded = false;
    }
    player.jumpQueued = false;

    player.velY -= 18.5 * dt;
    player.pos.y += player.velY * dt;

    const groundY = sampleGroundHeight(player.pos.x, player.pos.y, player.pos.z, activeColliders);
    if (groundY !== null && player.pos.y <= groundY + 0.06 && player.velY <= 0.4) {
      // Smoothly step up Catalan stairs or snap to floor!
      player.pos.y = groundY;
      player.velY = 0;
      player.grounded = true;
    } else if (player.pos.y < -2.0) {
      // Safety net
      player.pos.y = -0.04;
      player.velY = 0;
      player.grounded = true;
    } else {
      player.grounded = false;
    }

    // Apply transform & animation
    playerRoot.position.copy(player.pos);
    playerRoot.rotation.y = player.yaw;
    if (playerMixer) playerMixer.update(dt);

    // Camera follow + indoor clearance
    const p = player.pos;
    const insideHouse = p.x >= -1.6 && p.x <= 1.6 && p.z >= -8.5 && p.z <= 0.2 && p.y < 8.1;
    let targetDist = insideHouse ? Math.min(camRig.desiredDist, 1.85) : camRig.desiredDist;

    const pivot = new THREE.Vector3(p.x, p.y + 1.48, p.z);
    const camDir = new THREE.Vector3(
      Math.sin(camRig.yaw) * Math.cos(camRig.pitch),
      Math.sin(camRig.pitch),
      Math.cos(camRig.yaw) * Math.cos(camRig.pitch)
    ).normalize();

    // Wall avoidance pullback so narrow lanes & house walls never block view
    raycaster.set(pivot, camDir);
    raycaster.near = 0.12;
    raycaster.far = targetDist + 0.2;
    const camHits = raycaster.intersectObjects(activeColliders, false);
    if (camHits.length > 0) {
      targetDist = Math.max(0.85, camHits[0].distance - 0.18);
    }

    camRig.distance += (targetDist - camRig.distance) * Math.min(1, dt * 10);
    const idealCamPos = pivot.clone().addScaledVector(camDir, camRig.distance);
    camRig.smoothPos.lerp(idealCamPos, Math.min(1, dt * 14));
    camRig.smoothLook.lerp(pivot, Math.min(1, dt * 16));
    camera.position.copy(camRig.smoothPos);
    camera.lookAt(camRig.smoothLook);

    // Door proximity prompt
    const nearD = findNearestDoor();
    state.nearDoor = nearD;
    if (nearD) {
      btnDoorPrompt.textContent = `${nearD.isOpen ? '[E] Close' : '[E] Open'} ${nearD.label}`;
      btnDoorPrompt.classList.remove('hidden');
      tbtnDoor.classList.add('near');
    } else {
      btnDoorPrompt.classList.add('hidden');
      tbtnDoor.classList.remove('near');
    }

    // Landmarks discovery check
    for (const lm of LANDMARKS) {
      if (!state.discovered.has(lm.id)) {
        const d = Math.hypot(p.x - lm.pos.x, p.z - lm.pos.z) + Math.abs((p.y + 0.7) - lm.pos.y) * 1.4;
        if (d < 1.85) discoverLandmark(lm);
      }
    }

    updateZoneLabel();
    drawMinimap();
  }

  renderer.render(scene, camera);
}

initWorld();
animate();

import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import {
  buildMaterialLibrary,
  enhanceMeshMaterial,
  TIME_PRESETS,
  applyTimeOfDay,
} from './materials.js';
import {
  JUMP_SPEED,
  TELEPORT_POINTS,
  LANDMARKS,
  getFloorAndZone,
  resolvePlayerMove,
  xWestInt,
  clamp,
} from './physics.js';
import { RadarMinimap } from './minimap.js';

// ============================================================================
// DOM REFS
// ============================================================================
const container   = document.getElementById('game-container');
const splash      = document.getElementById('splash');
const loadStatus  = document.getElementById('load-status');
const playBtn     = document.getElementById('play-btn');
const hud         = document.getElementById('hud');
const zoneEl      = document.getElementById('zone-label');
const clockEl     = document.getElementById('clock-label');
const starsEl     = document.getElementById('stars');
const camBadge    = document.getElementById('cam-badge');
const modeBadges  = document.getElementById('mode-badges');
const promptEl    = document.getElementById('interact-prompt');
const toastEl     = document.getElementById('toast');
const toastTitle  = document.getElementById('toast-title');
const toastSub    = document.getElementById('toast-sub');
const helpPanel   = document.getElementById('help-panel');
const radarCanvas = document.getElementById('radar');
const radar       = new RadarMinimap(radarCanvas);

// ============================================================================
// THREE.JS SETUP
// ============================================================================
const scene = new THREE.Scene();
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.06, 160);

// Lights
const hemi = new THREE.HemisphereLight(0x8ec5ff, 0x8a7459, 0.9);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff1d6, 2.8);
sun.position.set(9, 14, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 45;
const sc = 12;
sun.shadow.camera.left = -sc;
sun.shadow.camera.right = sc;
sun.shadow.camera.top = sc + 4;
sun.shadow.camera.bottom = -sc + 4;
sun.shadow.bias = -0.0005;
scene.add(sun);

const interiorCoords = [
  [0.0, 2.2, -1.8],
  [0.0, 2.2, -6.4],
  [0.0, 5.0, -1.8],
  [0.0, 5.0, -6.4],
  [0.0, 7.8, -1.8],
  [-0.4, 10.1, -2.2],
];
const interiors = interiorCoords.map(([x, y, z]) => {
  const pt = new THREE.PointLight(0xffdfb0, 1.6, 8.5, 1.6);
  pt.position.set(x, y, z);
  scene.add(pt);
  return pt;
});

const lanternLight = new THREE.PointLight(0xffcf78, 0.0, 12.0, 1.5);
lanternLight.position.set(1.68, 4.45, 0.52);
scene.add(lanternLight);

const lights = { sun, hemi, interiors, lantern: lanternLight };
let timeIdx = 0;
applyTimeOfDay(TIME_PRESETS[timeIdx], scene, renderer, lights);

// ============================================================================
// ARTICULATED GTA CHARACTER
// ============================================================================
function createPlayerMesh() {
  const g = new THREE.Group();
  const matSkin   = new THREE.MeshStandardMaterial({ color: 0xe3b18a, roughness: 0.7 });
  const matHair   = new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.85 });
  const matShirt  = new THREE.MeshStandardMaterial({ color: 0xf4f2eb, roughness: 0.75 });
  const matJacket = new THREE.MeshStandardMaterial({ color: 0x2c5c3f, roughness: 0.7 });
  const matPants  = new THREE.MeshStandardMaterial({ color: 0x24344c, roughness: 0.82 });
  const matShoe   = new THREE.MeshStandardMaterial({ color: 0xd9d4c7, roughness: 0.65 });
  const matShade  = new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.2, metalness: 0.6 });

  const box = (w, h, d, m, y) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.y = y;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  // Torso (white tee + open green overshirt sides)
  const torso = box(0.36, 0.52, 0.20, matShirt, 1.06);
  g.add(torso);
  const jL = box(0.11, 0.50, 0.22, matJacket, 1.06);
  jL.position.x = -0.135;
  const jR = box(0.11, 0.50, 0.22, matJacket, 1.06);
  jR.position.x = 0.135;
  const jB = box(0.38, 0.50, 0.08, matJacket, 1.06);
  jB.position.z = 0.075;
  g.add(jL, jR, jB);

  // Head + hair + sunglasses
  const head = box(0.24, 0.26, 0.24, matSkin, 1.48);
  const hair = box(0.26, 0.09, 0.26, matHair, 1.60);
  const shades = box(0.22, 0.055, 0.04, matShade, 1.50);
  shades.position.z = -0.12;
  g.add(head, hair, shades);

  // Pivoted arms
  const makeLimb = (x, yPivot, w, h, d, mat, endMat) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, yPivot, 0);
    const seg = box(w, h, d, mat, -h * 0.5);
    pivot.add(seg);
    if (endMat) {
      const end = box(w * 1.05, 0.09, d * 1.35, endMat, -h + 0.045);
      end.position.z = -0.02;
      pivot.add(end);
    }
    g.add(pivot);
    return pivot;
  };

  const armL = makeLimb(-0.24, 1.28, 0.11, 0.50, 0.11, matJacket, matSkin);
  const armR = makeLimb( 0.24, 1.28, 0.11, 0.50, 0.11, matJacket, matSkin);
  const legL = makeLimb(-0.10, 0.80, 0.14, 0.80, 0.15, matPants, matShoe);
  const legR = makeLimb( 0.10, 0.80, 0.14, 0.80, 0.15, matPants, matShoe);

  g.userData = { armL, armR, legL, legR };
  return g;
}

const playerMesh = createPlayerMesh();
scene.add(playerMesh);

// ============================================================================
// GAME STATE
// ============================================================================
const state = {
  started: false,
  pos: new THREE.Vector3(0.0, -0.02, 3.10),
  vel: new THREE.Vector3(),
  yaw: 0.0,          // 0 = facing -Z (toward green front door from street)
  pitch: 0.12,       // slight downward look
  camMode: 0,        // 0=3rd Close, 1=3rd Wide, 2=1st Person
  grounded: true,
  preDemoVisible: false,
  cutaway: false,
  doorState: { frontOpen: false, frontAngle: 0, manualFront: false, bed2Open: true },
  discovered: new Set(),
  walkPhase: 0,
  toastTimer: 0,
};

const camModeNames = ['3RD CLOSE', '3RD WIDE', '1ST PERSON'];

// References populated after GLB loads
const preDemoMeshes = [];
const cutawayMeshes = [];
let hingeL = null;
let hingeR = null;
let hinge2F = null;

// ============================================================================
// LOAD BLENDER GLB MODEL
// ============================================================================
const matLib = buildMaterialLibrary();
const loader = new GLTFLoader();

loader.load(
  './assets/19_carrer_st_francesc.glb',
  (gltf) => {
    const root = gltf.scene;
    scene.add(root);
    root.updateMatrixWorld(true);

    const doorLParts = [];
    const doorRParts = [];
    let door2FMesh = null;

    root.traverse((obj) => {
      if (!obj.isMesh) return;
      const n = obj.name || '';
      obj.castShadow = !n.includes('Floor') && !n.includes('Street') && !n.includes('Slab') && !n.includes('Screed');
      obj.receiveShadow = true;
      enhanceMeshMaterial(obj, matLib);

      if (n.startsWith('PreDemo_')) {
        obj.visible = false;
        preDemoMeshes.push(obj);
      }

      if (
        n.startsWith('Neighbor_') ||
        n.startsWith('Opposite_') ||
        n.startsWith('Front_') ||
        n.startsWith('Ashlar_') ||
        n.startsWith('Plaque_') ||
        n.startsWith('Balc_') ||
        n.startsWith('Balcony_') ||
        n.startsWith('Awning_') ||
        n.startsWith('Win_2F_') ||
        n.startsWith('Downspout_') ||
        n.startsWith('Facade_') ||
        n.startsWith('East_Wall_') ||
        n.startsWith('West_Wall_')
      ) {
        cutawayMeshes.push(obj);
      }

      if (n.startsWith('Door_L_') || n.startsWith('Grille_L_') || n.startsWith('Door_Handle_')) {
        doorLParts.push(obj);
      } else if (n.startsWith('Door_R_') || n.startsWith('Grille_R_')) {
        doorRParts.push(obj);
      } else if (n === '2F_Bedroom_Door') {
        door2FMesh = obj;
      }
    });

    // Reparent front double doors onto hinge pivots for smooth GTA swing
    scene.updateMatrixWorld(true);
    if (doorLParts.length > 0) {
      hingeL = new THREE.Group();
      hingeL.position.set(-0.86, 0.0, -0.15);
      scene.add(hingeL);
      doorLParts.forEach((m) => hingeL.attach(m));
    }
    if (doorRParts.length > 0) {
      hingeR = new THREE.Group();
      hingeR.position.set(0.86, 0.0, -0.15);
      scene.add(hingeR);
      doorRParts.forEach((m) => hingeR.attach(m));
    }
    if (door2FMesh) {
      hinge2F = new THREE.Group();
      hinge2F.position.set(0.275, 5.65, -3.45);
      scene.add(hinge2F);
      hinge2F.attach(door2FMesh);
    }

    // Also include front door hinges in cutaway toggle
    if (hingeL) cutawayMeshes.push(hingeL);
    if (hingeR) cutawayMeshes.push(hingeR);

    loadStatus.textContent = '19 Carrer St Francesc loaded — ready to explore!';
    playBtn.disabled = false;
    playBtn.classList.add('ready');
  },
  (xhr) => {
    if (xhr.total > 0) {
      const pct = Math.round((xhr.loaded / xhr.total) * 100);
      loadStatus.textContent = `Loading San Mateu model… ${pct}%`;
    }
  },
  (err) => {
    console.error('GLB load failed:', err);
    loadStatus.textContent = 'Failed to load 3D model. Serve over HTTP (not file://).';
  }
);

// ============================================================================
// UI HELPERS
// ============================================================================
function showToast(title, sub) {
  toastTitle.textContent = title;
  toastSub.textContent = sub;
  toastEl.classList.add('show');
  state.toastTimer = 3.2;
}

function updateStarsUI() {
  const n = state.discovered.size;
  let html = '';
  for (let i = 0; i < 5; i++) {
    html += `<span class="${i < n ? 'star on' : 'star'}">★</span>`;
  }
  starsEl.innerHTML = html;
}

function updateBadgesUI() {
  camBadge.textContent = camModeNames[state.camMode];
  clockEl.textContent = TIME_PRESETS[timeIdx].label;
  const parts = [];
  if (state.preDemoVisible) parts.push('PRE-DEMO');
  if (state.cutaway) parts.push('CUTAWAY');
  modeBadges.textContent = parts.join(' • ');
}

function teleport(key) {
  const tp = TELEPORT_POINTS[key];
  if (!tp) return;
  state.pos.set(tp.x, tp.y, tp.z);
  state.vel.set(0, 0, 0);
  state.yaw = tp.yaw;
  state.pitch = 0.08;
  showToast('TELEPORT', tp.label);
}

// ============================================================================
// INPUT (Keyboard, Pointer Lock + Drag Orbit, Mobile Touch)
// ============================================================================
const keys = new Set();
const touchMove = { x: 0, y: 0 };

window.addEventListener('keydown', (e) => {
  const k = e.code;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
  keys.add(k);

  if (!state.started) return;

  if (k === 'Space' && state.grounded) {
    state.vel.y = JUMP_SPEED;
    state.grounded = false;
  } else if (k === 'KeyE') {
    if (Math.abs(state.pos.x) < 1.2 && state.pos.z > -1.8 && state.pos.z < 1.8 && state.pos.y < 1.5) {
      state.doorState.manualFront = true;
      state.doorState.frontOpen = !state.doorState.frontOpen;
    }
  } else if (k === 'KeyV') {
    state.camMode = (state.camMode + 1) % 3;
    updateBadgesUI();
  } else if (k === 'KeyT') {
    timeIdx = (timeIdx + 1) % TIME_PRESETS.length;
    applyTimeOfDay(TIME_PRESETS[timeIdx], scene, renderer, lights);
    updateBadgesUI();
    showToast('TIME OF DAY', TIME_PRESETS[timeIdx].label);
  } else if (k === 'KeyR') {
    state.preDemoVisible = !state.preDemoVisible;
    preDemoMeshes.forEach((m) => { m.visible = state.preDemoVisible; });
    updateBadgesUI();
    showToast('HOUSE STATE', state.preDemoVisible ? 'Pre-Demo Original Overlay ON' : 'July 2026 Current Shell');
  } else if (k === 'KeyC') {
    state.cutaway = !state.cutaway;
    cutawayMeshes.forEach((m) => { m.visible = !state.cutaway; });
    updateBadgesUI();
    showToast('VIEW MODE', state.cutaway ? 'Cutaway Dollhouse ON' : 'Full Exterior Shell');
  } else if (k === 'Digit1') {
    teleport('street');
  } else if (k === 'Digit2') {
    teleport('f1');
  } else if (k === 'Digit3') {
    teleport('f2');
  } else if (k === 'Digit4') {
    teleport('rooftop');
  } else if (k === 'KeyH') {
    helpPanel.classList.toggle('collapsed');
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

// Mouse look (Pointer Lock + fallback drag)
let isDragging = false;
let lastMX = 0;
let lastMY = 0;

renderer.domElement.addEventListener('mousedown', (e) => {
  if (!state.started) return;
  isDragging = true;
  lastMX = e.clientX;
  lastMY = e.clientY;
  if (document.pointerLockElement !== renderer.domElement && renderer.domElement.requestPointerLock) {
    try { renderer.domElement.requestPointerLock(); } catch (_) {}
  }
});

window.addEventListener('mouseup', () => { isDragging = false; });

window.addEventListener('mousemove', (e) => {
  if (!state.started) return;
  if (document.pointerLockElement === renderer.domElement) {
    state.yaw -= e.movementX * 0.0026;
    state.pitch = clamp(state.pitch + e.movementY * 0.0022, -0.65, 1.05);
  } else if (isDragging) {
    const dx = e.clientX - lastMX;
    const dy = e.clientY - lastMY;
    lastMX = e.clientX;
    lastMY = e.clientY;
    state.yaw -= dx * 0.0045;
    state.pitch = clamp(state.pitch + dy * 0.0038, -0.65, 1.05);
  }
});

// Play button
playBtn.addEventListener('click', () => {
  if (playBtn.disabled) return;
  state.started = true;
  splash.classList.add('hidden');
  hud.classList.remove('hidden');
  updateStarsUI();
  updateBadgesUI();
  showToast('SAN MATEU, SPAIN', '19 Carrer St Francesc');
});

// Touch controls
const joyBase = document.getElementById('joy-base');
const joyKnob = document.getElementById('joy-knob');
if (joyBase) {
  let joyActive = false;
  const updateJoy = (cx, cy) => {
    const r = joyBase.getBoundingClientRect();
    const ox = cx - (r.left + r.width / 2);
    const oy = cy - (r.top + r.height / 2);
    const maxR = r.width * 0.42;
    const dist = Math.min(maxR, Math.hypot(ox, oy));
    const ang = Math.atan2(oy, ox);
    const nx = Math.cos(ang) * dist;
    const ny = Math.sin(ang) * dist;
    joyKnob.style.transform = `translate(${nx}px, ${ny}px)`;
    touchMove.x = nx / maxR;
    touchMove.y = ny / maxR;
  };
  joyBase.addEventListener('touchstart', (e) => { joyActive = true; updateJoy(e.touches[0].clientX, e.touches[0].clientY); e.preventDefault(); });
  joyBase.addEventListener('touchmove', (e) => { if (joyActive) updateJoy(e.touches[0].clientX, e.touches[0].clientY); e.preventDefault(); });
  joyBase.addEventListener('touchend', () => {
    joyActive = false;
    touchMove.x = 0; touchMove.y = 0;
    joyKnob.style.transform = 'translate(0px, 0px)';
  });
}
document.getElementById('btn-jump')?.addEventListener('touchstart', (e) => {
  e.preventDefault();
  if (state.grounded) { state.vel.y = JUMP_SPEED; state.grounded = false; }
});
document.getElementById('btn-door')?.addEventListener('touchstart', (e) => {
  e.preventDefault();
  state.doorState.manualFront = true;
  state.doorState.frontOpen = !state.doorState.frontOpen;
});
document.getElementById('btn-cam')?.addEventListener('touchstart', (e) => {
  e.preventDefault();
  state.camMode = (state.camMode + 1) % 3;
  updateBadgesUI();
});

// Resize
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ============================================================================
// MAIN LOOP
// ============================================================================
const clock = new THREE.Clock();

function updateCamera() {
  const fwdX = -Math.sin(state.yaw);
  const fwdZ = -Math.cos(state.yaw);

  if (state.camMode === 2) {
    // 1st-Person Walkthrough
    playerMesh.visible = false;
    camera.position.set(state.pos.x, state.pos.y + 1.62, state.pos.z);
    const lookX = camera.position.x + fwdX * Math.cos(state.pitch);
    const lookY = camera.position.y - Math.sin(state.pitch);
    const lookZ = camera.position.z + fwdZ * Math.cos(state.pitch);
    camera.lookAt(lookX, lookY, lookZ);
    return;
  }

  playerMesh.visible = true;
  const distBase = state.camMode === 0 ? 2.55 : 4.2;
  const hBase    = state.camMode === 0 ? 1.75 : 2.35;
  const pivotY   = state.pos.y + 1.38;

  // Compute ideal chase camera behind player
  let camX = state.pos.x - fwdX * distBase * Math.cos(state.pitch * 0.6);
  let camZ = state.pos.z - fwdZ * distBase * Math.cos(state.pitch * 0.6);
  let camY = pivotY + hBase * 0.45 + Math.sin(state.pitch) * distBase * 0.85;

  // Interior-safe & street-safe push-in so camera stays inside walls and never clips into the opposite building!
  const insideHouse = !state.cutaway && state.pos.z < -0.25 && state.pos.y < 8.1;
  if (insideHouse) {
    const xw = xWestInt(clamp(camZ, -8.1, -0.35));
    camX = clamp(camX, -1.08, xw - 0.14);
    camZ = clamp(camZ, -7.95, -0.45);
    camY = clamp(camY, state.pos.y + 0.55, state.pos.y + 2.38);
  } else {
    if (!state.cutaway && state.pos.y < 7.8) {
      camZ = clamp(camZ, 0.25, 5.92);
      camX = clamp(camX, -6.1, 6.1);
    }
    camY = Math.max(0.35, camY);
  }

  camera.position.set(camX, camY, camZ);
  camera.lookAt(state.pos.x, pivotY, state.pos.z);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (state.started) {
    // Movement input
    let inputF = 0;
    let inputR = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) inputF += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) inputF -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) inputR += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) inputR -= 1;
    inputF -= touchMove.y;
    inputR += touchMove.x;

    const len = Math.hypot(inputF, inputR);
    if (len > 1) { inputF /= len; inputR /= len; }

    const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const speed = sprinting ? 4.4 : 2.55;

    const fwdX = -Math.sin(state.yaw);
    const fwdZ = -Math.cos(state.yaw);
    const rightX = Math.cos(state.yaw);
    const rightZ = -Math.sin(state.yaw);

    const dx = (fwdX * inputF + rightX * inputR) * speed * dt;
    const dz = (fwdZ * inputF + rightZ * inputR) * speed * dt;

    state.grounded = resolvePlayerMove(state.pos, state.vel, dx, dz, dt, state.doorState);

    // Character orientation & limb animation
    const moveMag = Math.hypot(dx, dz) / Math.max(dt, 1e-4);
    playerMesh.position.copy(state.pos);
    if (moveMag > 0.12 && state.camMode !== 2) {
      const targetYaw = Math.atan2(-dx, -dz);
      let diff = targetYaw - playerMesh.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      playerMesh.rotation.y += diff * Math.min(1, dt * 12);
    } else if (state.camMode === 2) {
      playerMesh.rotation.y = state.yaw;
    }

    const { armL, armR, legL, legR } = playerMesh.userData;
    if (moveMag > 0.15 && state.grounded) {
      state.walkPhase += dt * (sprinting ? 14 : 9);
      const swing = Math.sin(state.walkPhase) * (sprinting ? 0.65 : 0.42);
      armL.rotation.x = swing;
      armR.rotation.x = -swing;
      legL.rotation.x = -swing;
      legR.rotation.x = swing;
    } else {
      armL.rotation.x *= 0.85;
      armR.rotation.x *= 0.85;
      legL.rotation.x *= 0.85;
      legR.rotation.x *= 0.85;
    }

    // Auto-open front double door when approaching closely
    const nearFrontDoor = Math.abs(state.pos.x) < 1.15 && state.pos.z > -1.45 && state.pos.z < 1.45 && state.pos.y < 1.5;
    if (nearFrontDoor && !state.doorState.manualFront) {
      state.doorState.frontOpen = true;
    } else if (!nearFrontDoor) {
      state.doorState.manualFront = false;
    }

    // Prompt near front door
    if (nearFrontDoor) {
      promptEl.textContent = state.doorState.frontOpen ? '[E] Close Front Door' : '[E] Open Green Door #19';
      promptEl.classList.add('show');
    } else {
      promptEl.classList.remove('show');
    }

    // Smooth door swing animation
    const targetAng = state.doorState.frontOpen ? 1.42 : 0.0;
    state.doorState.frontAngle += (targetAng - state.doorState.frontAngle) * Math.min(1, dt * 6);
    if (hingeL) hingeL.rotation.y = -state.doorState.frontAngle;
    if (hingeR) hingeR.rotation.y =  state.doorState.frontAngle;

    // Zone + Radar + Discovery Stars
    const info = getFloorAndZone(state.pos);
    zoneEl.textContent = info.label;
    radar.draw(state.pos, state.yaw, info.floor, state.discovered);

    for (const lm of LANDMARKS) {
      if (!state.discovered.has(lm.id) && lm.check(state.pos)) {
        state.discovered.add(lm.id);
        updateStarsUI();
        showToast(`★ ${lm.title}`, `${lm.subtitle} (${state.discovered.size}/5)`);
      }
    }

    if (state.toastTimer > 0) {
      state.toastTimer -= dt;
      if (state.toastTimer <= 0) toastEl.classList.remove('show');
    }
  } else {
    // Gentle cinematic title orbit looking at facade #19
    const t = performance.now() * 0.00028;
    camera.position.set(Math.sin(t) * 2.2 + 0.4, 3.6 + Math.sin(t * 0.7) * 0.6, 5.4);
    camera.lookAt(0.1, 4.4, 0.0);
    playerMesh.position.set(0.0, -0.02, 2.2);
    playerMesh.rotation.y = 0.0;
  }

  if (state.started) updateCamera();
  renderer.render(scene, camera);
}

animate();

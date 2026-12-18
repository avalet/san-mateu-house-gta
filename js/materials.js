import * as THREE from 'three';

function makeCanvas(w = 256, h = 256) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function seededNoise(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function texFromCanvas(canvas, repeatX = 1, repeatY = 1, isColor = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  if (isColor) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function createNoiseTexture(baseHex, altHex, seed = 1, streaks = false, contrast = 0.25) {
  const [c, ctx] = makeCanvas(256, 256);
  const rand = seededNoise(seed);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  const count = streaks ? 450 : 1200;
  for (let i = 0; i < count; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const w = streaks ? 6 + rand() * 20 : 8 + rand() * 28;
    const h = streaks ? 35 + rand() * 120 : 8 + rand() * 28;
    ctx.globalAlpha = contrast * (0.2 + rand() * 0.8);
    ctx.fillStyle = rand() > 0.35 ? altHex : baseHex;
    ctx.fillRect(x, y, w, h);
  }
  ctx.globalAlpha = 0.08;
  for (let i = 0; i < 3500; i++) {
    ctx.fillStyle = rand() > 0.5 ? '#ffffff' : '#000000';
    ctx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }
  ctx.globalAlpha = 1;
  return c;
}

function createGridTexture(c1, c2, mortar, cols, rows, offsetHalf = false, seed = 7, moss = false) {
  const [c, ctx] = makeCanvas(256, 256);
  const rand = seededNoise(seed);
  ctx.fillStyle = mortar;
  ctx.fillRect(0, 0, 256, 256);
  const bw = 256 / cols;
  const bh = 256 / rows;
  const gap = Math.max(2, Math.round(Math.min(bw, bh) * 0.06));
  for (let r = 0; r < rows; r++) {
    const off = offsetHalf && (r % 2 === 1) ? bw * 0.5 : 0;
    for (let col = -1; col <= cols; col++) {
      const x = col * bw + off + gap * 0.5;
      const y = r * bh + gap * 0.5;
      const w = bw - gap;
      const h = bh - gap;
      ctx.fillStyle = rand() > 0.45 ? c1 : c2;
      ctx.fillRect(x, y, w, h);
      if (moss && rand() > 0.62) {
        ctx.globalAlpha = 0.35 + rand() * 0.35;
        ctx.fillStyle = rand() > 0.5 ? '#3d4a29' : '#2e3522';
        ctx.fillRect(x + rand() * w * 0.3, y + rand() * h * 0.3, w * (0.35 + rand() * 0.45), h * (0.35 + rand() * 0.45));
        ctx.globalAlpha = 1;
      } else {
        ctx.globalAlpha = 0.07;
        ctx.fillStyle = rand() > 0.5 ? '#ffffff' : '#000000';
        ctx.fillRect(x, y, w, h);
        ctx.globalAlpha = 1;
      }
    }
  }
  return c;
}

function createRibbedTexture() {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#928c80';
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 8) {
    ctx.fillStyle = '#736e64';
    ctx.fillRect(x, 0, 3, 128);
    ctx.fillStyle = '#a8a296';
    ctx.fillRect(x + 3, 0, 2, 128);
  }
  return c;
}

/**
 * Generates clean world-space box-projected UVs (in meters) for every mesh so
 * procedural tiles, stone courses, bricks, and wood grain align crisply with
 * zero stretching on vertical or tapered walls.
 */
export function applyBoxUVs(mesh, tileMeters = 1.0) {
  const geom = mesh.geometry;
  if (!geom || !geom.attributes.position) return;
  geom.computeVertexNormals();
  const pos = geom.attributes.position;
  const nrm = geom.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);

  mesh.updateWorldMatrix(true, false);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const normalMat = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    n.fromBufferAttribute(nrm, i).applyMatrix3(normalMat).normalize();
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    let uu = 0, vv = 0;
    if (ay >= ax && ay >= az) {
      // Horizontal surface (floors, slabs, terrace)
      uu = v.x / tileMeters;
      vv = v.z / tileMeters;
    } else if (ax >= az) {
      // East/West vertical wall
      uu = v.z / tileMeters;
      vv = v.y / tileMeters;
    } else {
      // North/South vertical wall
      uu = v.x / tileMeters;
      vv = v.y / tileMeters;
    }
    uvs[i * 2] = uu;
    uvs[i * 2 + 1] = vv;
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

export function buildMaterialLibrary() {
  const stuccoC   = createNoiseTexture('#b5a38c', '#7c7161', 11, true, 0.35);
  const stoneC    = createGridTexture('#cbb793', '#ad9974', '#7a6c54', 2, 4, true, 21);
  const plasterC  = createNoiseTexture('#ede9e1', '#d6cfc3', 31, false, 0.16);
  const tileRdcC  = createGridTexture('#8a4221', '#733519', '#52453a', 3, 3, false, 41);
  const tile2fC   = createGridTexture('#92452e', '#7a3723', '#5f5246', 3, 3, false, 51);
  const terraceC  = createGridTexture('#a85134', '#7f4830', '#4f4838', 3, 6, true, 61, true);
  const rubbleC   = createGridTexture('#948a78', '#706658', '#4a4339', 3, 6, true, 71);
  const redBrickC = createGridTexture('#b85234', '#9e4028', '#70685e', 3, 6, true, 81);
  const timberC   = createNoiseTexture('#2b1a0e', '#170d07', 91, true, 0.45);
  const woodDoorC = createNoiseTexture('#864c22', '#643617', 101, true, 0.30);
  const asphaltC  = createNoiseTexture('#595654', '#3f3d3b', 111, false, 0.35);
  const ribbedC   = createRibbedTexture();
  const nbYellowC = createNoiseTexture('#dfb962', '#c8a14c', 121, true, 0.22);
  const nbGreyC   = createNoiseTexture('#8e8d8a', '#706e6b', 131, true, 0.28);
  const parapetC  = createNoiseTexture('#a4462c', '#82331f', 141, false, 0.24);
  const screedC   = createNoiseTexture('#9c978d', '#817c73', 151, false, 0.24);
  const sootC     = createNoiseTexture('#232220', '#0f0e0d', 161, true, 0.55);

  return {
    Stucco_Beige_Weathered: { map: texFromCanvas(stuccoC, 1, 1), roughness: 0.9, bumpScale: 0.03, tile: 3.0 },
    Limestone_Ashlar:       { map: texFromCanvas(stoneC, 1, 1), roughness: 0.88, bumpScale: 0.05, tile: 1.6 },
    Lime_Plaster_White:     { map: texFromCanvas(plasterC, 1, 1), roughness: 0.86, bumpScale: 0.015, tile: 2.8 },
    Terracotta_RDC_Tile:    { map: texFromCanvas(tileRdcC, 1, 1), roughness: 0.30, bumpScale: 0.02, tile: 1.0 },
    Clay_Tile_2F:           { map: texFromCanvas(tile2fC, 1, 1), roughness: 0.65, bumpScale: 0.025, tile: 1.0 },
    Terrace_Brick_Mossy:    { map: texFromCanvas(terraceC, 1, 1), roughness: 0.80, bumpScale: 0.04, tile: 1.2 },
    Rubble_Stone_Wall:      { map: texFromCanvas(rubbleC, 1, 1), roughness: 0.92, bumpScale: 0.06, tile: 1.5 },
    Hollow_Red_Brick:       { map: texFromCanvas(redBrickC, 1, 1), roughness: 0.84, bumpScale: 0.04, tile: 1.2 },
    Dark_Timber_Log:        { map: texFromCanvas(timberC, 1, 1), roughness: 0.78, bumpScale: 0.04, tile: 1.4 },
    Wood_French_Door:       { map: texFromCanvas(woodDoorC, 1, 1), roughness: 0.45, bumpScale: 0.015, tile: 1.2 },
    Street_Asphalt:         { map: texFromCanvas(asphaltC, 1, 1), roughness: 0.92, bumpScale: 0.025, tile: 3.0 },
    Sidewalk_Ribbed:        { map: texFromCanvas(ribbedC, 1, 1), roughness: 0.88, bumpScale: 0.03, tile: 0.8 },
    Neighbor_Yellow:        { map: texFromCanvas(nbYellowC, 1, 1), roughness: 0.85, bumpScale: 0.02, tile: 3.2 },
    Neighbor_Grey:          { map: texFromCanvas(nbGreyC, 1, 1), roughness: 0.88, bumpScale: 0.025, tile: 3.5 },
    Parapet_BrickRed:       { map: texFromCanvas(parapetC, 1, 1), roughness: 0.68, bumpScale: 0.025, tile: 2.0 },
    Concrete_Screed:        { map: texFromCanvas(screedC, 1, 1), roughness: 0.92, bumpScale: 0.03, tile: 2.0 },
    Soot_Flue:              { map: texFromCanvas(sootC, 1, 1), roughness: 0.95, bumpScale: 0.03, tile: 1.5 },
  };
}

export function enhanceMeshMaterial(mesh, lib) {
  const mat = mesh.material;
  if (!mat) return;
  const name = mat.name || '';

  if (lib[name]) {
    const spec = lib[name];
    applyBoxUVs(mesh, spec.tile);
    const cloned = mat.clone();
    cloned.map = spec.map;
    cloned.bumpMap = spec.map;
    cloned.bumpScale = spec.bumpScale;
    cloned.color = new THREE.Color(0xffffff);
    cloned.roughness = spec.roughness;
    cloned.metalness = 0.02;
    mesh.material = cloned;
  } else if (name === 'Amber_Frosted_Glass') {
    mesh.material = new THREE.MeshPhysicalMaterial({
      color: 0xdcc07a,
      roughness: 0.38,
      metalness: 0.0,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
    });
  } else if (name === 'Window_Clear_Glass') {
    mesh.material = new THREE.MeshPhysicalMaterial({
      color: 0xbfd9e8,
      roughness: 0.10,
      metalness: 0.1,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
    });
  } else if (name === 'Fiberglass_Skylight') {
    mesh.material = new THREE.MeshStandardMaterial({
      color: 0xf4ecd0,
      emissive: 0xfff5d4,
      emissiveIntensity: 0.35,
      roughness: 0.35,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    });
  } else if (name === 'Door_Kelly_Green') {
    mesh.material = new THREE.MeshStandardMaterial({
      color: 0x0e6e1d,
      roughness: 0.38,
      metalness: 0.18,
    });
  } else if (name === 'Balcony_Green') {
    mesh.material = new THREE.MeshStandardMaterial({ color: 0x107a28, roughness: 0.42, metalness: 0.25 });
  } else if (name === 'Balcony_Blue') {
    mesh.material = new THREE.MeshStandardMaterial({ color: 0x2674c4, roughness: 0.38, metalness: 0.65 });
  } else if (name === 'Balcony_Red') {
    mesh.material = new THREE.MeshStandardMaterial({ color: 0xc23f44, roughness: 0.38, metalness: 0.65 });
  } else if (name === 'Lamp_WarmGlow') {
    mesh.material = new THREE.MeshStandardMaterial({
      color: 0xffe49c,
      emissive: 0xffcf6a,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
  } else if (name === 'Garage_Red') {
    const [c, ctx] = makeCanvas(128, 128);
    ctx.fillStyle = '#8b2621';
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 8) {
      ctx.fillStyle = '#671a16';
      ctx.fillRect(0, y, 128, 2);
      ctx.fillStyle = '#a5352e';
      ctx.fillRect(0, y + 2, 128, 2);
    }
    applyBoxUVs(mesh, 1.0);
    const t = texFromCanvas(c, 1, 1);
    mesh.material = new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 0.02, roughness: 0.5, metalness: 0.35 });
  }
}

export const TIME_PRESETS = [
  {
    id: 'afternoon',
    label: '16:30',
    sky: 0x7cb3e8,
    fog: 0x9ac3e8,
    fogNear: 26,
    fogFar: 90,
    sunColor: 0xfff1d6,
    sunIntensity: 2.8,
    sunPos: [9, 14, 10],
    hemiSky: 0x8ec5ff,
    hemiGround: 0x8a7459,
    hemiIntensity: 0.9,
    interiorIntensity: 1.6,
    lanternIntensity: 0.0,
    exposure: 1.05,
  },
  {
    id: 'sunset',
    label: '20:15',
    sky: 0xe68a5c,
    fog: 0xc97b5f,
    fogNear: 20,
    fogFar: 75,
    sunColor: 0xffa459,
    sunIntensity: 2.1,
    sunPos: [14, 5.5, 9],
    hemiSky: 0xff9f68,
    hemiGround: 0x4d3a36,
    hemiIntensity: 0.65,
    interiorIntensity: 3.4,
    lanternIntensity: 1.8,
    exposure: 1.02,
  },
  {
    id: 'night',
    label: '23:30',
    sky: 0x10182b,
    fog: 0x131d33,
    fogNear: 12,
    fogFar: 55,
    sunColor: 0x7a9cd6,
    sunIntensity: 0.45,
    sunPos: [-8, 13, 8],
    hemiSky: 0x263b66,
    hemiGround: 0x1c1816,
    hemiIntensity: 0.45,
    interiorIntensity: 5.5,
    lanternIntensity: 6.5,
    exposure: 1.15,
  },
];

export function applyTimeOfDay(preset, scene, renderer, lights) {
  scene.background = new THREE.Color(preset.sky);
  scene.fog = new THREE.Fog(preset.fog, preset.fogNear, preset.fogFar);
  renderer.toneMappingExposure = preset.exposure;
  lights.sun.color.setHex(preset.sunColor);
  lights.sun.intensity = preset.sunIntensity;
  lights.sun.position.set(...preset.sunPos);
  lights.hemi.color.setHex(preset.hemiSky);
  lights.hemi.groundColor.setHex(preset.hemiGround);
  lights.hemi.intensity = preset.hemiIntensity;
  lights.interiors.forEach((pt) => { pt.intensity = preset.interiorIntensity; });
  if (lights.lantern) lights.lantern.intensity = preset.lanternIntensity;
}

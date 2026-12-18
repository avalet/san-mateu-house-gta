/**
 * Analytic walkable-surface, stair-ramp, and wall-sliding physics for
 * 19 Carrer St Francesc in Three.js coordinates:
 *   x = Blender X (-1.22 East .. +1.22/+1.00 West)
 *   y = Blender Z (0.0 RDC, 2.85 1F, 5.65 2F, 8.45 Rooftop)
 *   z = -Blender Y (Street z > 0, Facade z = 0, Interior z in [-8.12, -0.35])
 */

export const PLAYER_RADIUS = 0.24;
export const GRAVITY = 19.6;
export const JUMP_SPEED = 5.4;

export const FLOOR_LEVELS = [0.0, 2.85, 5.65, 8.45];

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function xWestInt(z) {
  const by = -z;
  const t = clamp((by - 0.35) / (8.12 - 0.35), 0, 1);
  return 1.22 - 0.22 * t;
}

export const TELEPORT_POINTS = {
  street:  { x: 0.0,  y: -0.02, z: 3.10, yaw: 0.0,   label: 'Carrer St Francesc' },
  f1:      { x: 0.15, y: 2.85,  z: -1.65, yaw: 0.0,  label: '1er Étage' },
  f2:      { x: 0.10, y: 5.65,  z: -1.85, yaw: 0.0,  label: '2ème Étage' },
  rooftop: { x: 2.35, y: 8.46,  z: -2.05, yaw: 1.57, label: 'Azotea Terrace' },
};

export const LANDMARKS = [
  {
    id: 'front_door',
    title: 'GREEN DOOR #19',
    subtitle: 'Carrer St Francesc Entrance',
    check: (p) => Math.abs(p.x) < 0.9 && p.z > -1.3 && p.z < 0.15 && p.y < 1.2,
  },
  {
    id: 'balcony_1f',
    title: 'JULIETTE BALCONY',
    subtitle: '1er Étage Street View',
    check: (p) => p.x > -0.1 && p.x < 1.15 && p.z > -1.1 && p.z < 0.35 && p.y > 2.4 && p.y < 4.2,
  },
  {
    id: 'attic_2f',
    title: 'SKYLIGHT ATTIC',
    subtitle: '2ème Étage Rear Loft',
    check: (p) => p.z < -5.3 && p.y > 5.2 && p.y < 7.2,
  },
  {
    id: 'bulkhead_3f',
    title: 'WATER TANK ROOM',
    subtitle: 'Azotea Utility Bulkhead',
    check: (p) => p.x < 0.48 && p.z > -4.2 && p.z < -0.6 && p.y > 8.0,
  },
  {
    id: 'terrace_3f',
    title: 'SAN MATEU AZOTEA',
    subtitle: 'L-Shaped Rooftop Terrace',
    check: (p) => p.x > 1.0 && p.z > -4.0 && p.z < -0.2 && p.y > 8.0,
  },
];

function stairHeightAt(x, z, yBase, yTop) {
  const dz = yTop - yBase;
  const lowH = dz * 0.30;
  const zLand = yBase + lowH;
  const xw = xWestInt(z);

  // Lower flight along West wall: z from -3.35 (bottom) -> -4.25 (landing)
  if (x >= 0.25 && x <= xw + 0.08 && z <= -3.28 && z >= -4.25) {
    const t = clamp((-z - 3.35) / (4.25 - 3.35), 0, 1);
    return yBase + t * lowH;
  }
  // Corner L-landing: z in [-4.95, -4.25], x in [0.25, xw]
  if (x >= 0.25 && x <= xw + 0.08 && z < -4.25 && z >= -4.98) {
    return zLand;
  }
  // Upper flight climbing East (-X): x from +0.32 -> -0.68, z in [-4.98, -4.22]
  if (x < 0.32 && x >= -0.78 && z <= -4.20 && z >= -5.00) {
    const t = clamp((0.32 - x) / (0.32 - (-0.68)), 0, 1);
    return zLand + t * (yTop - zLand);
  }
  return null;
}

/**
 * Returns the highest valid walkable surface Y beneath a player at (x, y, z).
 */
export function getSupportY(x, currentY, z) {
  const candidates = [];
  const stepReach = 0.65; // max step-up tolerance for smooth ramp transitions

  // Street & ribbed sidewalk curb (z >= -0.05)
  if (z >= -0.05 && z <= 6.2 && x >= -6.4 && x <= 6.4) {
    candidates.push(z <= 0.65 ? -0.02 : -0.08);
  }

  // Front doorway threshold (connects sidewalk to RDC)
  if (Math.abs(x) <= 0.88 && z >= -0.55 && z <= 0.25) {
    candidates.push(0.0);
  }

  // 1F Juliette balcony step-out
  if (x >= -0.02 && x <= 1.08 && z >= -0.45 && z <= 0.26) {
    candidates.push(2.90);
  }

  const inHouseXZ = z <= -0.25 && z >= -8.12 && x >= -1.25 && x <= xWestInt(z) + 0.08;
  const inStairHole = (fIdx) => {
    if (fIdx === 1 || fIdx === 2) {
      return x >= -0.55 && x <= 1.12 && z <= -3.55 && z >= -4.95;
    }
    if (fIdx === 3) {
      return x >= -0.55 && x <= 0.45 && z <= -3.55 && z >= -4.30;
    }
    return false;
  };

  // Floor slabs
  if (inHouseXZ) {
    candidates.push(0.0); // RDC always solid
    if (!inStairHole(1)) candidates.push(2.85);
    if (!inStairHole(2)) candidates.push(5.65);
    if (z >= -4.35 && !inStairHole(3)) candidates.push(8.45);
  }

  // L-shaped open rooftop terrace (extends West over neighbor)
  if (x >= 0.40 && x <= 4.02 && z >= -3.96 && z <= -0.20) {
    candidates.push(8.456);
  }

  // All 3 stacked L-shaped Catalan-vault staircases
  const stairs = [
    [0.0, 2.85],
    [2.85, 5.65],
    [5.65, 8.45],
  ];
  for (const [yb, yt] of stairs) {
    const sy = stairHeightAt(x, z, yb, yt);
    if (sy !== null) candidates.push(sy);
  }

  // Choose the highest surface not significantly above current foot level
  let best = -0.08;
  let found = false;
  for (const h of candidates) {
    if (h <= currentY + stepReach) {
      if (!found || h > best) {
        best = h;
        found = true;
      }
    }
  }
  return found ? best : -0.08;
}

export function getFloorAndZone(pos) {
  if (pos.z > 0.05 && pos.y < 1.5) {
    return { floor: 0, label: 'Carrer St Francesc' };
  }
  if (pos.y < 2.0) {
    return {
      floor: 0,
      label: pos.z < -4.9 ? 'RDC — Rear Kitchen Zone' : 'RDC — Entry Hall',
    };
  }
  if (pos.y < 4.9) {
    if (pos.z > -0.1) return { floor: 1, label: '1er Étage — Juliette Balcony' };
    return {
      floor: 1,
      label: pos.z < -4.9 ? '1er Étage — Rear Beamed Room' : '1er Étage — Living Room',
    };
  }
  if (pos.y < 7.7) {
    return {
      floor: 2,
      label: pos.z < -4.9 ? '2ème Étage — Skylight Attic' : '2ème Étage — Front Bedroom',
    };
  }
  return {
    floor: 3,
    label: pos.x > 0.56 ? 'Azotea — Rooftop Terrace' : 'Azotea — Utility Bulkhead',
  };
}

export function resolvePlayerMove(pos, vel, dx, dz, dt, doorState) {
  const prevX = pos.x;
  const prevZ = pos.z;

  // Attempt horizontal movement with simple wall slide
  const tryMove = (nx, nz) => {
    const r = PLAYER_RADIUS;

    // On street
    if (pos.y < 1.5 && nz > 0.05) {
      return {
        x: clamp(nx, -6.0, 6.0),
        z: clamp(nz, 0.05, 5.75),
      };
    }

    // Crossing North facade on RDC (front green double door)
    if (pos.y < 1.5 && ((prevZ >= 0.0 && nz < 0.05) || (prevZ <= 0.0 && nz > -0.35))) {
      const inDoor = Math.abs(nx) < 0.72 && doorState.frontOpen;
      if (!inDoor && (prevZ > -0.05 && nz <= -0.05 || prevZ < -0.30 && nz >= -0.30)) {
        return {
          x: clamp(nx, -6.0, 6.0),
          z: prevZ > -0.15 ? Math.max(nz, 0.06) : Math.min(nz, -0.38),
        };
      }
    }

    // 1F Juliette balcony boundary
    if (pos.y >= 2.2 && pos.y < 4.9 && nz > -0.35) {
      const inBalcDoor = nx > 0.18 && nx < 0.92;
      if (inBalcDoor) {
        return { x: clamp(nx, 0.22, 0.88), z: clamp(nz, -0.60, 0.16) };
      }
      return { x: clamp(nx, -1.22 + r, xWestInt(nz) - r), z: -0.38 };
    }

    // 3F rooftop floor: bulkhead + open L-shaped West terrace
    if (pos.y >= 7.7) {
      const minX = -1.22 + r;
      const maxX = 3.92 - r;
      let cx = clamp(nx, minX, maxX);
      let cz = clamp(nz, -4.08 + r, -0.26 - r);

      // Bulkhead West wall at x = 0.35..0.55 with glazed door opening z in [-3.60, -2.75]
      const inTerraceDoor = cz <= -2.78 && cz >= -3.57;
      if (!inTerraceDoor) {
        if (prevX <= 0.32 && cx > 0.32 - r) cx = 0.32 - r;
        if (prevX >= 0.58 && cx < 0.58 + r) cx = 0.58 + r;
      }
      // Terrace South wall at z = -3.92 for x > 0.55
      if (cx > 0.55) {
        cz = clamp(cz, -3.88 + r, -0.26 - r);
      }
      return { x: cx, z: cz };
    }

    // Standard interior floors (RDC, 1F, 2F)
    const xw = xWestInt(nz);
    const minX = -1.22 + r;
    const maxX = xw - r;
    const minZ = -8.12 + r;
    const maxZ = pos.y < 1.5 && Math.abs(nx) < 0.72 && doorState.frontOpen ? 0.5 : -0.35 - r * 0.6;
    return {
      x: clamp(nx, minX, maxX),
      z: clamp(nz, minZ, maxZ),
    };
  };

  // Slide independently if blocked
  const res = tryMove(pos.x + dx, pos.z + dz);
  pos.x = res.x;
  pos.z = res.z;

  // Vertical physics (gravity, jumping, smooth stair snap)
  vel.y -= GRAVITY * dt;
  pos.y += vel.y * dt;

  const support = getSupportY(pos.x, pos.y, pos.z);
  let grounded = false;
  if (pos.y <= support) {
    pos.y = support;
    vel.y = 0;
    grounded = true;
  } else if (vel.y <= 0 && pos.y - support < 0.28) {
    // Smooth downward stair hugging
    pos.y = support;
    vel.y = 0;
    grounded = true;
  }

  return grounded;
}

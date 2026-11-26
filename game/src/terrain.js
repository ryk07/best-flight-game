// Merpati Island — the heightfield, the airfield, the city and the clouds.
// Everything is a pure function of (x, z), so the flight model, the
// renderer and the screenshots all agree on the same ground.

import { AIRFIELD, CITY, ISLAND_RADIUS } from './config.js';

const PEAK_NORTH = { x: -950, z: -800, height: 300, sigma: 420 };
const PEAK_SOUTH = { x: 800, z: 1000, height: 260, sigma: 400 };
const RIDGE = { x: -200, z: -1300, height: 80, sigma: 600 };
const LAKE = { x: -450, z: 1150, radius: 260 };

/** The canyon spine the slalom gates follow (world x, z pairs). */
const CANYON_SPINE = [
  [-1400, -300], [-1150, -650], [-800, -850], [-400, -900], [0, -800],
  [350, -550], [550, -200], [600, 200], [450, 550], [150, 800], [-200, 950],
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(a, b, t) {
  const u = clamp((t - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
}

function bump(px, pz, peak) {
  const dx = px - peak.x;
  const dz = pz - peak.z;
  const d2 = dx * dx + dz * dz;
  return peak.height * Math.exp(-d2 / (2 * peak.sigma * peak.sigma));
}

/** Height of the ground in metres at world (x, z). Below 0 is water. */
export function terrainHeight(x, z, noise) {
  const d = Math.hypot(x, z);
  // The island rises out of the sea and falls away at the coast.
  const island = smoothstep(ISLAND_RADIUS, ISLAND_RADIUS - 420, d);
  let h = 34 * island;
  h += bump(x, z, PEAK_NORTH) * island;
  h += bump(x, z, PEAK_SOUTH) * island;
  h += bump(x, z, RIDGE) * island;
  // The canyon: a carved valley following the slalom spine, with a flat
  // floor, so the gates sit in a real gorge instead of on a hillside.
  const spine = CANYON_SPINE;
  let nearest = Infinity;
  for (let i = 0; i < spine.length - 1; i += 1) {
    const ax = spine[i][0];
    const az = spine[i][1];
    const bx = spine[i + 1][0];
    const bz = spine[i + 1][1];
    const abx = bx - ax;
    const abz = bz - az;
    const t = clamp(((x - ax) * abx + (z - az) * abz) / (abx * abx + abz * abz), 0, 1);
    const dx = x - (ax + abx * t);
    const dz = z - (az + abz * t);
    nearest = Math.min(nearest, Math.hypot(dx, dz));
  }
  const canyon = smoothstep(420, 130, nearest);
  h -= 200 * canyon * island;
  // The valley floor is graded flat so the gates have room below them,
  // and never below the waterline.
  if (nearest < 150) {
    const floor = 54 + noise(x * 0.01, z * 0.01) * 8;
    const cap = floor + smoothstep(60, 150, nearest) * 60;
    h = Math.max(50, Math.min(h, cap));
  }
  // Rolling hills from deterministic noise.
  h += noise(x * 0.0016, z * 0.0016) * 26 * island;
  h += noise(x * 0.006 + 11, z * 0.006 + 5) * 7 * island;
  // The lake: a flat water bowl.
  const lakeD = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (lakeD < LAKE.radius) h = Math.min(h, -1.5 + (lakeD / LAKE.radius) * 2);
  // Airfield and city ground are graded flat; the flatten reaches past
  // both runway thresholds so the strip never sits on a hillside.
  const fieldD = Math.hypot(x - AIRFIELD.x, z - AIRFIELD.z);
  if (fieldD < 900) {
    const t = smoothstep(900, 560, fieldD);
    h = h * (1 - t) + AIRFIELD.elevation * t;
  }
  const cityD = Math.hypot(x - CITY.x, z - CITY.z);
  if (cityD < CITY.half + 120) {
    const t = smoothstep(CITY.half + 120, CITY.half - 60, cityD);
    h = h * (1 - t) + CITY.ground * t;
  }
  return h;
}

/** True when (x, z) is on the runway strip. */
export function onRunway(x, z) {
  const dx = x - AIRFIELD.x;
  const dz = z - AIRFIELD.z;
  return Math.abs(dx) <= AIRFIELD.runwayLength / 2 && Math.abs(dz) <= AIRFIELD.runwayWidth / 2;
}

/** True when the point is over open water (sea or lake). */
export function overWater(x, z, noise) {
  return terrainHeight(x, z, noise) < 0;
}

/** Distance from the runway centreline, in metres (0 on the strip). */
export function runwayOffset(x, z) {
  return Math.abs(z - AIRFIELD.z);
}

/**
 * The city: a deterministic grid of buildings. Each entry is
 * {x, z, w, d, h, roof} in world metres, built once from a seed.
 */
export function buildCity(random) {
  const buildings = [];
  const roofs = ['#b0563f', '#4a6b8a', '#7a7f82', '#a87c4a', '#5d7a52'];
  const step = 64;
  for (let gx = -4; gx <= 4; gx += 1) {
    for (let gz = -3; gz <= 3; gz += 1) {
      if (gx === 0 && gz >= -1 && gz <= 1) continue; // the main street
      const bx = CITY.x + gx * step + (random() - 0.5) * 14;
      const bz = CITY.z + gz * step + (random() - 0.5) * 14;
      const w = 26 + random() * 18;
      const d = 22 + random() * 16;
      const h = 14 + random() * random() * 46;
      buildings.push({ x: bx, z: bz, w, d, h, roof: roofs[Math.floor(random() * roofs.length)] });
    }
  }
  // The harbour tower, the city's landmark, by the water.
  buildings.push({ x: CITY.x - 210, z: CITY.z + 210, w: 30, d: 30, h: 88, roof: '#c8a24a' });
  return buildings;
}

/** Clouds: deterministic puffs the renderer draws as billboards. */
export function buildClouds(random) {
  const clouds = [];
  for (let i = 0; i < 46; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 700 + random() * 2600;
    clouds.push({
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      y: 420 + random() * 260,
      r: 90 + random() * 150,
    });
  }
  return clouds;
}

/** A windsock and a few hangars beside the runway, for the airfield to read. */
export function buildAirfieldProps() {
  return {
    hangars: [
      { x: AIRFIELD.x - 260, z: AIRFIELD.z - 120, w: 70, d: 44, h: 16 },
      { x: AIRFIELD.x - 170, z: AIRFIELD.z - 120, w: 70, d: 44, h: 16 },
      { x: AIRFIELD.x - 80, z: AIRFIELD.z - 120, w: 70, d: 44, h: 14 },
    ],
    tower: { x: AIRFIELD.x + 120, z: AIRFIELD.z - 90, w: 22, d: 22, h: 42 },
    windsock: { x: AIRFIELD.x - 480, z: AIRFIELD.z + 60 },
  };
}

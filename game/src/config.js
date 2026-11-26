// Ridge Runner — every tuning number, colour and mission definition in one
// place. The play area is a 1280x720 logical canvas; the renderer scales it
// to the window, so no rule below depends on the screen size. Distances are
// metres, speeds metres per second, headings degrees clockwise from north.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second. */
export const STEP = 1 / 60;

/** The island is a disc of this radius (metres) centred on (0, 0). */
export const ISLAND_RADIUS = 2050;

/** Sea level; terrain below this is water. */
export const SEA_LEVEL = 0;

/** The airfield: runway centre, heading 090, 900 m long, 34 m wide. */
export const AIRFIELD = {
  x: 700,
  z: 300,
  elevation: 8,
  runwayLength: 900,
  runwayWidth: 34,
  heading: 90,
};

/** The city grid beside the airfield (buildings drawn on flat ground). */
export const CITY = { x: 700, z: 760, half: 260, ground: 10 };

export const PLANE = {
  /** Top speed at full throttle, level flight. */
  maxSpeed: 118,
  /** Below this the wing stops flying and the nose drops. */
  stallSpeed: 30,
  /** Best glide / approach speed for a scored landing. */
  approachSpeed: 62,
  accel: 26,
  drag: 0.0016,
  /** Degrees per second of pitch and roll authority at full lift. */
  pitchRate: 42,
  rollRate: 95,
  /** Fuel in seconds of full-throttle burn; cruise sips much less. */
  fuelSeconds: 600,
  fuelBurn: 1 / 420,
};

/** Knots shown on the HUD are m/s * this. */
export const MS_TO_KT = 1.94384;
/** Feet shown on the HUD are metres * this. */
export const M_TO_FT = 3.28084;

export const PALETTE = {
  skyTop: '#2f6fb4',
  skyMid: '#7fb2dd',
  skyLow: '#cfe6f2',
  horizon: '#e8f1f5',
  sun: '#fff3c4',
  sunCore: '#fffbe8',
  seaDeep: '#1d5f8a',
  sea: '#2e7fae',
  seaShallow: '#57a8c4',
  sand: '#e3cf9e',
  grass: '#5d9b4a',
  grassDry: '#8aa653',
  forest: '#2f6b34',
  rock: '#8a7f72',
  snow: '#f4f7f8',
  cityGround: '#9aa0a3',
  roofA: '#b0563f',
  roofB: '#4a6b8a',
  roofC: '#7a7f82',
  runway: '#3c4147',
  runwayMark: '#f2f2e8',
  ringNext: '#ffb400',
  ringFar: '#19c2d8',
  panel: '#171c22',
  panelEdge: '#39424d',
  gaugeFace: '#10151b',
  gaugeLit: '#9fe8ff',
  text: '#eef3f6',
  muted: '#9fb0bc',
  warn: '#ff5a3c',
  good: '#7be382',
  gold: '#ffc233',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score per mission is kept between visits (this browser). */
export const BEST_KEY = 'ridge-runner.best';

/**
 * The three missions. Each has an id, a key, a name, a briefing, a start
 * state and either rings to fly through or a landing to make.
 * Ring positions are {x, y, z} in world metres.
 */
export const MISSIONS = [
  {
    id: 'rings',
    key: '1',
    name: 'RING RUN',
    tag: '12 rings · island tour',
    brief:
      'Fly the tour: 12 rings from Merpati Field, over the lake, through the canyon, around both peaks and home. +250 a ring, +time bonus under 4:00.',
    start: { x: 320, z: 300, y: 8, heading: 90, pitch: 0, roll: 0, speed: 0, throttle: 0 },
    rings: [
      { x: 1150, y: 90, z: 300 },
      { x: 1500, y: 130, z: -350 },
      { x: 1250, y: 170, z: -1150 },
      { x: 350, y: 220, z: -1500 },
      { x: -650, y: 320, z: -1250 },
      { x: -1550, y: 320, z: -800 },
      { x: -1450, y: 190, z: 450 },
      { x: -1050, y: 150, z: 1250 },
      { x: -250, y: 240, z: 1450 },
      { x: 550, y: 300, z: 1150 },
      { x: 1300, y: 280, z: 800 },
      { x: 1150, y: 90, z: 300 },
    ],
    ringRadius: 34,
    parSeconds: 240,
    fuel: 1,
  },
  {
    id: 'canyon',
    key: '2',
    name: 'CANYON SLALOM',
    tag: '10 gates · low and fast',
    brief:
      'Thread the canyon at 90–160 m: 11 gates, low-altitude bonus for every gate passed under 150 m. Clip a wall and the sortie is over.',
    start: { x: -1600, z: -180, y: 125, heading: 59, pitch: 0, roll: 0, speed: 78, throttle: 0.72 },
    rings: [
      { x: -1400, y: 120, z: -300 },
      { x: -1150, y: 115, z: -650 },
      { x: -800, y: 120, z: -850 },
      { x: -400, y: 125, z: -900 },
      { x: 0, y: 120, z: -800 },
      { x: 350, y: 115, z: -550 },
      { x: 550, y: 120, z: -200 },
      { x: 600, y: 130, z: 200 },
      { x: 450, y: 140, z: 550 },
      { x: 150, y: 150, z: 800 },
      { x: -200, y: 160, z: 950 },
    ],
    ringRadius: 45,
    parSeconds: 150,
    fuel: 0.7,
  },
  {
    id: 'landing',
    key: '3',
    name: 'PRECISION LANDING',
    tag: 'pattern · runway 09',
    brief:
      'Start on downwind at 300 m, fly the pattern and put Merpati-9 down on runway 09 inside the touchdown zone: centreline, gentle sink, 55–75 kt.',
    start: { x: -1500, z: 1050, y: 300, heading: 90, pitch: -2, roll: 0, speed: 82, throttle: 0.55 },
    rings: [],
    ringRadius: 0,
    parSeconds: 180,
    fuel: 0.6,
  },
];

/** Score values. */
export const SCORE = {
  ring: 250,
  lowGateBonus: 150,
  ringTimeBonusPerSecond: 5,
  landingBase: 400,
  landingCentre: 300,
  landingSink: 200,
  landingSpeed: 200,
  crashPenalty: 0,
};

/** Grades for the results screen, by final score. */
export function gradeFor(score) {
  if (score >= 3400) return 'S';
  if (score >= 2800) return 'A';
  if (score >= 2000) return 'B';
  if (score >= 1200) return 'C';
  return 'D';
}

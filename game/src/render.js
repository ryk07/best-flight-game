// Ridge Runner renderer — a pseudo-3D world on a 2D canvas: sky, sea,
// a projected heightfield island, the runway, the city, the rings, the
// clouds, and Merpati-9 herself in chase or cockpit view. No images, no
// network: every pixel is drawn from the terrain functions.

import { AIRFIELD, CITY, FIELD, ISLAND_RADIUS, PALETTE } from './config.js';
import { fbm } from './random.js';
import { onRunway, terrainHeight } from './terrain.js';

const CELL = 90;
const GRID_HALF = 23; // 47 x 47 cells cover the island
const VIEW_DIST = 1750;
const FOV = 68;

/** Small vector helpers, kept local so the file reads on its own. */
function dot(ax, ay, az, bx, by, bz) {
  return ax * bx + ay * by + az * bz;
}

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * factor)));
  return `rgb(${r},${g},${b})`;
}

export function createRenderer(canvas, world) {
  const ctx = canvas.getContext('2d');
  const W = FIELD.width;
  const H = FIELD.height;
  const FOCAL = (H / 2) / Math.tan(((FOV / 2) * Math.PI) / 180);
  const noise = (x, z) => fbm(x, z);

  // Camera basis, rebuilt every frame.
  const cam = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0, rx: 0, ry: 0, rz: 0, ux: 0, uy: 0, uz: 0 };

  function setCamera(px, py, pz, heading, pitch, roll) {
    const h = (heading * Math.PI) / 180;
    const p = (pitch * Math.PI) / 180;
    const r = (roll * Math.PI) / 180;
    const fx = Math.sin(h) * Math.cos(p);
    const fy = Math.sin(p);
    const fz = -Math.cos(h) * Math.cos(p);
    // Level right vector, then roll right/up around the forward axis.
    let rx = Math.cos(h);
    let ry = 0;
    let rz = Math.sin(h);
    // up = right x forward (checked level: (1,0,0) x (0,0,-1) = (0,1,0)).
    let ux = ry * fz - rz * fy;
    let uy = rz * fx - rx * fz;
    let uz = rx * fy - ry * fx;
    const cr = Math.cos(r);
    const sr = Math.sin(r);
    const nrx = rx * cr + ux * sr;
    const nry = ry * cr + uy * sr;
    const nrz = rz * cr + uz * sr;
    const nux = ux * cr - rx * sr;
    const nuy = uy * cr - ry * sr;
    const nuz = uz * cr - rz * sr;
    cam.x = px;
    cam.y = py;
    cam.z = pz;
    cam.fx = fx;
    cam.fy = fy;
    cam.fz = fz;
    cam.rx = nrx;
    cam.ry = nry;
    cam.rz = nrz;
    cam.ux = nux;
    cam.uy = nuy;
    cam.uz = nuz;
  }

  /** Project a world point to screen space; null when behind the camera. */
  function project(x, y, z, out) {
    const dx = x - cam.x;
    const dy = y - cam.y;
    const dz = z - cam.z;
    const cz = dot(dx, dy, dz, cam.fx, cam.fy, cam.fz);
    if (cz < 3) return null;
    const cx = dot(dx, dy, dz, cam.rx, cam.ry, cam.rz);
    const cy = dot(dx, dy, dz, cam.ux, cam.uy, cam.uz);
    out.x = W / 2 + (FOCAL * cx) / cz;
    out.y = H / 2 - (FOCAL * cy) / cz;
    out.d = cz;
    return out;
  }

  /**
   * Project a ground point, clamping the depth to the near plane instead
   * of dropping it: a terrain cell whose near corner sits behind the
   * camera must still paint the ground under the nose, or the lower frame
   * shows sky where the earth should be. The clamped corner lands far
   * off-screen and the cell smears across the bottom, which is what the
   * ground under a low camera looks like.
   */
  function projectNear(x, y, z, out) {
    const dx = x - cam.x;
    const dy = y - cam.y;
    const dz = z - cam.z;
    const cz = Math.max(3, dot(dx, dy, dz, cam.fx, cam.fy, cam.fz));
    const cx = dot(dx, dy, dz, cam.rx, cam.ry, cam.rz);
    const cy = dot(dx, dy, dz, cam.ux, cam.uy, cam.uz);
    out.x = W / 2 + (FOCAL * cx) / cz;
    out.y = H / 2 - (FOCAL * cy) / cz;
    out.d = cz;
    return out;
  }

  const p1 = { x: 0, y: 0, d: 0 };
  const p2 = { x: 0, y: 0, d: 0 };
  const p3 = { x: 0, y: 0, d: 0 };
  const p4 = { x: 0, y: 0, d: 0 };

  function poly(points, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    ctx.fill();
  }

  function drawSky(heading, pitch) {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.55, PALETTE.skyMid);
    grad.addColorStop(0.78, PALETTE.skyLow);
    grad.addColorStop(1, PALETTE.horizon);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // The sun hangs south-west, low enough to catch the wings.
    const sunH = 235;
    const sunP = 26;
    const sh = (sunH * Math.PI) / 180;
    const sp = (sunP * Math.PI) / 180;
    const sx = cam.x + Math.sin(sh) * Math.cos(sp) * 4000;
    const sy = cam.y + Math.sin(sp) * 4000;
    const sz = cam.z - Math.cos(sh) * Math.cos(sp) * 4000;
    if (project(sx, sy, sz, p1)) {
      const glow = ctx.createRadialGradient(p1.x, p1.y, 4, p1.x, p1.y, 130);
      glow.addColorStop(0, PALETTE.sunCore);
      glow.addColorStop(0.25, PALETTE.sun);
      glow.addColorStop(1, 'rgba(255,243,196,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p1.x, p1.y, 130, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawSea() {
    // A wide disc of water at y = 0, far past the island.
    const pts = [];
    const n = 28;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const px = cam.x + Math.cos(a) * 9000;
      const pz = cam.z + Math.sin(a) * 9000;
      const q = project(px, 0, pz, { x: 0, y: 0, d: 0 });
      if (q) pts.push(q);
    }
    if (pts.length > 2) poly(pts, PALETTE.sea);
    // A lighter band where the shallows meet the beach is painted by the
    // terrain cells themselves; the open sea stays one calm colour.
  }

  function cellColour(x, z, h, n) {
    if (h < 0.5) return PALETTE.seaShallow;
    if (h < 4) return PALETTE.sand;
    if (h > 330) return PALETTE.snow;
    if (h > 195) return shade(PALETTE.rock, 0.92 + n * 0.12);
    if (n > 0.42) return PALETTE.forest;
    if (n > 0.18) return shade(PALETTE.grass, 0.9 + n * 0.2);
    if (n < -0.35) return PALETTE.grassDry;
    return PALETTE.grass;
  }

  function drawTerrain() {
    // Collect the cells in view, farthest first, then paint them.
    const cells = [];
    const minX = Math.max(-GRID_HALF, Math.floor((cam.x - VIEW_DIST) / CELL));
    const maxX = Math.min(GRID_HALF - 1, Math.ceil((cam.x + VIEW_DIST) / CELL));
    const minZ = Math.max(-GRID_HALF, Math.floor((cam.z - VIEW_DIST) / CELL));
    const maxZ = Math.min(GRID_HALF - 1, Math.ceil((cam.z + VIEW_DIST) / CELL));
    for (let gx = minX; gx <= maxX; gx += 1) {
      for (let gz = minZ; gz <= maxZ; gz += 1) {
        const cx = (gx + 0.5) * CELL;
        const cz = (gz + 0.5) * CELL;
        const dx = cx - cam.x;
        const dz = cz - cam.z;
        const dist = Math.hypot(dx, dz);
        if (dist > VIEW_DIST) continue;
        const fwd = dx * cam.fx + dz * cam.fz;
        if (fwd < -120) continue;
        cells.push({ gx, gz, dist });
      }
    }
    cells.sort((a, b) => b.dist - a.dist);
    const corners = [
      { x: 0, y: 0, d: 0 },
      { x: 0, y: 0, d: 0 },
      { x: 0, y: 0, d: 0 },
      { x: 0, y: 0, d: 0 },
    ];
    for (const cell of cells) {
      const x0 = cell.gx * CELL;
      const z0 = cell.gz * CELL;
      const x1 = x0 + CELL;
      const z1 = z0 + CELL;
      const h00 = terrainHeight(x0, z0, noise);
      const h10 = terrainHeight(x1, z0, noise);
      const h11 = terrainHeight(x1, z1, noise);
      const h01 = terrainHeight(x0, z1, noise);
      const a = projectNear(x0, h00, z0, corners[0]);
      const b = projectNear(x1, h10, z0, corners[1]);
      const c = projectNear(x1, h11, z1, corners[2]);
      const d = projectNear(x0, h01, z1, corners[3]);
      if (!a || !b || !c || !d) continue;
      const midH = (h00 + h10 + h11 + h01) / 4;
      const midN = fbm((x0 + CELL / 2) * 0.004, (z0 + CELL / 2) * 0.004);
      // The city sits on graded grey ground, not grass.
      const inCity = Math.abs(x0 + CELL / 2 - CITY.x) < CITY.half && Math.abs(z0 + CELL / 2 - CITY.z) < CITY.half;
      const colour = inCity && midH > 0 ? PALETTE.cityGround : cellColour(x0, z0, midH, midN);
      poly(corners, colour);
    }
  }

  function drawBox(x, z, w, d, h, roof, baseY) {
    const y0 = baseY ?? terrainHeight(x, z, noise);
    const x0 = x - w / 2;
    const x1 = x + w / 2;
    const z0 = z - d / 2;
    const z1 = z + d / 2;
    const y1 = y0 + h;
    const c = [
      { x: 0, y: 0, d: 0 },
      { x: 0, y: 0, d: 0 },
      { x: 0, y: 0, d: 0 },
      { x: 0, y: 0, d: 0 },
    ];
    // Roof.
    if (project(x0, y1, z0, c[0]) && project(x1, y1, z0, c[1]) && project(x1, y1, z1, c[2]) && project(x0, y1, z1, c[3])) {
      poly(c, roof);
    }
    // The two faces toward the camera, shaded by which way they face.
    const faces = [
      { pts: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], f: 0.82 },
      { pts: [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], f: 0.66 },
      { pts: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], f: 0.66 },
      { pts: [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], f: 0.82 },
    ];
    for (const face of faces) {
      const ok = face.pts.every((pt, i) => project(pt[0], pt[1], pt[2], c[i]));
      if (!ok) continue;
      // Only paint faces whose middle is roughly toward the camera.
      const mx = (face.pts[0][0] + face.pts[2][0]) / 2 - cam.x;
      const mz = (face.pts[0][2] + face.pts[2][2]) / 2 - cam.z;
      const facing = mx * cam.fx + mz * cam.fz;
      if (facing > -40) continue;
      poly(c, shade(roof, face.f));
    }
  }

  function drawCity() {
    const sorted = [...world.city].sort((a, b) => {
      const da = Math.hypot(a.x - cam.x, a.z - cam.z);
      const db = Math.hypot(b.x - cam.x, b.z - cam.z);
      return db - da;
    });
    for (const b of sorted) {
      if (Math.hypot(b.x - cam.x, b.z - cam.z) > VIEW_DIST) continue;
      drawBox(b.x, b.z, b.w, b.d, b.h, b.roof, CITY.ground);
    }
    for (const hangar of world.props.hangars) {
      drawBox(hangar.x, hangar.z, hangar.w, hangar.d, hangar.h, '#5d6b76', AIRFIELD.elevation);
    }
    drawBox(world.props.tower.x, world.props.tower.z, 22, 22, 42, '#c8ccd0', AIRFIELD.elevation);
  }

  function drawRunway() {
    const y = AIRFIELD.elevation + 0.4;
    const x0 = AIRFIELD.x - AIRFIELD.runwayLength / 2;
    const x1 = AIRFIELD.x + AIRFIELD.runwayLength / 2;
    const z0 = AIRFIELD.z - AIRFIELD.runwayWidth / 2;
    const z1 = AIRFIELD.z + AIRFIELD.runwayWidth / 2;
    const c = [
      { x: 0, y: 0, d: 0 },
      { x: 0, y: 0, d: 0 },
      { x: 0, y: 0, d: 0 },
      { x: 0, y: 0, d: 0 },
    ];
    if (project(x0, y, z0, c[0]) && project(x1, y, z0, c[1]) && project(x1, y, z1, c[2]) && project(x0, y, z1, c[3])) {
      poly(c, PALETTE.runway);
    }
    // Centreline dashes and the two thresholds.
    ctx.fillStyle = PALETTE.runwayMark;
    for (let x = x0 + 40; x < x1 - 30; x += 60) {
      const a = project(x, y + 0.1, AIRFIELD.z - 1.6, { x: 0, y: 0, d: 0 });
      const b = project(x + 30, y + 0.1, AIRFIELD.z - 1.6, { x: 0, y: 0, d: 0 });
      const cc = project(x + 30, y + 0.1, AIRFIELD.z + 1.6, { x: 0, y: 0, d: 0 });
      const d = project(x, y + 0.1, AIRFIELD.z + 1.6, { x: 0, y: 0, d: 0 });
      if (a && b && cc && d) poly([a, b, cc, d], PALETTE.runwayMark);
    }
    // Edge lines, so the strip reads as a runway from the air even when the
    // aircraft sits on the centreline and hides the dashes.
    for (const ez of [z0 + 2.5, z1 - 2.5]) {
      for (let x = x0 + 20; x < x1 - 20; x += 60) {
        const a = project(x, y + 0.1, ez - 0.9, { x: 0, y: 0, d: 0 });
        const b = project(x + 40, y + 0.1, ez - 0.9, { x: 0, y: 0, d: 0 });
        const cc = project(x + 40, y + 0.1, ez + 0.9, { x: 0, y: 0, d: 0 });
        const d = project(x, y + 0.1, ez + 0.9, { x: 0, y: 0, d: 0 });
        if (a && b && cc && d) poly([a, b, cc, d], PALETTE.runwayMark);
      }
    }
    for (const tx of [x0 + 18, x1 - 18]) {
      const a = project(tx - 14, y + 0.1, z0 + 3, { x: 0, y: 0, d: 0 });
      const b = project(tx + 14, y + 0.1, z0 + 3, { x: 0, y: 0, d: 0 });
      const cc = project(tx + 14, y + 0.1, z1 - 3, { x: 0, y: 0, d: 0 });
      const d = project(tx - 14, y + 0.1, z1 - 3, { x: 0, y: 0, d: 0 });
      if (a && b && cc && d) poly([a, b, cc, d], 'rgba(242,242,232,0.85)');
    }
  }

  function ringPoints(ring, radius, n) {
    // The ring stands vertical, facing along the course: its plane holds
    // the world up axis and the horizontal perpendicular to the approach.
    const pts = [];
    const prev = ring.prev ?? { x: ring.x - 100, z: ring.z };
    let nx = ring.x - prev.x;
    let nz = ring.z - prev.z;
    const len = Math.hypot(nx, nz) || 1;
    nx /= len;
    nz /= len;
    const sx = -nz;
    const sz = nx;
    for (let i = 0; i <= n; i += 1) {
      const t = (i / n) * Math.PI * 2;
      pts.push({
        x: ring.x + Math.cos(t) * radius * sx,
        y: ring.y + Math.sin(t) * radius,
        z: ring.z + Math.cos(t) * radius * sz,
      });
    }
    return pts;
  }

  function drawRings(flight) {
    const rings = flight.mission.rings;
    for (let i = flight.ringIndex; i < rings.length; i += 1) {
      const ring = rings[i];
      // Face the ring at the pilot: its plane is perpendicular to the leg
      // flown to reach it (the previous ring, or the start for the first).
      ring.prev = i > 0 ? rings[i - 1] : flight.mission.start;
      const isNext = i === flight.ringIndex;
      const dist = Math.hypot(ring.x - cam.x, ring.y - cam.y, ring.z - cam.z);
      if (dist > 2600) continue;
      const pts = ringPoints(ring, flight.mission.ringRadius, 26).map((pt) => project(pt.x, pt.y, pt.z, { x: 0, y: 0, d: 0 }));
      if (pts.some((q) => !q)) continue;
      const colour = isNext ? PALETTE.ringNext : PALETTE.ringFar;
      ctx.globalAlpha = isNext ? 0.22 : 0.12;
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let j = 1; j < pts.length; j += 1) ctx.lineTo(pts[j].x, pts[j].y);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = colour;
      ctx.lineWidth = isNext ? 7 : 4;
      ctx.shadowColor = colour;
      ctx.shadowBlur = isNext ? 18 : 6;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let j = 1; j < pts.length; j += 1) ctx.lineTo(pts[j].x, pts[j].y);
      ctx.closePath();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 1;
      if (isNext) {
        // A floating label over the next ring, so the goal reads at a glance.
        const top = project(ring.x, ring.y + flight.mission.ringRadius + 14, ring.z, { x: 0, y: 0, d: 0 });
        if (top) {
          ctx.font = `700 ${Math.max(13, Math.min(26, 9000 / dist))}px ${'system-ui, sans-serif'}`;
          ctx.textAlign = 'center';
          ctx.fillStyle = '#fff';
          ctx.strokeStyle = 'rgba(0,0,0,0.55)';
          ctx.lineWidth = 4;
          const label = `RING ${i + 1}/${rings.length}`;
          ctx.strokeText(label, top.x, top.y);
          ctx.fillText(label, top.x, top.y);
        }
      }
    }
  }

  function drawClouds() {
    const sorted = [...world.clouds].sort((a, b) => {
      const da = Math.hypot(a.x - cam.x, a.y - cam.y, a.z - cam.z);
      const db = Math.hypot(b.x - cam.x, b.y - cam.y, b.z - cam.z);
      return db - da;
    });
    for (const cloud of sorted) {
      const q = project(cloud.x, cloud.y, cloud.z, { x: 0, y: 0, d: 0 });
      if (!q || q.d < 60) continue;
      const scale = FOCAL / q.d;
      const r = cloud.r * scale;
      if (r < 4) continue;
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.beginPath();
      ctx.ellipse(q.x, q.y, r, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath();
      ctx.ellipse(q.x - r * 0.5, q.y + r * 0.1, r * 0.6, r * 0.3, 0, 0, Math.PI * 2);
      ctx.ellipse(q.x + r * 0.55, q.y + r * 0.08, r * 0.65, r * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Merpati-9 from behind and above, drawn in screen space, banked. */
  function drawAircraft(flight, screenX, screenY, scale) {
    const roll = (flight.roll * Math.PI) / 180;
    ctx.save();
    ctx.translate(screenX, screenY);
    // Bank right (positive roll) drops the right wing: clockwise on screen.
    ctx.rotate(roll * 0.85);
    ctx.scale(scale, scale);
    // Prop blur: the spinning disc ahead of the nose (top of frame).
    ctx.fillStyle = 'rgba(220,230,235,0.28)';
    ctx.beginPath();
    ctx.ellipse(0, -58, 26, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    // Wings, swept slightly back, with red tips.
    ctx.fillStyle = '#dfe6ea';
    ctx.beginPath();
    ctx.moveTo(-118, -6);
    ctx.quadraticCurveTo(-70, -22, -16, -12);
    ctx.lineTo(16, -12);
    ctx.quadraticCurveTo(70, -22, 118, -6);
    ctx.quadraticCurveTo(112, 6, 60, 4);
    ctx.lineTo(-60, 4);
    ctx.quadraticCurveTo(-112, 6, -118, -6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c8442e';
    ctx.beginPath();
    ctx.moveTo(-118, -6);
    ctx.quadraticCurveTo(-112, 6, -100, 5);
    ctx.lineTo(-104, -8);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(118, -6);
    ctx.quadraticCurveTo(112, 6, 100, 5);
    ctx.lineTo(104, -8);
    ctx.closePath();
    ctx.fill();
    // Fuselage: a tapered body with a teal cheatline and canopy.
    const body = ctx.createLinearGradient(-14, 0, 14, 0);
    body.addColorStop(0, '#8fa3ad');
    body.addColorStop(0.5, '#f4f7f8');
    body.addColorStop(1, '#8fa3ad');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-13, -62);
    ctx.quadraticCurveTo(-17, -20, -12, 34);
    ctx.quadraticCurveTo(-8, 52, 0, 54);
    ctx.quadraticCurveTo(8, 52, 12, 34);
    ctx.quadraticCurveTo(17, -20, 13, -62);
    ctx.quadraticCurveTo(0, -70, -13, -62);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1d7f8a';
    ctx.fillRect(-12, -18, 24, 5);
    // Canopy, lit.
    ctx.fillStyle = '#9fe8ff';
    ctx.beginPath();
    ctx.ellipse(0, -38, 8, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.ellipse(-3, -42, 3, 6, 0.3, 0, Math.PI * 2);
    ctx.fill();
    // Tailplane and fin.
    ctx.fillStyle = '#dfe6ea';
    ctx.beginPath();
    ctx.moveTo(-34, 38);
    ctx.lineTo(34, 38);
    ctx.lineTo(26, 50);
    ctx.lineTo(-26, 50);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1d7f8a';
    ctx.fillRect(-4, 30, 8, 24);
    // Navigation lights.
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath();
    ctx.arc(-118, -2, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#34d17b';
    ctx.beginPath();
    ctx.arc(118, -2, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Paint one frame. `view` carries the flight, the screen name, the camera
   * mode and the orbit angle used on the title screen.
   */
  function drawWorld(view) {
    const flight = view.flight;
    const hRad = (flight.heading * Math.PI) / 180;
    if (view.screen === 'title') {
      const a = view.orbit * 0.35;
      const cx = Math.cos(a) * 1500;
      const cz = Math.sin(a) * 1500;
      // Look at the island centre: heading from atan2(-cx, cz), since the
      // forward vector is (sin h, -cos h) in (x, z).
      const lookH = (Math.atan2(-cx, cz) * 180) / Math.PI;
      setCamera(cx, 620, cz, lookH, -12, 0);
    } else if (view.camera === 'cockpit') {
      const px = flight.x + Math.sin(hRad) * 1.2;
      const pz = flight.z - Math.cos(hRad) * 1.2;
      setCamera(px, flight.y + 1.6, pz, flight.heading, flight.pitch, flight.roll);
    } else {
      // Chase: behind and above the tail, looking a little ahead of the nose.
      const bx = flight.x - Math.sin(hRad) * 15;
      const bz = flight.z + Math.cos(hRad) * 15;
      setCamera(bx, flight.y + 5.2, bz, flight.heading, flight.pitch * 0.55, flight.roll * 0.55);
    }
    drawSky(flight.heading, flight.pitch);
    drawSea();
    drawTerrain();
    drawRunway();
    drawCity();
    drawRings(flight);
    drawClouds();
    if (view.screen !== 'title' && view.camera !== 'cockpit') {
      // The aircraft sits just below centre, where the camera looks.
      drawAircraft(flight, W / 2, H * 0.62, 1.05);
    }
  }

  return { drawWorld, drawAircraft, project, setCamera, ctx, W, H };
}

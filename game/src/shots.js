// The screenshot scenes behind ?shot=start|play|land|end. Each one plays the
// real rules forward from a fresh flight for a fixed number of steps,
// steered by a simple autopilot (bank toward the next ring, hold a target
// speed and altitude, flare on final), so the frame is what a real sortie
// looks like and the same seed always gives the same frame.

import { STEP } from './config.js';
import { createFlight, stepFlight } from './flight.js';
import { terrainHeight } from './terrain.js';

const SAMPLE_SECONDS = 16;
const LAND_SECONDS = 13;

/**
 * Steer toward a target point: roll into the turn, pitch to the climb.
 * `prev` is the point the leg started from (the previous ring, or the
 * mission start): the pilot aims 120 m beyond the target along the leg,
 * so the aircraft flies through a ring on course instead of circling it.
 * Near a ring it slows down, which tightens the turn.
 */
export function autopilot(flight, target, wantSpeed, noise, landing, prev) {
  // Aim beyond the target along the leg, so the run stays on course — but
  // inside 250 m, aim at the ring itself, so the pass converges on it
  // instead of orbiting around it.
  let aim = target;
  if (prev && !landing) {
    const dx = target.x - prev.x;
    const dy = target.y - prev.y;
    const dz = target.z - prev.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const beyond = Math.hypot(target.x - flight.x, target.z - flight.z) > 250 ? 70 : 0;
    aim = {
      x: target.x + (dx / len) * beyond,
      y: target.y + (dy / len) * beyond,
      z: target.z + (dz / len) * beyond,
    };
  }
  const dx = aim.x - flight.x;
  const dz = aim.z - flight.z;
  const dy = aim.y - flight.y;
  const dist = Math.hypot(dx, dz);
  const nearGate = dist < 500 && !landing;
  const speedTarget = nearGate ? Math.min(wantSpeed, 42) : wantSpeed;
  let bearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
  if (bearing < 0) bearing += 360;
  const rel = ((bearing - flight.heading + 540) % 360) - 180;
  const roll = Math.max(-1, Math.min(1, rel / 28));
  // Climb away from high ground ahead: never fly into a hillside. On final
  // approach the runway is the ground, so this rule is switched off and the
  // descent is capped at a gentle 6 m/s (a ~5 degree glide). In the canyon
  // the gates sit in the valley itself, so the rule is off there too: the
  // valley floor is flat and the gates are 50 m above it.
  let wantVs = Math.max(-14, Math.min(14, dy * 0.12));
  if (landing) wantVs = dy < -5 ? Math.min(wantVs, -3) : Math.max(-6, wantVs);
  if (!landing && flight.mission.id !== 'canyon') {
    const hRad = (flight.heading * Math.PI) / 180;
    const aheadGround = terrainHeight(
      flight.x + Math.sin(hRad) * 100,
      flight.z - Math.cos(hRad) * 100,
      noise,
    );
    const clearance = flight.y - aheadGround;
    if (clearance < 45) wantVs = Math.max(wantVs, 8);
    else if (clearance < 90) wantVs = Math.max(wantVs, 4);
  }
  const wantPitch = (Math.asin(Math.max(-0.6, Math.min(0.6, wantVs / Math.max(30, flight.speed)))) * 180) / Math.PI;
  const pitch = Math.max(-1, Math.min(1, (wantPitch - flight.pitch) / 12));
  const throttle = flight.speed < speedTarget - 6 ? 1 : flight.speed > speedTarget + 6 ? 0.25 : 0.7;
  return { pitch, roll, throttleDelta: 0, throttleSet: throttle, brake: false, flaps: dist < 400 };
}

/** Run the flight forward with the autopilot until the predicate says stop. */
function fly(flight, noise, seconds, targetFor, wantSpeed, landing) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const target = targetFor(flight);
    if (!target) break;
    // The leg's start point, so the pilot aims through the ring.
    const prev =
      flight.mission.rings.length > 0
        ? flight.ringIndex > 0
          ? flight.mission.rings[flight.ringIndex - 1]
          : flight.mission.start
        : null;
    const events = stepFlight(flight, autopilot(flight, target, wantSpeed, noise, landing, prev), noise);
    if (flight.crashed || flight.finished || flight.landed) return events;
  }
  return 0;
}

function nextRingTarget(flight) {
  const ring = flight.mission.rings[flight.ringIndex];
  return ring ?? null;
}

/**
 * Stage the named scene on a fresh flight and return the screen to draw
 * and the best score to show. Scenes: start, play, land, end.
 */
export function stageShot(name, mission, noise) {
  if (name === 'land') {
    // Final approach, straight in on runway 09: start 1,150 m west of the
    // threshold at 130 m, on speed. Stopped mid-approach (13 s in) so the
    // strip reads clearly ahead of the nose, instead of edge-on at touchdown.
    const flight = createFlight(mission, mission.fuel);
    flight.x = -900;
    flight.z = 300;
    flight.y = 130;
    flight.heading = 90;
    flight.speed = 70;
    flight.throttle = 0.5;
    // Aim at the far end of the strip: the aircraft flies down the
    // centreline and touches down along the way, instead of circling a
    // point it has already passed.
    fly(flight, noise, LAND_SECONDS, () => ({ x: 900, y: 0, z: 300 }), 62, true);
    return { flight, screen: 'play', best: 0 };
  }
  if (name === 'end') {
    // Fly the whole ring run, then land: the results screen of a real sortie.
    const flight = createFlight(mission, mission.fuel);
    fly(flight, noise, 420, nextRingTarget, 78);
    if (!flight.crashed && !flight.finished) {
      // The autopilot missed a ring: score what it did and land anyway.
      flight.finished = true;
      flight.finishHow = 'course';
    }
    return { flight, screen: 'over', best: flight.score };
  }
  if (name === 'play') {
    // Sixteen seconds in: climbing off runway 09 toward ring 1, wings
    // level, the ring ahead and the island below.
    const flight = createFlight(mission, mission.fuel);
    fly(flight, noise, SAMPLE_SECONDS, nextRingTarget, 78);
    return { flight, screen: 'play', best: 0 };
  }
  // start: a slow orbit over the island, title screen on top.
  const flight = createFlight(mission, mission.fuel);
  return { flight, screen: 'title', best: 0 };
}

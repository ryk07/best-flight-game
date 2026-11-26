// Merpati-9 — the flight model. One fixed-step update per call, pure arcade
// physics with real flight feel: lift needs speed, the wing stalls, banks
// turn the nose, fuel runs out, and the ground is unforgiving.

import { AIRFIELD, ISLAND_RADIUS, MISSIONS, PLANE, SCORE, STEP } from './config.js';
import { onRunway, runwayOffset, terrainHeight } from './terrain.js';

export const EVENT_NONE = 0;
export const EVENT_RING = 1;
export const EVENT_LANDED = 2;
export const EVENT_CRASHED = 4;
export const EVENT_FUEL_EMPTY = 8;
export const EVENT_STALL = 16;

/** A fresh flight state for the given mission start. */
export function createFlight(mission, fuelFraction) {
  const s = mission.start;
  return {
    mission,
    x: s.x,
    z: s.z,
    y: s.y,
    heading: s.heading,
    pitch: s.pitch,
    roll: s.roll,
    speed: s.speed,
    throttle: s.throttle,
    fuel: fuelFraction,
    damage: 0,
    vspeed: 0,
    gLoad: 1,
    stalled: false,
    onGround: s.speed === 0,
    landed: false,
    crashed: false,
    ringsPassed: 0,
    ringIndex: 0,
    score: 0,
    time: 0,
    messages: [],
    lastRingAt: 0,
    touchdown: null,
    // Landing-mission scoring, filled at touchdown.
    landing: null,
  };
}

function pushMessage(state, text, kind) {
  state.messages.push({ text, kind: kind ?? 'info', at: state.time });
  if (state.messages.length > 5) state.messages.shift();
}

function nextRing(state) {
  return state.mission.rings[state.ringIndex] ?? null;
}

/**
 * Advance the flight by dt seconds. `input` is {pitch, roll, throttleDelta,
 * throttleSet, brake, flaps} with pitch/roll in [-1, 1]. Returns an event mask.
 */
export function stepFlight(state, input, noise) {
  if (state.crashed || state.landed) return EVENT_NONE;
  let events = EVENT_NONE;
  const dt = STEP;
  state.time += dt;

  // --- throttle and fuel -------------------------------------------------
  if (typeof input.throttleSet === 'number') state.throttle = input.throttleSet;
  state.throttle = Math.max(0, Math.min(1, state.throttle + (input.throttleDelta ?? 0) * dt));
  if (state.fuel <= 0) {
    if (state.throttle > 0) {
      state.throttle = 0;
      events |= EVENT_FUEL_EMPTY;
      pushMessage(state, 'FUEL EMPTY — gliding', 'warn');
    }
  } else {
    state.fuel = Math.max(0, state.fuel - PLANE.fuelBurn * (0.25 + state.throttle) * dt);
  }

  // --- speed -------------------------------------------------------------
  const drag = PLANE.drag * state.speed * state.speed * (input.flaps ? 1.9 : 1) * (input.brake ? 2.4 : 1);
  const thrust = state.throttle * PLANE.accel * (state.fuel > 0 ? 1 : 0);
  // Climbing bleeds speed; descending gains it.
  const slope = -Math.sin((state.pitch * Math.PI) / 180) * 9.8 * 0.55;
  state.speed += (thrust - drag + slope) * dt;
  if (state.speed < 0) state.speed = 0;

  // --- lift and stall ----------------------------------------------------
  const lift = Math.min(1.25, (state.speed * state.speed) / (PLANE.stallSpeed * PLANE.stallSpeed));
  const wasStalled = state.stalled;
  state.stalled = state.speed < PLANE.stallSpeed + 2 && state.y > terrainHeight(state.x, state.z, noise) + 4;
  if (state.stalled && !wasStalled) {
    events |= EVENT_STALL;
    pushMessage(state, 'STALL — nose down, full throttle!', 'warn');
  }

  // --- attitude ----------------------------------------------------------
  const authority = state.onGround ? 0.25 : 0.35 + 0.65 * Math.min(1, lift);
  const pitchRate = input.pitch * PLANE.pitchRate * authority;
  const rollRate = input.roll * PLANE.rollRate * authority;
  state.pitch += pitchRate * dt;
  state.roll += rollRate * dt;
  // The stick recentres gently when released.
  if (input.pitch === 0) state.pitch *= Math.max(0, 1 - 0.35 * dt);
  if (input.roll === 0) state.roll *= Math.max(0, 1 - 0.9 * dt);
  state.pitch = Math.max(-38, Math.min(38, state.pitch));
  state.roll = Math.max(-78, Math.min(78, state.roll));
  // A banked wing turns the nose: bank right (positive roll) turns right
  // (heading increases), bank left turns left.
  const turnRate = (Math.tan((state.roll * Math.PI) / 180) * 9.8) / Math.max(24, state.speed);
  state.heading = (state.heading + (turnRate * 180) / Math.PI * dt + 360) % 360;
  if (state.stalled) state.pitch -= 14 * dt;

  // --- velocity and position ---------------------------------------------
  const hRad = (state.heading * Math.PI) / 180;
  const pRad = (state.pitch * Math.PI) / 180;
  const vx = Math.sin(hRad) * Math.cos(pRad) * state.speed;
  // A stalled wing sinks: the nose drops and the aircraft loses height
  // whatever the pitch — it never climbs out of a stall on its own. And a
  // wing with no speed makes no lift at all: below stall speed the aircraft
  // sinks toward the ground instead of hanging in the air.
  const liftFactor = Math.min(1, (state.speed * state.speed) / (PLANE.stallSpeed * PLANE.stallSpeed));
  const vy = state.stalled
    ? Math.sin(pRad) * state.speed * 0.35 - 9
    : Math.sin(pRad) * state.speed * liftFactor - (1 - liftFactor) * 9;
  const vz = -Math.cos(hRad) * Math.cos(pRad) * state.speed;
  state.vspeed = vy;
  state.gLoad = 1 + Math.abs(Math.sin((state.roll * Math.PI) / 180)) * 0.8;
  if (!state.onGround) {
    state.x += vx * dt;
    state.z += vz * dt;
    state.y += vy * dt;
  } else {
    // Rolling on the ground: steer with the rudder, bleed speed with brakes.
    state.x += vx * dt;
    state.z += vz * dt;
    state.speed = Math.max(0, state.speed - (input.brake ? 14 : 2.2) * dt);
    if (state.speed > PLANE.stallSpeed + 8 && state.pitch > 6 && lift > 0.9) {
      state.onGround = false;
      state.y += 0.5;
      pushMessage(state, 'AIRBORNE', 'good');
    }
  }

  // --- rings ---------------------------------------------------------------
  const ring = nextRing(state);
  if (ring) {
    const dx = state.x - ring.x;
    const dy = state.y - ring.y;
    const dz = state.z - ring.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < state.mission.ringRadius) {
      state.ringsPassed += 1;
      state.ringIndex += 1;
      let gained = SCORE.ring;
      const lowBonus = state.mission.id === 'canyon' && state.y < 150;
      if (lowBonus) gained += SCORE.lowGateBonus;
      state.score += gained;
      pushMessage(
        state,
        `RING ${state.ringsPassed}/${state.mission.rings.length}  +${gained}${lowBonus ? '  LOW PASS!' : ''}`,
        'good',
      );
      events |= EVENT_RING;
      if (state.ringIndex >= state.mission.rings.length) {
        const timeBonus = Math.max(0, Math.round((state.mission.parSeconds - state.time) * SCORE.ringTimeBonusPerSecond));
        state.score += timeBonus;
        pushMessage(state, `COURSE COMPLETE  +${timeBonus} time bonus`, 'good');
        finishFlight(state, 'course');
      }
    }
  }

  // --- ground contact ------------------------------------------------------
  const ground = terrainHeight(state.x, state.z, noise);
  const agl = state.y - ground;
  if (agl <= 0 && !state.onGround) {
    const inWater = ground < 0;
    const runway = onRunway(state.x, state.z);
    const sink = -state.vspeed;
    const aligned = Math.abs(((state.heading - AIRFIELD.heading + 540) % 360) - 180) < 22;
    if (inWater) {
      crashFlight(state, 'DITCHED IN THE SEA');
      return events | EVENT_CRASHED;
    }
    if (runway && aligned && sink < 4.2 && state.speed < 85 && state.speed > 38 && Math.abs(state.roll) < 14) {
      // A landing. Roll out on the strip.
      state.onGround = true;
      state.landed = true;
      state.y = ground;
      state.pitch = 0;
      state.roll = 0;
      const centre = runwayOffset(state.x, state.z);
      const along = state.x - (AIRFIELD.x - AIRFIELD.runwayLength / 2);
      const zone = along > 80 && along < 620;
      state.touchdown = { sink, speed: state.speed, centre, zone, aligned };
      state.landing = scoreLanding(state);
      pushMessage(state, `TOUCHDOWN — ${state.landing.label}`, 'good');
      events |= EVENT_LANDED;
      if (state.mission.id === 'landing') finishFlight(state, 'landed');
      return events;
    }
    if (runway && sink < 7 && state.speed < 95) {
      // A hard arrival on the strip: damage, but the airframe holds.
      state.damage += 34;
      state.onGround = true;
      state.y = ground;
      state.pitch = 0;
      state.roll = 0;
      pushMessage(state, 'HARD LANDING — airframe damaged', 'warn');
      if (state.damage >= 100) {
        crashFlight(state, 'AIRFRAME BROKE UP');
        return events | EVENT_CRASHED;
      }
      return events;
    }
    crashFlight(state, ground < 2 && !runway ? 'TERRAIN STRIKE' : 'CRASHED');
    return events | EVENT_CRASHED;
  }
  if (state.onGround && agl > 0.4) state.onGround = false;
  if (state.onGround) state.y = ground;

  // --- leaving the island --------------------------------------------------
  if (Math.hypot(state.x, state.z) > ISLAND_RADIUS + 1400) {
    pushMessage(state, 'TURN BACK — leaving the area', 'warn');
    state.score = Math.max(0, state.score - 1);
  }
  return events;
}

function scoreLanding(state) {
  const t = state.touchdown;
  let points = SCORE.landingBase;
  const parts = [];
  if (t.zone) {
    points += SCORE.landingCentre;
    parts.push('in the zone');
  }
  if (t.centre < 8) {
    points += SCORE.landingCentre;
    parts.push('on the centreline');
  } else if (t.centre < 16) {
    points += 120;
    parts.push('near the centreline');
  }
  if (t.sink < 2.2) {
    points += SCORE.landingSink;
    parts.push('butter-smooth');
  } else if (t.sink < 3.4) {
    points += 100;
    parts.push('firm but fine');
  }
  const kt = t.speed * 1.94384;
  if (kt >= 55 && kt <= 75) {
    points += SCORE.landingSpeed;
    parts.push('on speed');
  }
  state.score += points;
  const label = parts.length > 0 ? parts.join(' · ') : 'down, but rough';
  return { points, label: `${label}  +${points}` };
}

function crashFlight(state, reason) {
  state.crashed = true;
  state.crashReason = reason;
  state.speed = 0;
  pushMessage(state, reason, 'warn');
}

function finishFlight(state, how) {
  state.finished = true;
  state.finishHow = how;
  state.finishTime = state.time;
}

/** Distance and bearing to the next ring, for the HUD arrow. */
export function ringGuidance(state) {
  const ring = nextRing(state);
  if (!ring) return null;
  const dx = ring.x - state.x;
  const dz = ring.z - state.z;
  const dist = Math.hypot(dx, state.y - ring.y, dz);
  let bearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
  if (bearing < 0) bearing += 360;
  let rel = ((bearing - state.heading + 540) % 360) - 180;
  return { dist, bearing, rel, ring };
}

/** The mission list for the title screen, with best scores attached. */
export function missionList(best) {
  return MISSIONS.map((m) => ({
    ...m,
    best: best[m.id] ?? 0,
  }));
}

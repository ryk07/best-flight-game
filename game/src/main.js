// Ridge Runner boot and the one loop: input is read every frame, the flight
// advances in fixed 1/60 s steps, and the renderer paints what is there.
// The game moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the island's clouds and city. ?shot=start|play|land|end
// (with &seed=N) stages that scene instead of running the loop, paints it
// twice and sets window.__shotReady for a screenshot.

import { BEST_KEY, FIELD, MISSIONS, STEP } from './config.js';
import { createRandom, fbm } from './random.js';
import { buildCity, buildClouds, buildAirfieldProps } from './terrain.js';
import { createFlight, stepFlight, EVENT_CRASHED, EVENT_LANDED, EVENT_RING } from './flight.js';
import {
  ACTION_CAMERA,
  ACTION_CONFIRM,
  ACTION_MISSION_1,
  ACTION_MISSION_2,
  ACTION_MISSION_3,
  ACTION_MUTE,
  ACTION_PAUSE,
  ACTION_RESTART,
  createInput,
} from './input.js';
import { createRenderer } from './render.js';
import { createHud } from './hud.js';
import { createSound } from './sound.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const missionParam = Number.parseInt(params.get('mission') ?? '0', 10);
const missionIndex = missionParam >= 0 && missionParam < MISSIONS.length ? missionParam : 0;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const random = createRandom(seed);
const noise = (x, z) => fbm(x, z);
const world = {
  noise,
  city: buildCity(random),
  clouds: buildClouds(random),
  props: buildAirfieldProps(),
};
const renderer = createRenderer(canvas, world);
const hud = createHud(renderer.ctx, world);
const sound = createSound();

function fitCanvas() {
  const scale = Math.min(window.innerWidth / FIELD.width, window.innerHeight / FIELD.height);
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;
  canvas.style.width = `${Math.floor(FIELD.width * scale)}px`;
  canvas.style.height = `${Math.floor(FIELD.height * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

function readBest() {
  try {
    return JSON.parse(window.localStorage.getItem(BEST_KEY) ?? '{}');
  } catch {
    return {};
  }
}

function saveBest(best) {
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify(best));
  } catch {
    // Storage can be off: the best score then lasts this visit only.
  }
}

function runShot(name) {
  const mission = MISSIONS[missionIndex];
  const staged = stageShot(name, mission, noise);
  const flight = staged.flight;
  const view = {
    flight,
    screen: staged.screen,
    camera: name === 'land' ? 'chase' : 'chase',
    orbit: 1.1,
    selected: missionIndex,
    muted: true,
  };
  let painted = 0;
  function paint() {
    renderer.drawWorld(view);
    if (view.screen === 'title') hud.drawTitle(view, readBest());
    else if (view.screen === 'over') hud.drawOver(flight, staged.best, true);
    else hud.drawHud(flight, view);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let best = readBest();
  let selected = 0;
  let mission = MISSIONS[0];
  let flight = createFlight(mission, mission.fuel);
  let screen = 'title';
  let camera = 'chase';
  let orbit = 0;
  let accumulator = 0;
  let last = performance.now();
  let wasBest = false;

  function announce(message) {
    status.textContent = message;
  }

  function startMission(index) {
    selected = index;
    mission = MISSIONS[index];
    flight = createFlight(mission, mission.fuel);
    screen = 'play';
    wasBest = false;
    announce(`Flying ${mission.name}. ${mission.tag}.`);
    sound.ensure();
  }

  function endFlight() {
    screen = 'over';
    const prev = best[mission.id] ?? 0;
    wasBest = flight.score > prev && flight.score > 0;
    if (wasBest) {
      best = { ...best, [mission.id]: flight.score };
      saveBest(best);
    }
    sound.update(0, 0, false);
    announce(`Flight over. Score ${flight.score}. Best ${best[mission.id] ?? 0}.`);
  }

  function pickMissionFromClick() {
    const click = input.takeClick();
    if (!click) return false;
    if (screen === 'title') {
      const x = click.x * FIELD.width;
      const y = click.y * FIELD.height;
      for (let i = 0; i < MISSIONS.length; i += 1) {
        const cx = 190 + i * 310;
        if (x >= cx && x <= cx + 280 && y >= 280 && y <= 470) {
          startMission(i);
          return true;
        }
      }
    }
    return false;
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = sound.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CAMERA && (screen === 'play' || screen === 'paused')) {
      camera = camera === 'chase' ? 'cockpit' : 'chase';
      announce(camera === 'cockpit' ? 'Cockpit view.' : 'Chase view.');
    }
    if (actions & ACTION_RESTART && screen !== 'title') {
      startMission(selected);
      return;
    }
    if (actions & ACTION_MISSION_1) startMission(0);
    else if (actions & ACTION_MISSION_2) startMission(1);
    else if (actions & ACTION_MISSION_3) startMission(2);
    if (screen === 'title') {
      if (pickMissionFromClick()) return;
      if (actions & ACTION_CONFIRM) startMission(selected);
      return;
    }
    if (screen === 'over') {
      if (actions & ACTION_CONFIRM) startMission(selected);
      return;
    }
    if (actions & ACTION_PAUSE) {
      screen = screen === 'play' ? 'paused' : 'play';
      announce(screen === 'paused' ? 'Paused.' : 'Playing.');
    }
  }

  function step() {
    if (screen !== 'play') return;
    const stick = input.stick();
    const events = stepFlight(
      flight,
      {
        pitch: stick.pitch,
        roll: stick.roll,
        throttleDelta: input.throttleDelta(),
        brake: input.brake(),
        flaps: input.flaps(),
      },
      noise,
    );
    if (events & EVENT_RING) sound.chime();
    if (events & EVENT_LANDED) sound.thud();
    if (events & EVENT_CRASHED) {
      sound.thud();
      endFlight();
    } else if (flight.finished) {
      endFlight();
    }
    sound.update(flight.throttle, flight.speed, !flight.onGround);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === 'title') orbit += 0.0004;
    if (screen === 'play') {
      while (accumulator >= STEP && screen === 'play') {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const view = { flight, screen, camera, orbit, selected, muted: sound.isMuted() };
    renderer.drawWorld(view);
    if (screen === 'title') hud.drawTitle(view, best);
    else if (screen === 'paused') {
      hud.drawHud(flight, view);
      hud.drawPaused(flight);
    } else if (screen === 'over') {
      hud.drawOver(flight, best[mission.id] ?? 0, wasBest);
    } else {
      hud.drawHud(flight, view);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'play') {
      screen = 'paused';
      announce('Paused.');
    }
  });

  announce('Ridge Runner. Pick a mission, then press Space to fly.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

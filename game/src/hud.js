// Ridge Runner HUD — tapes, compass, attitude, mission panel, minimap,
// the cockpit instrument panel, and the title / pause / results screens.
// Everything is drawn on the same canvas, so the screenshots carry it all.

import { AIRFIELD, CITY, FIELD, ISLAND_RADIUS, MISSIONS, MS_TO_KT, M_TO_FT, PALETTE, gradeFor } from './config.js';
import { ringGuidance } from './flight.js';
import { terrainHeight } from './terrain.js';

const W = FIELD.width;
const H = FIELD.height;

function fmt(n, digits = 0) {
  return n.toFixed(digits);
}

function compassLabel(deg) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return names[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

export function createHud(ctx, world) {
  const noise = (x, z) => world.noise(x, z);

  function panel(x, y, w, h, alpha = 0.55) {
    ctx.fillStyle = `rgba(10,16,22,${alpha})`;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(159,232,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawCompass(flight) {
    const cx = W / 2;
    const y = 18;
    panel(cx - 190, y, 380, 34, 0.8);
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - 186, y, 372, 34);
    ctx.clip();
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // One tick per 15° of heading, stepped from the absolute heading so
    // the strip is never empty: stepping the offset by 5° from an arbitrary
    // heading can miss every 15° multiple and leave the strip blank.
    const h0 = Math.ceil((flight.heading - 120) / 15) * 15;
    for (let h = h0; h <= flight.heading + 120; h += 15) {
      const norm = ((h % 360) + 360) % 360;
      const sx = cx + (h - flight.heading) * 1.55;
      const major = norm % 45 === 0;
      ctx.strokeStyle = major ? '#eef3f6' : 'rgba(238,243,246,0.45)';
      ctx.beginPath();
      ctx.moveTo(sx, y + (major ? 2 : 6));
      ctx.lineTo(sx, y + 12);
      ctx.stroke();
      if (major) {
        ctx.fillStyle = '#eef3f6';
        ctx.fillText(compassLabel(norm), sx, y + 22);
      }
      // No degree numbers on the strip: names sit 45° apart and a number
      // would land 15° from a name and collide with it. The exact heading
      // is boxed in gold below the strip.
    }
    ctx.restore();
    // The lubber line and the current heading, boxed and lit.
    ctx.fillStyle = PALETTE.gold;
    ctx.beginPath();
    ctx.moveTo(cx - 7, y + 2);
    ctx.lineTo(cx + 7, y + 2);
    ctx.lineTo(cx, y + 10);
    ctx.closePath();
    ctx.fill();
    panel(cx - 30, y + 36, 60, 22, 0.75);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${String(Math.round(flight.heading)).padStart(3, '0')}°`, cx, y + 47);
  }

  function drawTape(x, y, h, value, unit, step, majorStep, formatValue) {
    panel(x, y, 86, h, 0.5);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, 86, h);
    ctx.clip();
    const midY = y + h / 2;
    const pxPerUnit = h / (step * 10);
    const start = Math.floor((value - step * 5) / step) * step;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let v = start; v <= value + step * 5; v += step) {
      if (v < 0) continue;
      const sy = midY - (v - value) * pxPerUnit;
      const major = v % majorStep === 0;
      ctx.strokeStyle = major ? 'rgba(238,243,246,0.8)' : 'rgba(238,243,246,0.3)';
      ctx.beginPath();
      ctx.moveTo(x + (major ? 58 : 66), sy);
      ctx.lineTo(x + 82, sy);
      ctx.stroke();
      if (major) {
        ctx.fillStyle = '#eef3f6';
        ctx.fillText(formatValue(v), x + 6, sy);
      }
    }
    ctx.restore();
    // Current value, boxed.
    panel(x - 4, midY - 15, 94, 30, 0.85);
    ctx.fillStyle = '#fff';
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${formatValue(value)} ${unit}`, x + 43, midY + 1);
  }

  function drawAttitude(flight, x, y, r) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(x, y);
    ctx.rotate((-flight.roll * Math.PI) / 180);
    const pitchPx = (flight.pitch / 45) * r;
    ctx.fillStyle = '#3f8fd2';
    ctx.fillRect(-r, -r - pitchPx, r * 2, r + pitchPx);
    ctx.fillStyle = '#7a5a34';
    ctx.fillRect(-r, -pitchPx, r * 2, r + pitchPx);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    for (let p = -30; p <= 30; p += 10) {
      const py = -pitchPx - (p / 45) * r;
      ctx.beginPath();
      ctx.moveTo(p === 0 ? -r * 0.7 : -r * 0.4, py);
      ctx.lineTo(p === 0 ? r * 0.7 : r * 0.4, py);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    // Fixed wings of the symbol.
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.62, y);
    ctx.lineTo(x - r * 0.18, y);
    ctx.moveTo(x + r * 0.18, y);
    ctx.lineTo(x + r * 0.62, y);
    ctx.stroke();
    ctx.fillStyle = PALETTE.gold;
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawGauge(x, y, r, label, value, max, unit, warnAt) {
    ctx.fillStyle = PALETTE.gaugeFace;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    const frac = Math.max(0, Math.min(1, value / max));
    const start = Math.PI * 0.75;
    const end = Math.PI * 2.25;
    ctx.strokeStyle = 'rgba(238,243,246,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, r - 5, start, end);
    ctx.stroke();
    const warn = warnAt !== undefined && value < warnAt;
    ctx.strokeStyle = warn ? PALETTE.warn : PALETTE.gaugeLit;
    ctx.shadowColor = warn ? PALETTE.warn : PALETTE.gaugeLit;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(x, y, r - 5, start, start + (end - start) * frac);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff';
    ctx.font = `700 ${Math.round(r * 0.42)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fmt(value, 0), x, y + 2);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 ${Math.round(r * 0.24)}px system-ui, sans-serif`;
    ctx.fillText(label, x, y + r * 0.62);
    if (unit) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 ${Math.round(r * 0.2)}px system-ui, sans-serif`;
      ctx.fillText(unit, x, y - r * 0.62);
    }
  }

  function drawCockpitPanel(flight, muted) {
    // Glareshield and the six-pack, drawn over the bottom of the frame.
    const panelH = 168;
    ctx.fillStyle = '#0d1116';
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, H - panelH + 26);
    ctx.quadraticCurveTo(W / 2, H - panelH - 18, W, H - panelH + 26);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#2a323c';
    ctx.lineWidth = 2;
    ctx.stroke();
    const cy = H - 78;
    drawAttitude(flight, W / 2, cy, 52);
    drawGauge(W / 2 - 150, cy, 44, 'AIRSPEED', flight.speed * MS_TO_KT, 220, 'KT');
    drawGauge(W / 2 - 260, cy, 44, 'ALTITUDE', flight.y * M_TO_FT, 6000, 'FT');
    drawGauge(W / 2 + 150, cy, 44, 'HEADING', flight.heading, 360, '°');
    drawGauge(W / 2 + 260, cy, 44, 'V/S', Math.max(-20, Math.min(20, (flight.vspeed * M_TO_FT * 60) / 100)), 20, 'x100');
    // Throttle and fuel, left and right of the six-pack.
    const thrX = 70;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('THR', thrX, cy - 46);
    ctx.fillStyle = '#222b33';
    ctx.fillRect(thrX, cy - 34, 18, 84);
    ctx.fillStyle = flight.throttle > 0.85 ? PALETTE.warn : PALETTE.gaugeLit;
    const thrH = 84 * flight.throttle;
    ctx.fillRect(thrX, cy + 50 - thrH, 18, thrH);
    ctx.fillText('FUEL', thrX + 34, cy - 46);
    ctx.fillStyle = '#222b33';
    ctx.fillRect(thrX + 34, cy - 34, 18, 84);
    ctx.fillStyle = flight.fuel < 0.15 ? PALETTE.warn : PALETTE.good;
    ctx.fillRect(thrX + 34, cy + 50 - 84 * flight.fuel, 18, 84 * flight.fuel);
    ctx.fillStyle = '#eef3f6';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(`${Math.round(flight.fuel * 100)}%`, thrX + 34, cy + 62);
    // Stick position, bottom right.
    ctx.fillStyle = '#222b33';
    ctx.beginPath();
    ctx.arc(W - 84, cy, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.gaugeLit;
    ctx.beginPath();
    ctx.arc(W - 84 + (flight.roll / 78) * 22, cy - (flight.pitch / 38) * 22, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STICK', W - 84, cy + 48);
    // The nose, peeking over the glareshield.
    ctx.fillStyle = '#e8eef0';
    ctx.beginPath();
    ctx.moveTo(W / 2 - 26, H - panelH + 8);
    ctx.quadraticCurveTo(W / 2, H - panelH - 26, W / 2 + 26, H - panelH + 8);
    ctx.lineTo(W / 2 + 14, H - panelH + 26);
    ctx.lineTo(W / 2 - 14, H - panelH + 26);
    ctx.closePath();
    ctx.fill();
    if (muted) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('MUTED', W - 16, H - panelH - 10);
    }
  }

  function drawMissionPanel(flight) {
    const m = flight.mission;
    const x = W - 368;
    const y = 62;
    panel(x, y, 252, 108, 0.7);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(m.name, x + 14, y + 18);
    ctx.fillStyle = '#eef3f6';
    ctx.font = '600 14px system-ui, sans-serif';
    const mins = Math.floor(flight.time / 60);
    const secs = Math.floor(flight.time % 60);
    ctx.fillText(`SCORE  ${flight.score}`, x + 14, y + 44);
    ctx.fillText(`TIME  ${mins}:${String(secs).padStart(2, '0')}`, x + 14, y + 66);
    if (m.rings.length > 0) {
      ctx.fillText(`RINGS  ${flight.ringsPassed}/${m.rings.length}`, x + 14, y + 88);
    } else {
      ctx.fillText('LAND ON RUNWAY 09', x + 14, y + 88);
    }
    const guide = ringGuidance(flight);
    if (guide && !flight.finished) {
      const gy = y + 122;
      panel(x, gy, 252, 40, 0.55);
      const arrow = guide.rel > 45 ? '↱' : guide.rel < -45 ? '↰' : guide.rel > 12 ? '→' : guide.rel < -12 ? '←' : '↑';
      ctx.fillStyle = PALETTE.ringNext;
      ctx.font = '700 20px system-ui, sans-serif';
      ctx.fillText(arrow, x + 18, gy + 20);
      ctx.fillStyle = '#eef3f6';
      ctx.font = '600 14px system-ui, sans-serif';
      ctx.fillText(`NEXT RING  ${Math.round(guide.dist)} m`, x + 52, gy + 20);
    }
  }

  function drawMinimap(flight) {
    const size = 148;
    const x = W - size - 16;
    const y = H - size - 16;
    const scale = size / (ISLAND_RADIUS * 2.5);
    panel(x - 6, y - 6, size + 12, size + 12, 0.5);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, size, size);
    ctx.clip();
    ctx.fillStyle = '#1d5f8a';
    ctx.fillRect(x, y, size, size);
    const cx = x + size / 2;
    const cy = y + size / 2;
    // Island silhouette.
    ctx.fillStyle = '#4d7a3f';
    ctx.beginPath();
    ctx.arc(cx, cy, ISLAND_RADIUS * scale, 0, Math.PI * 2);
    ctx.fill();
    // Runway.
    ctx.fillStyle = '#d8d8d0';
    ctx.fillRect(cx + (AIRFIELD.x - AIRFIELD.runwayLength / 2) * scale, cy + (AIRFIELD.z - 4) * scale, AIRFIELD.runwayLength * scale, 8 * scale);
    // City dot.
    ctx.fillStyle = '#c8ccd0';
    ctx.fillRect(cx + (CITY.x - 40) * scale, cy + (CITY.z - 40) * scale, 80 * scale, 80 * scale);
    // Rings: passed grey, next gold.
    flight.mission.rings.forEach((ring, i) => {
      ctx.fillStyle = i < flight.ringIndex ? '#8b93a3' : i === flight.ringIndex ? PALETTE.gold : '#19c2d8';
      ctx.beginPath();
      ctx.arc(cx + ring.x * scale, cy + ring.z * scale, i === flight.ringIndex ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    });
    // The aircraft, rotated to its heading.
    ctx.save();
    ctx.translate(cx + flight.x * scale, cy + flight.z * scale);
    ctx.rotate((flight.heading * Math.PI) / 180);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  function drawMessages(flight) {
    const now = flight.time;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    flight.messages.forEach((msg, i) => {
      const age = now - msg.at;
      if (age > 4) return;
      const alpha = age > 3 ? 4 - age : 1;
      const y = 96 + i * 26;
      ctx.globalAlpha = alpha;
      ctx.font = '700 17px system-ui, sans-serif';
      ctx.fillStyle = msg.kind === 'warn' ? PALETTE.warn : msg.kind === 'good' ? PALETTE.good : '#fff';
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 4;
      ctx.strokeText(msg.text, W / 2, y);
      ctx.fillText(msg.text, W / 2, y);
      ctx.globalAlpha = 1;
    });
  }

  function drawWarnings(flight) {
    if (flight.stalled && !flight.crashed) {
      const blink = Math.floor(flight.time * 4) % 2 === 0;
      if (blink) {
        ctx.fillStyle = PALETTE.warn;
        ctx.font = '800 30px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('⚠ STALL — NOSE DOWN ⚠', W / 2, 150);
      }
    }
    if (flight.fuel < 0.12 && flight.fuel > 0 && !flight.crashed) {
      ctx.fillStyle = PALETTE.warn;
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('LOW FUEL', W / 2, 176);
    }
  }

  function drawHud(flight, view) {
    const kt = flight.speed * MS_TO_KT;
    const ft = flight.y * M_TO_FT;
    drawCompass(flight);
    drawTape(16, 120, 300, kt, 'KT', 10, 50, (v) => String(Math.round(v)));
    drawTape(W - 102, 120, 300, ft, 'FT', 100, 500, (v) => String(Math.round(v)));
    // Ground height under the aircraft, for the landing callouts.
    const ground = terrainHeight(flight.x, flight.z, noise);
    const agl = Math.max(0, flight.y - ground);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#eef3f6';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText(`AGL ${Math.round(agl * M_TO_FT)} FT`, W - 118, 440);
    ctx.fillText(`G ${flight.gLoad.toFixed(1)}`, W - 118, 462);
    if (view.camera === 'cockpit') {
      drawCockpitPanel(flight, view.muted);
    } else {
      drawAttitude(flight, W / 2, H - 84, 46);
      // Throttle + fuel, bottom left.
      panel(16, H - 96, 190, 80, 0.55);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('THR', 30, H - 76);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#eef3f6';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.fillText(`${Math.round(flight.throttle * 100)}%`, 192, H - 76);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#222b33';
      ctx.fillRect(30, H - 66, 162, 12);
      ctx.fillStyle = flight.throttle > 0.85 ? PALETTE.warn : PALETTE.gaugeLit;
      ctx.fillRect(30, H - 66, 162 * flight.throttle, 12);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText('FUEL', 30, H - 40);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#eef3f6';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.fillText(`${Math.round(flight.fuel * 100)}%`, 192, H - 40);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#222b33';
      ctx.fillRect(30, H - 30, 162, 12);
      ctx.fillStyle = flight.fuel < 0.15 ? PALETTE.warn : PALETTE.good;
      ctx.fillRect(30, H - 30, 162 * flight.fuel, 12);
      drawMinimap(flight);
    }
    drawMissionPanel(flight);
    drawMessages(flight);
    drawWarnings(flight);
    // Controls hint, faint, bottom centre.
    ctx.fillStyle = 'rgba(238,243,246,0.6)';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('↑↓ pitch · ←→ roll · SHIFT/CTRL throttle · mouse: hold + steer · C camera · P pause', W / 2, H - 12);
  }

  function drawTitle(view, best) {
    ctx.fillStyle = 'rgba(8,14,20,0.42)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = '800 64px system-ui, sans-serif';
    ctx.fillText('RIDGE RUNNER', W / 2, 128);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillText('MERPATI ISLAND · RING RUN · CANYON SLALOM · PRECISION LANDING', W / 2, 168);
    ctx.fillStyle = '#eef3f6';
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.fillText('Fly Merpati-9 over a living island. Thread the rings, mind your fuel,', W / 2, 208);
    ctx.fillText('and put her down gently on runway 09.', W / 2, 232);
    // Mission cards.
    MISSIONS.forEach((m, i) => {
      const x = 190 + i * 310;
      const y = 280;
      const selected = view.selected === i;
      panel(x, y, 280, 190, selected ? 0.85 : 0.6);
      if (selected) {
        ctx.strokeStyle = PALETTE.gold;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(x, y, 280, 190, 8);
        ctx.stroke();
      }
      ctx.fillStyle = PALETTE.gold;
      ctx.font = '800 22px system-ui, sans-serif';
      ctx.fillText(m.name, x + 140, y + 36);
      ctx.fillStyle = '#eef3f6';
      ctx.font = '600 14px system-ui, sans-serif';
      ctx.fillText(m.tag, x + 140, y + 62);
      ctx.fillStyle = '#c8d4dc';
      ctx.font = '500 13px system-ui, sans-serif';
      const words = m.brief.split(' ');
      let line = '';
      let ly = y + 90;
      for (const word of words) {
        if ((line + ' ' + word).length > 38) {
          ctx.fillText(line, x + 140, ly);
          line = word;
          ly += 18;
        } else {
          line = line ? line + ' ' + word : word;
        }
      }
      ctx.fillText(line, x + 140, ly);
      ctx.fillStyle = PALETTE.gaugeLit;
      ctx.font = '700 14px system-ui, sans-serif';
      const b = best[m.id] ?? 0;
      ctx.fillText(b > 0 ? `BEST ${b}` : 'NOT FLOWN YET', x + 140, y + 162);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillText(`press ${m.key}`, x + 140, y + 182);
    });
    ctx.fillStyle = '#fff';
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillText('CLICK A MISSION OR PRESS 1 / 2 / 3 — THEN SPACE TO FLY', W / 2, 520);
    ctx.fillStyle = '#c8d4dc';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText('Keyboard: arrows / WASD to fly · Shift throttle up · Ctrl throttle down · F flaps · B brake', W / 2, 556);
    ctx.fillText('Mouse: hold the left button and steer · C toggles cockpit / chase · P pauses · R restarts', W / 2, 580);
    ctx.fillText('WebAudio engine hum, synthesised live — no audio files, no network.', W / 2, 604);
  }

  function drawPaused(flight) {
    ctx.fillStyle = 'rgba(8,14,20,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = '800 44px system-ui, sans-serif';
    ctx.fillText('PAUSED', W / 2, H / 2 - 30);
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.fillText('P / Esc to resume · R to restart · 1 / 2 / 3 to change mission', W / 2, H / 2 + 12);
    ctx.fillText(`${flight.mission.name} · score ${flight.score} · ${flight.ringsPassed}/${flight.mission.rings.length} rings`, W / 2, H / 2 + 44);
  }

  function drawOver(flight, best, isBest) {
    ctx.fillStyle = 'rgba(8,14,20,0.62)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    const title = flight.crashed ? 'SORTIE LOST' : flight.finished ? 'SORTIE COMPLETE' : 'FLIGHT OVER';
    ctx.fillStyle = flight.crashed ? PALETTE.warn : PALETTE.good;
    ctx.font = '800 52px system-ui, sans-serif';
    ctx.fillText(title, W / 2, 150);
    if (flight.crashed) {
      ctx.fillStyle = '#fff';
      ctx.font = '600 19px system-ui, sans-serif';
      ctx.fillText(flight.crashReason ?? 'The island wins this one.', W / 2, 188);
    }
    if (flight.landing) {
      ctx.fillStyle = '#fff';
      ctx.font = '600 19px system-ui, sans-serif';
      ctx.fillText(flight.landing.label, W / 2, 188);
    }
    // Score breakdown.
    const mins = Math.floor(flight.time / 60);
    const secs = Math.floor(flight.time % 60);
    const rows = [
      ['MISSION', flight.mission.name],
      ['RINGS', `${flight.ringsPassed}/${flight.mission.rings.length}`],
      ['TIME', `${mins}:${String(secs).padStart(2, '0')}  (par ${Math.floor(flight.mission.parSeconds / 60)}:${String(flight.mission.parSeconds % 60).padStart(2, '0')})`],
      ['FUEL LEFT', `${Math.round(flight.fuel * 100)}%`],
      ['DAMAGE', `${Math.round(flight.damage)}%`],
      ['SCORE', String(flight.score)],
      ['GRADE', gradeFor(flight.score)],
      ['BEST', String(best)],
    ];
    panel(W / 2 - 260, 220, 520, rows.length * 34 + 24, 0.7);
    ctx.font = '600 17px system-ui, sans-serif';
    rows.forEach((row, i) => {
      const y = 220 + 30 + i * 34;
      ctx.fillStyle = PALETTE.muted;
      ctx.textAlign = 'left';
      ctx.fillText(row[0], W / 2 - 238, y);
      ctx.fillStyle = row[0] === 'GRADE' ? PALETTE.gold : '#fff';
      ctx.font = row[0] === 'GRADE' ? '800 20px system-ui, sans-serif' : '600 17px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(row[1], W / 2 + 238, y);
      ctx.font = '600 17px system-ui, sans-serif';
    });
    if (isBest) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = '800 20px system-ui, sans-serif';
      ctx.fillText('★ NEW BEST ★', W / 2, 220 + rows.length * 34 + 56);
    }
    ctx.fillStyle = '#fff';
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillText('SPACE / CLICK — fly again · 1 / 2 / 3 — another mission', W / 2, H - 56);
  }

  return { drawHud, drawTitle, drawPaused, drawOver, drawCompass };
}

// Aether Courier — fly the valley mail in a cream-and-red prop plane.
// Three sorties: thread the morning rings, drop crates on the striped
// targets, then beat the storm home to runway 36. Fuel, hull, stall and
// crosswind turn every sortie into decisions; clean flying builds a combo.

import { MISSIONS, buildScenery, terrainHeight, WORLD } from './world.js';
import { newPlane, stepPlane, knots, clamp, wrapAngle } from './flight.js';
import { makeInput } from './input.js';
import { makeAudio } from './audio.js';
import {
  makeCamera, drawSky, drawTerrain, drawScenery, drawRings, drawDropTargets,
  drawCrates, drawParticles, drawPlane, drawHud, roundRect, formatTime,
} from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const input = makeInput(canvas);
const audio = makeAudio();
const scenery = buildScenery();
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

const game = {
  screen: 'title', missionIndex: 0, mission: MISSIONS[0],
  plane: newPlane(), nextIndex: 0, score: 0, combo: 0, bestCombo: 0,
  timeLeft: MISSIONS[0].time, crates: [], particles: [], crateCooldown: 0,
  message: '', messageUntil: 0, stalled: false, result: null, totalScore: 0,
  objectiveText: '', target: null, elapsed: 0, alarmAt: 0,
};

function startMission(index, keepScore = false) {
  game.missionIndex = index;
  game.mission = MISSIONS[index];
  game.plane = newPlane();
  game.plane.fuel = game.mission.fuel;
  if (index === 1) { game.plane.x = -300; game.plane.z = -1150; game.plane.y = 230; }
  if (index === 2) { game.plane.x = 150; game.plane.z = 1650; game.plane.y = 300; game.plane.heading = Math.PI; }
  game.nextIndex = 0;
  game.combo = 0;
  game.timeLeft = game.mission.time;
  game.crates = []; game.particles = [];
  game.message = ''; game.result = null;
  if (!keepScore) { game.score = 0; game.totalScore = 0; }
  updateObjective();
}

function updateObjective() {
  const m = game.mission;
  if (game.nextIndex < m.rings.length) {
    game.target = m.rings[game.nextIndex];
    game.objectiveText = `Ring ${game.nextIndex + 1} of ${m.rings.length} — fly through the brass ring`;
  } else if (game.nextIndex < m.rings.length + m.drops.length) {
    const d = m.drops[game.nextIndex - m.rings.length];
    game.target = { x: d.x, z: d.z, y: terrainHeight(d.x, d.z) + 40 };
    game.objectiveText = `Crate ${game.nextIndex - m.rings.length + 1} of ${m.drops.length} — drop on ${d.label} (Space)`;
  } else if (m.land) {
    game.target = { x: WORLD.runway.x, z: WORLD.runway.z, y: terrainHeight(WORLD.runway.x, WORLD.runway.z) + 30 };
    game.objectiveText = 'Land on runway 36 — gentle, centred, under 68 kt';
  } else {
    game.target = null;
    game.objectiveText = 'Sortie complete';
  }
}

function burst(screenX, screenY, colour, count = 26) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 190;
    game.particles.push({
      x: screenX, y: screenY, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
      r: 2 + Math.random() * 3.4, life: 0.9, maxLife: 0.9, colour,
    });
  }
}

function say(text, seconds = 3.2) {
  game.message = text;
  game.messageUntil = game.elapsed + seconds;
  statusLine.textContent = text;
}

function finishMission(won, headline, detail) {
  const timeBonus = won ? Math.round(game.timeLeft) * 6 : 0;
  const fuelBonus = won ? Math.round(game.plane.fuel) * 4 : 0;
  const hullBonus = won ? Math.round(game.plane.hull) * 3 : 0;
  if (won) game.score += timeBonus + fuelBonus + hullBonus;
  game.result = { won, headline, detail, timeBonus, fuelBonus, hullBonus };
  game.screen = 'result';
  if (won) audio.fanfare();
}

function checkObjectives(cam) {
  const p = game.plane, m = game.mission;
  if (game.nextIndex < m.rings.length) {
    const ring = m.rings[game.nextIndex];
    const dist = Math.hypot(p.x - ring.x, p.y - ring.y, p.z - ring.z);
    if (dist < 36) {
      const centre = clamp(1 - dist / 36, 0, 1);
      game.combo = centre > 0.45 ? game.combo + 1 : 0;
      game.bestCombo = Math.max(game.bestCombo, game.combo);
      const points = Math.round((220 + centre * 330) * (1 + game.combo * 0.25));
      game.score += points;
      const at = cam.project(ring.x, ring.y, ring.z);
      if (at) burst(at.x, at.y, centre > 0.45 ? '#ffcf4d' : '#a8ecff');
      audio.ring(game.combo);
      say(centre > 0.72 ? `Dead centre! +${points}` : centre > 0.45 ? `Clean ring +${points}` : `Through — clip the centre for combo +${points}`);
      game.nextIndex++;
      updateObjective();
      if (!game.target) finishMission(true, 'The rings are yours', 'Every brass ring threaded before the mist burned off.');
    }
  }
  // crates fall with a parachute, drifting with the wind
  for (const crate of game.crates) {
    if (crate.landed) continue;
    crate.vy = Math.max(crate.vy - 9 * 0.016, -11);
    crate.y += crate.vy * 0.016;
    crate.x += (crate.vx + game.mission.wind * 0.8) * 0.016;
    crate.z += crate.vz * 0.016;
    crate.vx *= 0.985; crate.vz *= 0.985;
    const ground = terrainHeight(crate.x, crate.z) + 1;
    if (crate.y <= ground) {
      crate.y = ground; crate.landed = true;
      const dropIndex = game.nextIndex - m.rings.length;
      const target = m.drops[dropIndex];
      if (target) {
        const off = Math.hypot(crate.x - target.x, crate.z - target.z);
        if (off < 82) {
          const points = Math.round(520 - off * 4.4);
          game.combo++; game.score += points;
          audio.thump(true);
          say(off < 28 ? `Bullseye at ${target.label}! +${points}` : `Delivered to ${target.label} +${points}`);
          game.nextIndex++;
          updateObjective();
          if (!game.target) finishMission(true, 'Mail delivered', 'Every crate down, every village reading its letters by lunch.');
        } else {
          game.combo = 0; audio.thump(false);
          say(`Missed ${target.label} by ${Math.round(off)} m — line up lower and slower`);
        }
      }
    }
  }
  game.crates = game.crates.filter((c) => !c.landed || game.elapsed - c.born < 14);
}

function dropCrate() {
  const m = game.mission;
  const dropIndex = game.nextIndex - m.rings.length;
  if (dropIndex < 0 || dropIndex >= m.drops.length || game.crateCooldown > 0) return;
  const p = game.plane;
  game.crates.push({
    x: p.x, y: p.y - 4, z: p.z,
    vx: Math.sin(p.heading) * p.speed * 0.72, vz: Math.cos(p.heading) * p.speed * 0.72,
    vy: -2, landed: false, born: game.elapsed,
  });
  game.crateCooldown = 1.6;
  audio.drop();
  say('Crate away!');
}

function autopilot() {
  const p = game.plane, t = game.target;
  if (!t) return { pitch: 0, roll: 0, throttleDelta: 0, brake: false };
  const bearing = Math.atan2(t.x - p.x, t.z - p.z);
  const rel = wrapAngle(bearing - p.heading);
  const wantY = t.y ?? 200;
  return {
    pitch: clamp((wantY - p.y) / 140, -0.55, 0.55),
    roll: clamp(rel * 1.4, -0.7, 0.7),
    throttleDelta: shotMode ? 0 : clamp((0.64 - p.throttle) * 2, -0.4, 0.4),
    brake: false,
  };
}

function setupShot() {
  if (shotMode === 'cover' || shotMode === 'rings') {
    startMission(0);
    Object.assign(game.plane, { x: -70, y: 168, z: -1180, heading: 0.14, roll: 0.3, pitch: 0.04, speed: 43, throttle: 0.66 });
    game.score = 1240; game.combo = 2; game.timeLeft = 112;
  } else if (shotMode === 'mail') {
    startMission(1);
    Object.assign(game.plane, { x: -760, y: 198, z: -210, heading: -0.58, roll: -0.22, pitch: -0.03, speed: 38, throttle: 0.52 });
    game.score = 860; game.combo = 1; game.timeLeft = 164;
    game.crates.push({ x: -1010, y: 118, z: 215, vx: -5, vz: 12, vy: -9, landed: false, born: 0 });
  } else if (shotMode === 'landing') {
    startMission(2);
    game.nextIndex = game.mission.rings.length;
    Object.assign(game.plane, { x: 38, y: 112, z: -2320, heading: 0.02, roll: 0.1, pitch: -0.05, speed: 34, throttle: 0.3, fuel: 41, hull: 88 });
    game.score = 2130; game.combo = 3; game.timeLeft = 74;
    updateObjective();
  } else if (shotMode === 'title') {
    startMission(0);
    Object.assign(game.plane, { x: -260, y: 215, z: -620, heading: -0.4, roll: -0.35, pitch: 0.05, speed: 50 });
    game.screen = 'title';
    return;
  } else return;
  game.screen = 'fly';
  say(shotMode === 'landing' ? 'Runway 36 ahead — ease her down'
    : shotMode === 'mail' ? 'Crate away — watch her drift' : 'Dead centre! +550', 9999);
}

function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resize);
resize();
setupShot();

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  game.elapsed += dt;
  const w = canvas.width, h = canvas.height;
  const plane = game.plane;

  if (input.lastKey === 'KeyM') { audio.toggleMute(); input.lastKey = null; }
  if (game.screen === 'title' && (input.anyPressed || input.clicked)) {
    audio.start(); game.screen = 'brief'; input.anyPressed = false; input.clicked = false;
  } else if (game.screen === 'brief' && (input.anyPressed || input.clicked)) {
    audio.start(); startMission(game.missionIndex, game.missionIndex > 0);
    game.screen = 'fly'; input.anyPressed = false; input.clicked = false;
  } else if (game.screen === 'result' && (input.anyPressed || input.clicked)) {
    input.anyPressed = false; input.clicked = false;
    if (game.result.won && game.missionIndex < MISSIONS.length - 1) {
      game.totalScore += game.score; game.score = 0;
      game.missionIndex++; game.mission = MISSIONS[game.missionIndex];
      game.screen = 'brief';
    } else if (game.result.won) {
      game.totalScore += game.score; game.screen = 'campaign';
    } else {
      game.screen = 'brief';
    }
  } else if (game.screen === 'campaign' && (input.anyPressed || input.clicked)) {
    input.anyPressed = false; input.clicked = false;
    game.missionIndex = 0; game.mission = MISSIONS[0]; game.totalScore = 0; game.score = 0;
    game.screen = 'title';
  }
  if (input.lastKey === 'KeyP' && game.screen === 'fly') { game.screen = 'paused'; input.lastKey = null; }
  else if (input.lastKey === 'KeyP' && game.screen === 'paused') { game.screen = 'fly'; input.lastKey = null; }

  const controls = shotMode && game.screen === 'fly' ? autopilot() : input.controls();
  if (game.screen === 'fly' || game.screen === 'title' || game.screen === 'brief') {
    const flyControls = game.screen === 'fly' ? controls : autopilot();
    const { event, stalled } = stepPlane(plane, flyControls, dt, game.mission.wind, game.elapsed);
    game.stalled = stalled;
    if (game.screen === 'fly') {
      game.timeLeft -= dt;
      game.crateCooldown = Math.max(0, game.crateCooldown - dt);
      if (input.dropPressed || input.clicked) { dropCrate(); }
      if (stalled && game.elapsed > game.alarmAt) { audio.alarm(); game.alarmAt = game.elapsed + 0.9; }
      if (event?.type === 'crash') {
        plane.hull = Math.max(0, plane.hull - 55);
        plane.shake = 1.6;
        finishMission(false, 'She went in hard', `Touchdown at ${Math.round(event.sink * 3.28)} ft/s sink. The valley keeps the mail; you keep the lesson.`);
      } else if (event?.type === 'hard') {
        say(`Hard arrival — hull ${Math.round(plane.hull)}`);
        if (plane.hull <= 0) finishMission(false, 'The hull gave up', 'Too many hard arrivals. She will fly again after a week of rivets.');
      } else if (event?.type === 'touchdown' && game.mission.land && game.nextIndex >= game.mission.rings.length) {
        if (event.onRunway && knots(plane) < 68) {
          game.score += 700;
          finishMission(true, 'Home before the storm', `A greased landing on runway 36 at ${Math.round(knots(plane))} knots. Tea is on.`);
        } else if (event.onRunway) {
          say(`Too fast — ${Math.round(knots(plane))} kt. Go around and bleed speed`);
        } else {
          say('That is a field, not the runway — climb away and line up on 36');
        }
      }
      if (game.timeLeft <= 0 && game.screen === 'fly') {
        finishMission(false, 'Out of daylight', 'The mist came down and the sortie was called off.');
      }
      if (plane.fuel <= 0 && plane.onGround && plane.speed < 4 && game.screen === 'fly') {
        finishMission(false, 'Out of fuel', 'She rolled to a stop in a field of buttercups. Throttle discipline next time.');
      }
    }
  }
  input.dropPressed = false; input.clicked = false;
  if (game.message && game.elapsed > game.messageUntil) game.message = '';
  audio.engine(game.screen === 'fly' ? plane.throttle : 0.35, plane.speed);

  const cam = makeCamera(plane, w, h);
  if (game.screen === 'fly') checkObjectives(cam);
  for (const pt of game.particles) {
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 130 * dt; pt.life -= dt;
  }
  game.particles = game.particles.filter((pt) => pt.life > 0);

  drawSky(ctx, cam, plane, game.elapsed);
  drawTerrain(ctx, cam, plane);
  drawDropTargets(ctx, cam, game.mission, Math.max(0, game.nextIndex - game.mission.rings.length), game.elapsed);
  drawScenery(ctx, cam, plane, scenery, game.elapsed);
  drawRings(ctx, cam, game.mission, game.nextIndex, game.elapsed);
  drawCrates(ctx, cam, game.crates);
  drawPlane(ctx, cam, plane, game.elapsed, controls);
  drawParticles(ctx, game.particles);

  if (game.screen === 'fly' || game.screen === 'paused') {
    drawHud(ctx, cam, plane, game);
    if (game.screen === 'paused') overlayCard(w, h, 'Paused', ['The valley waits.', 'Press P to fly on · M mutes the engine']);
  } else if (game.screen === 'title') drawTitle(w, h);
  else if (game.screen === 'brief') drawBrief(w, h);
  else if (game.screen === 'result') drawResult(w, h);
  else if (game.screen === 'campaign') drawCampaign(w, h);
}
requestAnimationFrame(frame);

function overlayCard(w, h, title, lines) {
  ctx.fillStyle = 'rgba(16,26,46,0.55)';
  ctx.fillRect(0, 0, w, h);
  const cw = Math.min(620, w * 0.86), ch = 150 + lines.length * 30;
  const x = w / 2 - cw / 2, y = h / 2 - ch / 2;
  ctx.fillStyle = 'rgba(20,32,54,0.92)';
  roundRect(ctx, x, y, cw, ch, 20); ctx.fill();
  ctx.strokeStyle = 'rgba(255,220,150,0.5)'; ctx.lineWidth = 1.6;
  roundRect(ctx, x, y, cw, ch, 20); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9a8'; ctx.font = '800 34px Georgia, serif';
  ctx.fillText(title, w / 2, y + 58);
  ctx.fillStyle = '#f4ecd8'; ctx.font = '600 16.5px system-ui, sans-serif';
  lines.forEach((line, i) => ctx.fillText(line, w / 2, y + 98 + i * 30));
}

function drawTitle(w, h) {
  ctx.fillStyle = 'rgba(16,26,46,0.34)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = `800 ${Math.min(76, w * 0.085)}px Georgia, serif`;
  ctx.shadowColor = 'rgba(20,30,60,0.65)'; ctx.shadowBlur = 18;
  ctx.fillText('AETHER COURIER', w / 2, h * 0.2);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fff6dd'; ctx.font = '600 19px system-ui, sans-serif';
  ctx.fillText('Fly the valley mail: rings at dawn, crates by noon, home before the storm.', w / 2, h * 0.2 + 42);
  const cards = [
    ['1 · THE MORNING RINGS', 'Thread 8 brass rings'],
    ['2 · MAIL FOR THE VALLEY', 'Drop 4 crates on target'],
    ['3 · HOME BEFORE THE STORM', 'Crosswind, then runway 36'],
  ];
  const cw = Math.min(270, w * 0.28), gap = 18, total = cw * 3 + gap * 2;
  cards.forEach(([head, sub], i) => {
    const x = w / 2 - total / 2 + i * (cw + gap), y = h * 0.72;
    ctx.fillStyle = 'rgba(20,32,54,0.88)';
    roundRect(ctx, x, y, cw, 84, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,150,0.55)'; ctx.lineWidth = 1.4;
    roundRect(ctx, x, y, cw, 84, 14); ctx.stroke();
    ctx.fillStyle = '#ffcf4d'; ctx.font = '800 14.5px system-ui, sans-serif';
    ctx.fillText(head, x + cw / 2, y + 34);
    ctx.fillStyle = '#f4ecd8'; ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText(sub, x + cw / 2, y + 58);
  });
  ctx.fillStyle = '#fff6dd'; ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillText('Press any key or click to take off', w / 2, h * 0.72 + 128);
  ctx.fillStyle = 'rgba(244,236,216,0.85)'; ctx.font = '600 13.5px system-ui, sans-serif';
  ctx.fillText('Arrows / WASD or mouse steer · Shift/Ctrl throttle · Space drops cargo · B brakes · P pauses', w / 2, h * 0.72 + 154);
}

function drawBrief(w, h) {
  const m = game.mission;
  overlayCard(w, h, m.name, [
    m.brief,
    `Daylight ${formatTime(m.time)} · Fuel ${m.fuel} · ${m.wind > 4 ? 'Storm crosswind gusting' : m.wind > 0 ? 'Light valley wind' : 'Calm dawn air'}`,
    'Arrows/WASD or mouse steer · Shift/Ctrl throttle · Space drops · B brakes',
    'Press any key or click to fly',
  ]);
}

function drawResult(w, h) {
  const r = game.result;
  const lines = [r.detail];
  if (r.won) lines.push(`Time bonus +${r.timeBonus} · Fuel bonus +${r.fuelBonus} · Hull bonus +${r.hullBonus}`);
  lines.push(`Sortie score ${game.score} · Best combo ×${Math.max(1, game.bestCombo)}`);
  lines.push(r.won && game.missionIndex < MISSIONS.length - 1 ? 'Press any key for the next sortie' : r.won ? 'Press any key to finish the day' : 'Press any key to fly it again');
  overlayCard(w, h, r.headline, lines);
}

function drawCampaign(w, h) {
  const rank = game.totalScore > 5200 ? 'Postmaster of the Valley' : game.totalScore > 3800 ? 'Senior Courier' : 'Valley Courier';
  overlayCard(w, h, 'The day is delivered', [
    `Total score ${game.totalScore}`,
    `Rank: ${rank}`,
    'Rings at dawn, mail by noon, home before the storm.',
    'Press any key to fly the day again',
  ]);
}

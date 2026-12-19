// Chase-camera renderer: a perspective valley of patchwork fields, a river,
// a village and a coast, drawn on plain canvas. The aeroplane sits in frame
// with her instruments lit around her — compass strip, speed and altitude
// tapes, artificial horizon, throttle, fuel, hull and a radar scope.

import { terrainHeight, riverCentreX, fieldColour, WORLD } from './world.js';
import { knots, feet, headingDegrees, clamp } from './flight.js';

export function makeCamera(plane, w, h) {
  const f = h * 1.05;
  const horizon = h * 0.44 + plane.pitch * h * 0.55;
  const sinH = Math.sin(plane.heading), cosH = Math.cos(plane.heading);
  const rollCos = Math.cos(-plane.roll * 0.55), rollSin = Math.sin(-plane.roll * 0.55);
  return {
    w, h, f, horizon,
    project(x, y, z) {
      const dx = x - plane.x, dz = z - plane.z;
      const forward = dx * sinH + dz * cosH;
      if (forward < 6) return null;
      const right = dx * cosH - dz * sinH;
      let sx = w / 2 + (right / forward) * f;
      let sy = horizon - ((y - plane.y) / forward) * f;
      const ox = sx - w / 2, oy = sy - h / 2;
      sx = w / 2 + ox * rollCos - oy * rollSin;
      sy = h / 2 + ox * rollSin + oy * rollCos;
      return { x: sx, y: sy, forward, scale: f / forward };
    },
  };
}

export function drawSky(ctx, cam, plane, time) {
  const { w, h } = cam;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#2e5aa8'); grad.addColorStop(0.42, '#7fb2dd');
  grad.addColorStop(0.62, '#f6d9a0'); grad.addColorStop(1, '#f2b879');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  // low sun, fixed over the western hills
  const sun = cam.project(plane.x - 2600, plane.y + 420, plane.z + 5200);
  if (sun) {
    const glow = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, h * 0.34);
    glow.addColorStop(0, 'rgba(255,244,200,0.95)'); glow.addColorStop(0.18, 'rgba(255,214,140,0.55)');
    glow.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fff3cf';
    ctx.beginPath(); ctx.arc(sun.x, sun.y, h * 0.035, 0, Math.PI * 2); ctx.fill();
  }
  drawMountainBand(ctx, cam, plane, 0.055, '#5d7ba6', 150);
  drawMountainBand(ctx, cam, plane, 0.1, '#48648c', 95);
  drawClouds(ctx, cam, plane, time);
}

function drawMountainBand(ctx, cam, plane, lift, colour, amp) {
  const { w, h } = cam;
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(0, cam.horizon + h * lift);
  for (let sx = 0; sx <= w; sx += 26) {
    const a = plane.heading + (sx / w - 0.5) * 1.7;
    const ridge = Math.abs(Math.sin(a * 7.3)) * 0.65 + Math.abs(Math.sin(a * 17.7 + 2)) * 0.35;
    ctx.lineTo(sx, cam.horizon + h * lift - ridge * amp * (h / 800));
  }
  ctx.lineTo(w, cam.horizon + h * lift + 4); ctx.lineTo(0, cam.horizon + h * lift + 4);
  ctx.closePath(); ctx.fill();
}

const CLOUDS = Array.from({ length: 42 }, (_, i) => ({
  x: Math.sin(i * 37.7) * 2600, z: Math.cos(i * 53.3) * 2600,
  y: 330 + (i % 7) * 46, s: 90 + (i % 5) * 55,
}));
function drawClouds(ctx, cam, plane, time) {
  for (const c of CLOUDS) {
    let x = c.x + time * 3, z = c.z;
    x = plane.x + wrap(x - plane.x, 5200); z = plane.z + wrap(z - plane.z, 5200);
    const p = cam.project(x, c.y, z);
    if (!p || p.forward > 4200) continue;
    const s = c.s * p.scale * 0.55;
    if (s < 3) continue;
    ctx.fillStyle = 'rgba(255,252,246,0.88)';
    for (const [ox, oy, r] of [[0, 0, 1], [-0.8, 0.16, 0.66], [0.85, 0.14, 0.72], [0.2, -0.3, 0.6]]) {
      ctx.beginPath(); ctx.ellipse(p.x + ox * s, p.y + oy * s * 0.5, s * r, s * r * 0.42, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(214,226,240,0.5)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + s * 0.3, s * 0.95, s * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  }
}
function wrap(v, span) { return ((v + span / 2) % span + span) % span - span / 2; }

export function drawTerrain(ctx, cam, plane) {
  const step = 150, range = 2100;
  const gx = Math.round(plane.x / step) * step, gz = Math.round(plane.z / step) * step;
  const cells = [];
  for (let x = gx - range; x < gx + range; x += step) {
    for (let z = gz - range; z < gz + range; z += step) {
      const cx = x + step / 2, cz = z + step / 2;
      const dx = cx - plane.x, dz = cz - plane.z;
      const forward = dx * Math.sin(plane.heading) + dz * Math.cos(plane.heading);
      if (forward < -step) continue;
      cells.push({ x, z, forward });
    }
  }
  cells.sort((a, b) => b.forward - a.forward);
  for (const cell of cells) {
    const corners = [[0, 0], [step, 0], [step, step], [0, step]].map(([ox, oz]) => {
      const x = cell.x + ox, z = cell.z + oz;
      return cam.project(x, terrainHeight(x, z), z);
    });
    if (corners.some((c) => !c)) continue;
    const cx = cell.x + step / 2, cz = cell.z + step / 2;
    let colour;
    if (cx > 1980) colour = (Math.floor(cx / step) + Math.floor(cz / step)) % 2 ? '#2f6f9f' : '#357aa9';
    else if (Math.abs(cx - riverCentreX(cz)) < 62) colour = '#3d84b8';
    else if (Math.hypot(cx - WORLD.village.x, cz - WORLD.village.z) < 300) colour = '#86b356';
    else colour = fieldColour(Math.floor(cx / step), Math.floor(cz / step));
    ctx.fillStyle = colour;
    ctx.beginPath();
    corners.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
    ctx.closePath(); ctx.fill();
    if (cell.forward < 1500) { ctx.strokeStyle = 'rgba(40,70,35,0.18)'; ctx.lineWidth = 1; ctx.stroke(); }
  }
  drawRunway(ctx, cam);
}

function quad(ctx, cam, points, colour) {
  const projected = points.map(([x, y, z]) => cam.project(x, y, z));
  if (projected.some((p) => !p)) return false;
  ctx.fillStyle = colour;
  ctx.beginPath();
  projected.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath(); ctx.fill();
  return true;
}

function drawRunway(ctx, cam) {
  const r = WORLD.runway, hw = r.width / 2, hl = r.length / 2;
  const y = (x, z) => terrainHeight(x, z) + 0.6;
  quad(ctx, cam, [[r.x - hw - 14, y(r.x, r.z), r.z - hl - 30], [r.x + hw + 14, y(r.x, r.z), r.z - hl - 30],
    [r.x + hw + 14, y(r.x, r.z), r.z + hl + 30], [r.x - hw - 14, y(r.x, r.z), r.z + hl + 30]], '#9aa06b');
  quad(ctx, cam, [[r.x - hw, y(r.x, r.z), r.z - hl], [r.x + hw, y(r.x, r.z), r.z - hl],
    [r.x + hw, y(r.x, r.z), r.z + hl], [r.x - hw, y(r.x, r.z), r.z + hl]], '#3c4148');
  for (let z = r.z - hl + 40; z < r.z + hl - 20; z += 62) {
    quad(ctx, cam, [[r.x - 1.6, y(r.x, z) + 0.3, z], [r.x + 1.6, y(r.x, z) + 0.3, z],
      [r.x + 1.6, y(r.x, z) + 0.3, z + 30], [r.x - 1.6, y(r.x, z) + 0.3, z + 30]], '#f4f1e4');
  }
  for (const end of [-hl + 16, hl - 44]) {
    for (let i = -2; i <= 2; i++) {
      quad(ctx, cam, [[r.x + i * 8 - 2.4, y(r.x, r.z) + 0.3, r.z + end], [r.x + i * 8 + 2.4, y(r.x, r.z) + 0.3, r.z + end],
        [r.x + i * 8 + 2.4, y(r.x, r.z) + 0.3, r.z + end + 26], [r.x + i * 8 - 2.4, y(r.x, r.z) + 0.3, r.z + end + 26]], '#f4f1e4');
    }
  }
  for (let z = r.z - hl; z <= r.z + hl; z += 78) {
    for (const side of [-hw - 5, hw + 5]) {
      const p = cam.project(r.x + side, y(r.x, z) + 1.6, z);
      if (!p) continue;
      ctx.fillStyle = '#ffd977';
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.4, 1.7 * p.scale), 0, Math.PI * 2); ctx.fill();
    }
  }
}

export function drawScenery(ctx, cam, plane, scenery, time) {
  const visible = [];
  for (const it of scenery) {
    const dx = it.x - plane.x, dz = it.z - plane.z;
    const forward = dx * Math.sin(plane.heading) + dz * Math.cos(plane.heading);
    if (forward < 8 || forward > 2600) continue;
    visible.push({ it, forward });
  }
  visible.sort((a, b) => b.forward - a.forward);
  for (const { it } of visible) {
    const p = cam.project(it.x, it.y, it.z);
    if (!p) continue;
    const s = p.scale * it.s;
    if (s < 0.02) continue;
    if (it.kind === 'pine') drawPine(ctx, p.x, p.y, s, it.tone);
    else if (it.kind === 'house') drawHouse(ctx, p.x, p.y, s, it.tone, '#f2e3c2', '#b3543e');
    else if (it.kind === 'barn') drawHouse(ctx, p.x, p.y, s * 1.5, it.tone, '#a44436', '#6e3b2e');
    else if (it.kind === 'windmill') drawWindmill(ctx, p.x, p.y, s, time);
    else if (it.kind === 'lighthouse') drawLighthouse(ctx, p.x, p.y, s, time);
    else if (it.kind === 'tower') drawTower(ctx, p.x, p.y, s);
    else if (it.kind === 'boat') drawBoat(ctx, p.x, p.y, s, it.tone);
  }
}

function drawPine(ctx, x, y, s, tone) {
  const hgt = 26 * s, wid = 9 * s;
  ctx.fillStyle = '#5a4030'; ctx.fillRect(x - wid * 0.09, y - hgt * 0.18, wid * 0.18, hgt * 0.18);
  ctx.fillStyle = tone > 0.5 ? '#2e5d3a' : '#356b40';
  for (let i = 0; i < 3; i++) {
    const wdt = wid * (1 - i * 0.26), base = y - hgt * (0.14 + i * 0.27);
    ctx.beginPath(); ctx.moveTo(x - wdt / 2, base); ctx.lineTo(x + wdt / 2, base); ctx.lineTo(x, base - hgt * 0.42); ctx.closePath(); ctx.fill();
  }
}
function drawHouse(ctx, x, y, s, tone, wall, roof) {
  const wdt = 19 * s, hgt = 9.5 * s;
  ctx.fillStyle = wall; ctx.fillRect(x - wdt / 2, y - hgt, wdt, hgt);
  ctx.fillStyle = roof;
  ctx.beginPath(); ctx.moveTo(x - wdt * 0.58, y - hgt); ctx.lineTo(x + wdt * 0.58, y - hgt); ctx.lineTo(x, y - hgt * 1.85); ctx.closePath(); ctx.fill();
  ctx.fillStyle = tone > 0.4 ? '#ffe9a8' : '#7a5a3a';
  ctx.fillRect(x - wdt * 0.3, y - hgt * 0.72, wdt * 0.17, hgt * 0.34);
  ctx.fillRect(x + wdt * 0.14, y - hgt * 0.72, wdt * 0.17, hgt * 0.34);
  ctx.fillStyle = '#5a4030'; ctx.fillRect(x - wdt * 0.07, y - hgt * 0.55, wdt * 0.14, hgt * 0.55);
}
function drawWindmill(ctx, x, y, s, time) {
  const hgt = 64 * s;
  ctx.fillStyle = '#e8dcc0';
  ctx.beginPath(); ctx.moveTo(x - 13 * s, y); ctx.lineTo(x + 13 * s, y); ctx.lineTo(x + 7 * s, y - hgt); ctx.lineTo(x - 7 * s, y - hgt); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#8a5a3a';
  ctx.beginPath(); ctx.moveTo(x - 10 * s, y - hgt); ctx.lineTo(x + 10 * s, y - hgt); ctx.lineTo(x, y - hgt - 16 * s); ctx.closePath(); ctx.fill();
  const hubY = y - hgt * 0.92;
  ctx.strokeStyle = '#f4ecd8'; ctx.lineWidth = Math.max(1, 3.4 * s);
  for (let i = 0; i < 4; i++) {
    const a = time * 0.7 + i * Math.PI / 2;
    ctx.beginPath(); ctx.moveTo(x, hubY);
    ctx.lineTo(x + Math.cos(a) * 34 * s, hubY + Math.sin(a) * 34 * s); ctx.stroke();
  }
  ctx.fillStyle = '#6e4a2e'; ctx.beginPath(); ctx.arc(x, hubY, Math.max(1.5, 4 * s), 0, Math.PI * 2); ctx.fill();
}
function drawLighthouse(ctx, x, y, s, time) {
  const hgt = 92 * s;
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i % 2 ? '#c8452e' : '#f6f1e2';
    const wdt = (15 - i * 1.6) * s;
    ctx.fillRect(x - wdt / 2, y - hgt * (i + 1) / 5, wdt, hgt / 5);
  }
  ctx.fillStyle = '#2c3440'; ctx.fillRect(x - 8 * s, y - hgt - 10 * s, 16 * s, 10 * s);
  const beam = 0.35 + 0.3 * Math.sin(time * 1.4);
  ctx.fillStyle = `rgba(255,240,170,${beam})`;
  ctx.beginPath(); ctx.arc(x, y - hgt - 5 * s, Math.max(2, 6 * s), 0, Math.PI * 2); ctx.fill();
}
function drawTower(ctx, x, y, s) {
  const hgt = 74 * s;
  ctx.fillStyle = '#d9cfb8'; ctx.fillRect(x - 9 * s, y - hgt, 18 * s, hgt);
  ctx.fillStyle = '#33506e'; ctx.fillRect(x - 13 * s, y - hgt - 17 * s, 26 * s, 17 * s);
  ctx.fillStyle = '#bfe0f2'; ctx.fillRect(x - 11 * s, y - hgt - 14 * s, 22 * s, 8 * s);
  ctx.fillStyle = '#c8452e'; ctx.fillRect(x - 13 * s, y - hgt - 21 * s, 26 * s, 4 * s);
}
function drawBoat(ctx, x, y, s, tone) {
  ctx.fillStyle = tone > 0.5 ? '#e8e2d2' : '#b3543e';
  ctx.beginPath(); ctx.moveTo(x - 20 * s, y); ctx.lineTo(x + 20 * s, y); ctx.lineTo(x + 12 * s, y + 7 * s); ctx.lineTo(x - 12 * s, y + 7 * s); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#5a4030'; ctx.lineWidth = Math.max(1, 2 * s);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 30 * s); ctx.stroke();
  ctx.fillStyle = '#fbf7ea';
  ctx.beginPath(); ctx.moveTo(x, y - 30 * s); ctx.lineTo(x, y - 3 * s); ctx.lineTo(x + 15 * s, y - 3 * s); ctx.closePath(); ctx.fill();
}

export function drawRings(ctx, cam, mission, nextIndex, time) {
  const rings = mission.rings.map((r, i) => ({ r, i })).filter(({ i }) => i >= nextIndex - 1);
  rings.sort((a, b) => dist2(cam, b.r) - dist2(cam, a.r));
  for (const { r, i } of rings) {
    const p = cam.project(r.x, r.y, r.z);
    if (!p) continue;
    const radius = 34 * p.scale;
    if (radius < 2) continue;
    const isNext = i === nextIndex, done = i < nextIndex;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(1, 0.92);
    ctx.lineWidth = Math.max(2, radius * 0.14);
    ctx.strokeStyle = done ? 'rgba(110,220,140,0.75)' : isNext ? '#ffcf4d' : 'rgba(255,190,90,0.65)';
    if (isNext) { ctx.shadowColor = '#ffbe3c'; ctx.shadowBlur = 22 + Math.sin(time * 5) * 7; }
    ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(1, radius * 0.045);
    ctx.strokeStyle = isNext ? '#fff3cf' : 'rgba(255,240,210,0.7)';
    ctx.beginPath(); ctx.arc(0, 0, radius * 0.86, 0, Math.PI * 2); ctx.stroke();
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4 + time * (isNext ? 0.5 : 0.12);
      ctx.fillStyle = k % 2 ? '#c8452e' : '#f6f1e2';
      const px = Math.cos(a) * radius, py = Math.sin(a) * radius;
      ctx.beginPath(); ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(a + 0.5) * radius * 0.22, py + Math.sin(a + 0.5) * radius * 0.22);
      ctx.lineTo(px + Math.cos(a - 0.12) * radius * 0.3, py + Math.sin(a - 0.12) * radius * 0.3);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    if (isNext) drawTargetLabel(ctx, p.x, p.y - radius - 16, `RING ${i + 1}`);
  }
}
function dist2(cam, r) { const p = cam.project(r.x, r.y, r.z); return p ? p.forward : 0; }

export function drawDropTargets(ctx, cam, mission, nextIndex, time) {
  mission.drops.forEach((d, i) => {
    if (i < nextIndex) return;
    const gy = terrainHeight(d.x, d.z);
    for (let ring = 3; ring >= 1; ring--) {
      const pts = [];
      for (let k = 0; k <= 28; k++) {
        const a = k / 28 * Math.PI * 2;
        pts.push([d.x + Math.cos(a) * ring * 26, gy + 1, d.z + Math.sin(a) * ring * 26]);
      }
      const projected = pts.map(([x, y, z]) => cam.project(x, y, z));
      if (projected.some((p) => !p)) continue;
      ctx.fillStyle = i === nextIndex ? (ring % 2 ? 'rgba(255,207,77,0.85)' : 'rgba(200,69,46,0.85)') : 'rgba(240,230,205,0.55)';
      ctx.beginPath();
      projected.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath(); ctx.fill();
    }
    const top = cam.project(d.x, gy + 190, d.z), base = cam.project(d.x, gy, d.z);
    if (top && base && i === nextIndex) {
      const beam = ctx.createLinearGradient(0, top.y, 0, base.y);
      beam.addColorStop(0, 'rgba(255,220,120,0)'); beam.addColorStop(1, 'rgba(255,220,120,0.4)');
      ctx.fillStyle = beam;
      ctx.fillRect(base.x - 7, top.y, 14, base.y - top.y);
      drawTargetLabel(ctx, top.x, top.y - 8, d.label.toUpperCase());
    }
  });
}

function drawTargetLabel(ctx, x, y, text) {
  ctx.font = '700 13px system-ui, sans-serif';
  const wdt = ctx.measureText(text).width + 18;
  ctx.fillStyle = 'rgba(24,34,54,0.78)';
  roundRect(ctx, x - wdt / 2, y - 13, wdt, 24, 12); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.beginPath(); ctx.moveTo(x - 6, y + 11); ctx.lineTo(x + 6, y + 11); ctx.lineTo(x, y + 20); ctx.closePath();
  ctx.fillStyle = 'rgba(24,34,54,0.78)'; ctx.fill();
}

export function drawCrates(ctx, cam, crates) {
  for (const c of crates) {
    const p = cam.project(c.x, c.y, c.z);
    if (!p) continue;
    const s = Math.max(3, 7 * p.scale);
    ctx.strokeStyle = 'rgba(250,246,235,0.9)'; ctx.lineWidth = Math.max(1, s * 0.14);
    ctx.beginPath(); ctx.moveTo(p.x - s, p.y - s * 1.7); ctx.lineTo(p.x, p.y); ctx.lineTo(p.x + s, p.y - s * 1.7); ctx.stroke();
    ctx.fillStyle = '#f3ead2';
    ctx.beginPath(); ctx.arc(p.x, p.y - s * 1.7, s, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c8452e'; ctx.fillRect(p.x - s * 0.55, p.y, s * 1.1, s * 0.85);
    ctx.fillStyle = '#f6f1e2'; ctx.fillRect(p.x - s * 0.55, p.y + s * 0.32, s * 1.1, s * 0.2);
  }
}

export function drawParticles(ctx, particles) {
  for (const pt of particles) {
    ctx.fillStyle = pt.colour;
    ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// The mail plane from behind and slightly above: cream fuselage, red wings,
// brass trim, canopy glass, tail stripes, gear down, wingtip ribbons.
export function drawPlane(ctx, cam, plane, time, controls) {
  const { w, h } = cam;
  const cx = w / 2, cy = h * 0.63 - plane.pitch * h * 0.1;
  const u = Math.min(w, h) / 760;              // plane unit
  const shakeX = plane.shake ? (Math.random() - 0.5) * 7 * plane.shake : 0;
  const shakeY = plane.shake ? (Math.random() - 0.5) * 5 * plane.shake : 0;

  // ground shadow
  const gy = terrainHeight(plane.x, plane.z);
  const shadow = cam.project(plane.x, gy + 0.5, plane.z);
  if (shadow && plane.y - gy < 320) {
    const sw = 120 * shadow.scale * clamp(1 - (plane.y - gy) / 420, 0.25, 1);
    ctx.fillStyle = 'rgba(20,40,25,0.32)';
    ctx.beginPath(); ctx.ellipse(shadow.x, shadow.y, sw, sw * 0.24, 0, 0, Math.PI * 2); ctx.fill();
  }

  ctx.save();
  ctx.translate(cx + shakeX, cy + shakeY);
  ctx.rotate(plane.roll * 0.82);
  const bob = Math.sin(time * 7) * 1.6 * u;
  ctx.translate(0, bob);

  // wingtip ribbons when she banks or pulls
  if (Math.abs(plane.roll) > 0.28 || plane.pitch > 0.22) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3 * u; ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 238 * u, 6 * u);
      ctx.quadraticCurveTo(side * 265 * u, 42 * u, side * 250 * u, 105 * u);
      ctx.stroke();
    }
  }
  // main wing with dihedral, red over cream
  for (const side of [-1, 1]) {
    const tipY = -16 * u, rootY = 14 * u;
    ctx.fillStyle = '#b63a2c';
    ctx.beginPath();
    ctx.moveTo(side * 26 * u, rootY - 17 * u);
    ctx.lineTo(side * 242 * u, tipY - 9 * u);
    ctx.lineTo(side * 246 * u, tipY + 7 * u);
    ctx.lineTo(side * 30 * u, rootY + 15 * u);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d8503c';
    ctx.beginPath();
    ctx.moveTo(side * 26 * u, rootY - 17 * u);
    ctx.lineTo(side * 242 * u, tipY - 9 * u);
    ctx.lineTo(side * 244 * u, tipY - 1 * u);
    ctx.lineTo(side * 28 * u, rootY - 6 * u);
    ctx.closePath(); ctx.fill();
    // aileron, deflected by the roll control
    const defl = controls.roll * side * 13 * u;
    ctx.fillStyle = '#8f2d22';
    ctx.beginPath();
    ctx.moveTo(side * 150 * u, -2 * u);
    ctx.lineTo(side * 240 * u, tipY + 4 * u);
    ctx.lineTo(side * 242 * u, tipY + 12 * u + defl);
    ctx.lineTo(side * 152 * u, 8 * u + defl * 0.6);
    ctx.closePath(); ctx.fill();
    // roundel
    ctx.fillStyle = '#f3ead2';
    ctx.beginPath(); ctx.ellipse(side * 185 * u, -8 * u, 21 * u, 7.5 * u, side * -0.06, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#33506e';
    ctx.beginPath(); ctx.ellipse(side * 185 * u, -8 * u, 12 * u, 4.4 * u, side * -0.06, 0, Math.PI * 2); ctx.fill();
    // nav light
    ctx.fillStyle = side < 0 ? '#ff5a4d' : '#57e389';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12 * u;
    ctx.beginPath(); ctx.arc(side * 244 * u, tipY, 4.4 * u, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  // tailplane
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#b63a2c';
    ctx.beginPath();
    ctx.moveTo(side * 10 * u, 66 * u);
    ctx.lineTo(side * 96 * u, 52 * u);
    ctx.lineTo(side * 98 * u, 64 * u);
    ctx.lineTo(side * 12 * u, 80 * u);
    ctx.closePath(); ctx.fill();
  }
  // fuselage
  const body = ctx.createLinearGradient(0, -78 * u, 0, 88 * u);
  body.addColorStop(0, '#fdf6e3'); body.addColorStop(0.55, '#f0dfba'); body.addColorStop(1, '#cbb083');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -86 * u);
  ctx.bezierCurveTo(27 * u, -70 * u, 33 * u, -18 * u, 27 * u, 34 * u);
  ctx.bezierCurveTo(22 * u, 68 * u, 12 * u, 86 * u, 0, 90 * u);
  ctx.bezierCurveTo(-12 * u, 86 * u, -22 * u, 68 * u, -27 * u, 34 * u);
  ctx.bezierCurveTo(-33 * u, -18 * u, -27 * u, -70 * u, 0, -86 * u);
  ctx.closePath(); ctx.fill();
  // cheatline
  ctx.fillStyle = '#b63a2c';
  ctx.beginPath();
  ctx.moveTo(-29 * u, 8 * u); ctx.quadraticCurveTo(0, 20 * u, 29 * u, 8 * u);
  ctx.lineTo(27 * u, 22 * u); ctx.quadraticCurveTo(0, 34 * u, -27 * u, 22 * u);
  ctx.closePath(); ctx.fill();
  // canopy glass with a sky reflection
  const glass = ctx.createLinearGradient(0, -72 * u, 0, -8 * u);
  glass.addColorStop(0, '#bfe4f7'); glass.addColorStop(0.5, '#5d93bd'); glass.addColorStop(1, '#33506e');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(0, -74 * u);
  ctx.bezierCurveTo(19 * u, -62 * u, 22 * u, -30 * u, 17 * u, -6 * u);
  ctx.quadraticCurveTo(0, 2 * u, -17 * u, -6 * u);
  ctx.bezierCurveTo(-22 * u, -30 * u, -19 * u, -62 * u, 0, -74 * u);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(-7 * u, -48 * u, 5.5 * u, 17 * u, 0.25, 0, Math.PI * 2); ctx.fill();
  // pilot's scarf streaming
  ctx.strokeStyle = '#e8a13c'; ctx.lineWidth = 6 * u; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(6 * u, -2 * u);
  ctx.quadraticCurveTo(26 * u + Math.sin(time * 9) * 5 * u, 22 * u, 18 * u + Math.sin(time * 7 + 1) * 9 * u, 46 * u);
  ctx.stroke();
  // fin and rudder with stripes
  ctx.fillStyle = '#b63a2c';
  ctx.beginPath();
  ctx.moveTo(-4 * u, 38 * u); ctx.lineTo(0, -6 * u); ctx.lineTo(5 * u, 38 * u);
  ctx.lineTo(9 * u, 82 * u); ctx.lineTo(-9 * u, 82 * u);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f3ead2';
  ctx.fillRect(-7.5 * u, 58 * u, 15 * u, 7 * u);
  ctx.fillStyle = '#33506e';
  ctx.fillRect(-8.5 * u, 70 * u, 17 * u, 7 * u);
  // prop blur arc peeking past the nose
  ctx.strokeStyle = 'rgba(60,50,40,0.35)';
  ctx.lineWidth = 7 * u;
  ctx.beginPath(); ctx.arc(0, -80 * u, 52 * u, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.fillStyle = '#8a6a35';
  ctx.beginPath(); ctx.ellipse(0, -84 * u, 9 * u, 13 * u, 0, 0, Math.PI * 2); ctx.fill();
  // landing gear
  ctx.strokeStyle = '#4a4038'; ctx.lineWidth = 5 * u;
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(side * 18 * u, 30 * u); ctx.lineTo(side * 42 * u, 66 * u); ctx.stroke();
    ctx.fillStyle = '#2c2c30';
    ctx.beginPath(); ctx.ellipse(side * 44 * u, 72 * u, 9 * u, 13 * u, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d9cfb8';
    ctx.beginPath(); ctx.arc(side * 44 * u, 72 * u, 4 * u, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export function drawHud(ctx, cam, plane, state) {
  const { w, h } = cam;
  drawCompass(ctx, w, plane);
  drawTape(ctx, 26, h * 0.3, h * 0.34, knots(plane), 10, 'KT', '#57e389');
  drawTape(ctx, w - 96, h * 0.3, h * 0.34, feet(plane), 200, 'FT AGL', '#7fc4ea');
  drawInstrumentPanel(ctx, cam, plane, state);
  drawMissionBanner(ctx, cam, state);
  drawWarnings(ctx, cam, plane, state);
  drawObjectiveArrow(ctx, cam, plane, state);
}

function panelBox(ctx, x, y, wdt, hgt) {
  ctx.fillStyle = 'rgba(18,28,46,0.82)';
  roundRect(ctx, x, y, wdt, hgt, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,220,150,0.35)'; ctx.lineWidth = 1.2;
  roundRect(ctx, x, y, wdt, hgt, 12); ctx.stroke();
}

function drawCompass(ctx, w, plane) {
  const cw = Math.min(460, w * 0.44), x = w / 2 - cw / 2, y = 16;
  panelBox(ctx, x, y, cw, 40);
  const heading = headingDegrees(plane);
  ctx.save();
  ctx.beginPath(); roundRect(ctx, x + 4, y + 4, cw - 8, 32, 9); ctx.clip();
  ctx.font = '700 14px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const firstTick = Math.floor((heading - 65) / 15) * 15;
  for (let deg = firstTick; deg <= heading + 65; deg += 15) {
    const px = w / 2 + (deg - heading) * (cw / 130);
    const norm = ((deg % 360) + 360) % 360;
    const label = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[norm]
      || (norm % 30 === 0 ? String(norm / 10).padStart(2, '0') : '·');
    ctx.fillStyle = label.length > 1 ? '#ffe9a8' : 'rgba(230,238,248,0.6)';
    ctx.fillText(label, px, y + 20);
  }
  ctx.restore();
  ctx.fillStyle = '#ffcf4d';
  ctx.beginPath(); ctx.moveTo(w / 2 - 7, y + 40); ctx.lineTo(w / 2 + 7, y + 40); ctx.lineTo(w / 2, y + 50); ctx.closePath(); ctx.fill();
  ctx.font = '800 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#fff6dd';
  ctx.fillText(`${String(Math.round(heading)).padStart(3, '0')}°`, w / 2, y + 66);
}

function drawTape(ctx, x, y, hgt, value, step, unit, colour) {
  panelBox(ctx, x, y, 70, hgt);
  ctx.save();
  ctx.beginPath(); roundRect(ctx, x + 3, y + 3, 64, hgt - 6, 9); ctx.clip();
  ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const pxPerUnit = hgt / (step * 7);
  const base = Math.floor(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    if (v < 0) continue;
    const py = y + hgt / 2 - (v - value) * pxPerUnit;
    ctx.strokeStyle = 'rgba(230,238,248,0.6)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + 8, py); ctx.lineTo(x + 20, py); ctx.stroke();
    ctx.fillStyle = 'rgba(230,238,248,0.92)';
    ctx.fillText(String(Math.round(v)), x + 24, py);
  }
  ctx.restore();
  ctx.fillStyle = colour;
  roundRect(ctx, x + 6, y + hgt / 2 - 15, 58, 30, 7); ctx.fill();
  ctx.fillStyle = '#14213a'; ctx.font = '800 17px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.round(value)), x + 35, y + hgt / 2 + 1);
  ctx.fillStyle = 'rgba(18,28,46,0.9)';
  roundRect(ctx, x + 6, y + hgt - 24, 58, 18, 6); ctx.fill();
  ctx.fillStyle = 'rgba(255,246,221,0.92)'; ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText(unit, x + 35, y + hgt - 14);
}

function drawInstrumentPanel(ctx, cam, plane, state) {
  const { w, h } = cam;
  const pw = Math.min(560, w * 0.72), ph = 118;
  const x = w / 2 - pw / 2, y = h - ph - 14;
  panelBox(ctx, x, y, pw, ph);
  // artificial horizon
  const hx = x + 74, hy = y + ph / 2, hr = 46;
  ctx.save();
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.clip();
  ctx.translate(hx, hy); ctx.rotate(-plane.roll);
  const pitchPx = plane.pitch * 90;
  ctx.fillStyle = '#4d84b8'; ctx.fillRect(-hr - 8, -hr - 8 + pitchPx, (hr + 8) * 2, hr + 8);
  ctx.fillStyle = '#8a6a45'; ctx.fillRect(-hr - 8, pitchPx, (hr + 8) * 2, hr + 8);
  ctx.strokeStyle = '#fff6dd'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-hr, pitchPx); ctx.lineTo(hr, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#ffcf4d'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(hx - 30, hy); ctx.lineTo(hx - 10, hy); ctx.lineTo(hx, hy + 6); ctx.lineTo(hx + 10, hy); ctx.lineTo(hx + 30, hy);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,220,150,0.6)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.stroke();
  label(ctx, hx, y + ph - 12, 'HORIZON');

  gauge(ctx, x + 178, hy, 40, plane.throttle, 'THROTTLE', `${Math.round(plane.throttle * 100)}%`, '#ffcf4d');
  gauge(ctx, x + 272, hy, 40, plane.fuel / 100, 'FUEL', `${Math.round(plane.fuel)}`, plane.fuel < 22 ? '#ff5a4d' : '#57e389');
  gauge(ctx, x + 366, hy, 40, plane.hull / 100, 'HULL', `${Math.round(plane.hull)}`, plane.hull < 35 ? '#ff5a4d' : '#7fc4ea');
  drawRadar(ctx, x + pw - 74, hy, 46, plane, state);
  label(ctx, x + pw - 74, y + ph - 12, 'RADAR');
}

function gauge(ctx, cx, cy, r, frac, name, value, colour) {
  ctx.strokeStyle = 'rgba(230,238,248,0.25)'; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.arc(cx, cy, r - 6, Math.PI * 0.75, Math.PI * 2.25); ctx.stroke();
  ctx.strokeStyle = colour;
  ctx.beginPath(); ctx.arc(cx, cy, r - 6, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * clamp(frac, 0, 1))); ctx.stroke();
  ctx.fillStyle = '#fff6dd'; ctx.font = '800 17px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(value, cx, cy - 2);
  label(ctx, cx, cy + r + 2, name);
}
function label(ctx, x, y, text) {
  ctx.fillStyle = 'rgba(255,233,168,0.85)'; ctx.font = '700 9.5px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

function drawRadar(ctx, cx, cy, r, plane, state) {
  ctx.fillStyle = 'rgba(16,42,34,0.92)';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(110,230,170,0.5)'; ctx.lineWidth = 1.4;
  for (const rr of [r, r * 0.66, r * 0.33]) { ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.stroke(); }
  const scale = r / 2400;
  const blip = (wx, wz, colour, size = 3.4) => {
    const dx = wx - plane.x, dz = wz - plane.z;
    const rx = dx * Math.cos(plane.heading) - dz * Math.sin(plane.heading);
    const fz = dx * Math.sin(plane.heading) + dz * Math.cos(plane.heading);
    let px = cx + rx * scale, py = cy - fz * scale;
    const d = Math.hypot(px - cx, py - cy);
    if (d > r - 4) { px = cx + (px - cx) / d * (r - 4); py = cy + (py - cy) / d * (r - 4); }
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.arc(px, py, size, 0, Math.PI * 2); ctx.fill();
  };
  blip(WORLD.runway.x, WORLD.runway.z, '#f4f1e4', 4);
  state.mission.rings.forEach((ring, i) => { if (i >= state.nextIndex) blip(ring.x, ring.z, i === state.nextIndex ? '#ffcf4d' : 'rgba(255,190,90,0.6)'); });
  state.mission.drops.forEach((d, i) => { if (i >= state.nextIndex) blip(d.x, d.z, i === state.nextIndex ? '#ff8a5c' : 'rgba(255,150,110,0.6)'); });
  if (state.mission.land && state.nextIndex >= state.mission.rings.length) blip(WORLD.runway.x, WORLD.runway.z, '#57e389', 5);
  ctx.fillStyle = '#fff6dd';
  ctx.beginPath(); ctx.moveTo(cx, cy - 7); ctx.lineTo(cx - 5, cy + 6); ctx.lineTo(cx + 5, cy + 6); ctx.closePath(); ctx.fill();
}

function drawMissionBanner(ctx, cam, state) {
  const { w } = cam;
  panelBox(ctx, 18, 16, 300, 74);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffe9a8'; ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText(state.mission.name, 34, 40);
  ctx.fillStyle = '#fff6dd'; ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText(state.objectiveText, 34, 62);
  ctx.fillStyle = 'rgba(230,238,248,0.85)'; ctx.font = '600 12.5px system-ui, sans-serif';
  ctx.fillText(`Score ${state.score}   Combo ×${Math.max(1, state.combo)}`, 34, 80);
  panelBox(ctx, w - 168, 16, 150, 74);
  ctx.textAlign = 'center';
  ctx.fillStyle = state.timeLeft < 25 ? '#ff8a7a' : '#fff6dd';
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillText(formatTime(state.timeLeft), w - 93, 50);
  ctx.fillStyle = 'rgba(255,233,168,0.85)'; ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText(state.mission.wind > 4 ? 'STORM WIND' : state.mission.wind > 0 ? 'LIGHT WIND' : 'CALM AIR', w - 93, 72);
}
export function formatTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function drawWarnings(ctx, cam, plane, state) {
  const warnings = [];
  if (state.stalled) warnings.push(['STALL — nose down, add throttle', '#ff5a4d']);
  else if (knots(plane) < 52 && !plane.onGround) warnings.push(['LOW SPEED', '#ffcf4d']);
  if (plane.fuel < 22) warnings.push(['LOW FUEL', '#ffcf4d']);
  if (plane.hull < 35) warnings.push(['HULL CRITICAL', '#ff5a4d']);
  if (state.message) warnings.push([state.message, '#a8ecff']);
  warnings.slice(0, 2).forEach(([text, colour], i) => {
    ctx.font = '800 17px system-ui, sans-serif';
    const wdt = ctx.measureText(text).width + 34;
    const x = cam.w / 2 - wdt / 2, y = cam.h * 0.2 + i * 42;
    ctx.fillStyle = 'rgba(24,20,28,0.72)';
    roundRect(ctx, x, y, wdt, 34, 17); ctx.fill();
    ctx.fillStyle = colour; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, cam.w / 2, y + 18);
  });
}

function drawObjectiveArrow(ctx, cam, plane, state) {
  const target = state.target;
  if (!target) return;
  const p = cam.project(target.x, target.y ?? terrainHeight(target.x, target.z) + 60, target.z);
  const dist = Math.round(Math.hypot(target.x - plane.x, target.z - plane.z));
  if (p && p.x > 60 && p.x < cam.w - 60 && p.y > 60 && p.y < cam.h - 160) {
    ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,246,221,0.92)';
    ctx.fillText(`${dist} m`, p.x, p.y + 52);
    return;
  }
  const bearing = Math.atan2(target.x - plane.x, target.z - plane.z);
  let rel = bearing - plane.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const ax = cam.w / 2 + clamp(rel, -1.2, 1.2) / 1.2 * cam.w * 0.36;
  const ay = cam.h * 0.3;
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(clamp(rel, -1.4, 1.4));
  ctx.fillStyle = '#ffcf4d';
  ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(11, 9); ctx.lineTo(0, 3); ctx.lineTo(-11, 9); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,246,221,0.92)';
  ctx.fillText(`${dist} m`, ax, ay + 30);
}

export function roundRect(ctx, x, y, wdt, hgt, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + wdt, y, x + wdt, y + hgt, r);
  ctx.arcTo(x + wdt, y + hgt, x, y + hgt, r);
  ctx.arcTo(x, y + hgt, x, y, r);
  ctx.arcTo(x, y, x + wdt, y, r);
  ctx.closePath();
}

// The aeroplane: a forgiving little mail plane. Throttle sets engine power,
// pitch trades speed for height, banking turns her, and below stall speed
// the nose drops until the wing bites again. Fuel burns with throttle;
// hull is spent on hard arrivals and clipped pines.

import { terrainHeight, WORLD } from './world.js';

export const PLANE = {
  stallSpeed: 21,        // m/s, about 41 knots
  maxSpeed: 74,
  cruiseThrottle: 0.62,
};

export function newPlane() {
  return {
    x: WORLD.runway.x, y: 165, z: WORLD.runway.z - 1050,
    heading: 0, pitch: 0.02, roll: 0,
    speed: 46, throttle: PLANE.cruiseThrottle,
    fuel: 100, hull: 100, propAngle: 0, onGround: false,
    verticalSpeed: 0, gust: 0, shake: 0,
  };
}

// controls: { pitch: -1..1 (up positive), roll: -1..1, throttleDelta, brake }
export function stepPlane(p, controls, dt, wind, time) {
  const airborne = !p.onGround;
  p.throttle = clamp(p.throttle + controls.throttleDelta * dt, 0, 1);
  if (p.fuel <= 0) p.throttle = 0;
  p.fuel = Math.max(0, p.fuel - dt * (0.22 + p.throttle * 0.85));

  const authority = clamp(p.speed / 38, 0.25, 1.15);       // controls answer at every speed, softly when slow
  const stalled = airborne && p.speed < PLANE.stallSpeed;
  const pitchTarget = stalled ? -0.34 : controls.pitch * 0.42;
  p.pitch += (pitchTarget - p.pitch) * Math.min(1, dt * (stalled ? 2.4 : 3.2));
  const rollTarget = controls.roll * 0.95;
  p.roll += (rollTarget - p.roll) * Math.min(1, dt * 3.6);

  const engine = p.throttle * 15.5;
  const drag = 0.0055 * p.speed * p.speed + Math.abs(p.roll) * 1.6;
  const gravityAlongPath = -Math.sin(p.pitch) * 21;
  p.speed = clamp(p.speed + (engine - drag + gravityAlongPath) * dt, 0, PLANE.maxSpeed);
  if (controls.brake && p.onGround) p.speed = Math.max(0, p.speed - 14 * dt);

  const turnRate = Math.sin(p.roll) * 0.62 * authority * clamp(46 / Math.max(18, p.speed), 0.55, 1.5);
  if (airborne || p.speed > 12) p.heading = wrapAngle(p.heading + turnRate * dt);

  p.gust = wind * (Math.sin(time * 0.9) * 0.6 + Math.sin(time * 2.7 + 1.3) * 0.4);
  const vx = Math.sin(p.heading) * Math.cos(p.pitch) * p.speed + p.gust;
  const vz = Math.cos(p.heading) * Math.cos(p.pitch) * p.speed;
  const vy = Math.sin(p.pitch) * p.speed - (stalled ? 7.5 : 0);
  p.verticalSpeed = vy;
  p.x += vx * dt; p.z += vz * dt; p.y += vy * dt;
  p.x = clamp(p.x, -WORLD.size / 2 - 600, WORLD.size / 2 + 900);
  p.z = clamp(p.z, -WORLD.size / 2 - 600, WORLD.size / 2 + 600);
  p.y = Math.min(p.y, 720);
  p.propAngle += dt * (6 + p.throttle * 55);
  p.shake = Math.max(0, p.shake - dt * 2.2);

  const ground = terrainHeight(p.x, p.z) + 2.2;
  let event = null;
  if (p.y <= ground) {
    const sink = -vy;
    const onRunway = Math.abs(p.x - WORLD.runway.x) < WORLD.runway.width / 2 + 6
      && Math.abs(p.z - WORLD.runway.z) < WORLD.runway.length / 2;
    if (!p.onGround) {
      if (sink > 11 || Math.abs(p.roll) > 0.75 || p.speed > 62) event = { type: 'crash', sink, onRunway };
      else if (sink > 5.5) { p.hull -= (sink - 5.5) * 7; p.shake = 1; event = { type: 'hard', sink, onRunway }; }
      else event = { type: 'touchdown', sink, onRunway };
    }
    p.y = ground;
    p.onGround = true;
    if (p.pitch < 0) p.pitch *= 0.6;
    p.roll *= 0.7;
    if (p.throttle < 0.25) p.speed = Math.max(0, p.speed - 6 * dt);
  } else if (p.y > ground + 3) {
    p.onGround = false;
  }
  return { event, stalled };
}

export function knots(p) { return p.speed * 1.944; }
export function feet(p) { return Math.max(0, (p.y - terrainHeight(p.x, p.z)) * 3.281); }
export function headingDegrees(p) {
  const d = (p.heading * 180 / Math.PI) % 360;
  return (d + 360) % 360;
}
export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// The valley Aether Courier flies over: rolling fields, a river, a village,
// pine woods, a harbour coast and one grass-and-asphalt runway. Everything is
// placed from a fixed seed so every pilot gets the same valley.

export function makeRandom(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const WORLD = {
  size: 5200,            // the valley is a square this many metres across
  runway: { x: 0, z: -1500, heading: 0, length: 620, width: 46 },
  village: { x: -1150, z: 350 },
  harbour: { x: 1750, z: -250 },
  lighthouse: { x: 2050, z: 420 },
};

// Gentle rolling hills, flattened near the runway and the village green.
export function terrainHeight(x, z) {
  let h = 17 * Math.sin(x * 0.0016 + 1.7) * Math.cos(z * 0.0013 - 0.6)
        + 9 * Math.sin(x * 0.0042) * Math.sin(z * 0.0037 + 2.1)
        + 3.5 * Math.sin(x * 0.011 + z * 0.009);
  const dx = x - WORLD.runway.x, dz = z - WORLD.runway.z;
  const flat = Math.min(1, Math.max(0, (Math.hypot(dx, dz) - 420) / 520));
  h *= 0.08 + 0.92 * flat;
  if (x > 1500) h = h * Math.max(0, 1 - (x - 1500) / 500) - Math.max(0, (x - 1950) / 60); // coast falls to the sea
  return h;
}

// The river winds north through the valley; its centre line at a given z.
export function riverCentreX(z) {
  return -420 + 330 * Math.sin(z * 0.00085 + 0.4) + 90 * Math.sin(z * 0.0026);
}

const FIELD_COLOURS = ['#7fae4c', '#93bc55', '#c9b458', '#6d9c46', '#a8c25e', '#8a6f3f', '#5f9448', '#b5a24e'];

export function fieldColour(cx, cz) {
  const n = Math.sin(cx * 12.9898 + cz * 78.233) * 43758.5453;
  return FIELD_COLOURS[Math.floor((n - Math.floor(n)) * FIELD_COLOURS.length)];
}

// Scatter: pines on the hills, houses in the village, barns, windmills, boats.
export function buildScenery(seed = 20261219) {
  const rnd = makeRandom(seed);
  const items = [];
  for (let i = 0; i < 520; i++) {
    const x = (rnd() - 0.5) * WORLD.size, z = (rnd() - 0.5) * WORLD.size;
    if (Math.abs(x - WORLD.runway.x) < 190 && Math.abs(z - WORLD.runway.z) < 560) continue;
    if (x > 1650) continue;
    if (Math.abs(x - riverCentreX(z)) < 70) continue;
    items.push({ kind: 'pine', x, z, s: 0.8 + rnd() * 0.9, tone: rnd() });
  }
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2, r = 40 + rnd() * 330;
    items.push({ kind: 'house', x: WORLD.village.x + Math.cos(a) * r, z: WORLD.village.z + Math.sin(a) * r * 0.8, s: 0.85 + rnd() * 0.5, tone: rnd(), rot: rnd() * Math.PI });
  }
  for (let i = 0; i < 16; i++) {
    const x = (rnd() - 0.5) * 4200, z = (rnd() - 0.5) * 4200;
    if (x > 1500) continue;
    items.push({ kind: 'barn', x, z, s: 1 + rnd() * 0.5, tone: rnd(), rot: rnd() * Math.PI });
  }
  items.push({ kind: 'windmill', x: -620, z: -420, s: 1.25, tone: 0.4, rot: 0.6 });
  items.push({ kind: 'windmill', x: 880, z: 980, s: 1.1, tone: 0.7, rot: 2.2 });
  items.push({ kind: 'lighthouse', x: WORLD.lighthouse.x, z: WORLD.lighthouse.z, s: 1.4, tone: 0.5, rot: 0 });
  items.push({ kind: 'tower', x: 260, z: WORLD.runway.z - 240, s: 1.2, tone: 0.3, rot: 0 });
  for (let i = 0; i < 9; i++) {
    items.push({ kind: 'boat', x: 2250 + rnd() * 700, z: -900 + rnd() * 1900, s: 0.9 + rnd() * 0.7, tone: rnd(), rot: rnd() * Math.PI });
  }
  for (const it of items) it.y = terrainHeight(it.x, it.z);
  return items;
}

// The three sorties of a campaign, in order. Rings are gates in the sky;
// drops are targets on the ground; the last sortie ends on the runway.
export const MISSIONS = [
  {
    id: 'rings', name: 'Sortie 1 · The Morning Rings',
    brief: 'Thread all 8 brass rings over the river and the village. Clean centres build your combo; a missed ring costs hull and time.',
    time: 150, fuel: 100, wind: 0,
    rings: [
      { x: 0, y: 150, z: -760 }, { x: -260, y: 185, z: -180 }, { x: -560, y: 215, z: 420 },
      { x: -1010, y: 195, z: 860 }, { x: -1380, y: 240, z: 330 }, { x: -1120, y: 275, z: -330 },
      { x: -520, y: 245, z: -760 }, { x: 60, y: 190, z: -1180 },
    ],
    drops: [],
  },
  {
    id: 'mail', name: 'Sortie 2 · Mail for the Valley',
    brief: 'Drop 4 mail crates (Space or click) onto the striped targets. Low and slow is accurate — but watch the pines and your fuel.',
    time: 210, fuel: 88, wind: 2.2,
    rings: [],
    drops: [
      { x: WORLD.village.x, z: WORLD.village.z, label: 'Village green' },
      { x: -620, z: -420, label: 'Windmill farm' },
      { x: WORLD.harbour.x, z: WORLD.harbour.z, label: 'Harbour pier' },
      { x: 880, z: 980, label: 'East windmill' },
    ],
  },
  {
    id: 'storm', name: 'Sortie 3 · Home Before the Storm',
    brief: 'A crosswind is gusting off the sea. Fly the 4 storm rings, then land on runway 36: gentle, centred, under 34 knots at touchdown.',
    time: 180, fuel: 76, wind: 6.5,
    rings: [
      { x: 620, y: 260, z: 1150 }, { x: 1150, y: 300, z: 520 },
      { x: 900, y: 240, z: -180 }, { x: 380, y: 185, z: -820 },
    ],
    drops: [], land: true,
  },
];

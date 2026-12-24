/**
 * Game data definitions: Nodes, Polyomino shapes, Enemies, Relics, and Starter Cores.
 */

export const GRID_SIZE = 7;
export const CORE_POS = { x: 3, y: 3 };

export const NODE_TYPES = {
  pulse: {
    id: 'pulse',
    name: 'Pulse',
    color: '#2563a6',
    face: '#f3f6fa',
    lip: '#1d4c80',
    glow: 'rgba(37, 99, 166, 0.35)',
    short: '+1 DMG & Cross Bolt',
    desc: '+1 Overload line damage; fires a perpendicular bolt at the nearest enemy.',
  },
  arc: {
    id: 'arc',
    name: 'Arc',
    color: '#b86b00',
    face: '#fbf4e4',
    lip: '#8a5000',
    glow: 'rgba(184, 107, 0, 0.35)',
    short: '2 DMG Chain',
    desc: 'Chains lightning to all enemies within 1 tile of this node for 2 DMG.',
  },
  prism: {
    id: 'prism',
    name: 'Prism',
    color: '#8e3563',
    face: '#f9eff4',
    lip: '#682447',
    glow: 'rgba(142, 53, 99, 0.35)',
    short: 'x2 Line DMG',
    desc: 'Multiplies the Overload line damage by x2.',
  },
  siphon: {
    id: 'siphon',
    name: 'Siphon',
    color: '#287255',
    face: '#eef6f2',
    lip: '#1c543e',
    glow: 'rgba(40, 114, 85, 0.35)',
    short: '+3 Gold & +15 Score',
    desc: 'Grants +3 Gold and +15 Score when triggered in an Overload.',
  },
};

export const SHAPES = [
  { id: 'dot', name: '1x1', weight: 12, cells: [[0, 0]] },
  { id: 'bar2', name: '1x2', weight: 16, cells: [[0, 0], [1, 0]] },
  { id: 'bar3', name: '1x3', weight: 14, cells: [[0, 0], [1, 0], [2, 0]] },
  { id: 'square2', name: '2x2', weight: 11, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  { id: 'corner3', name: 'Corner', weight: 14, cells: [[0, 0], [1, 0], [0, 1]] },
  { id: 'l3', name: 'L-4', weight: 10, cells: [[0, 0], [0, 1], [0, 2], [1, 2]] },
  { id: 'j3', name: 'J-4', weight: 10, cells: [[1, 0], [1, 1], [1, 2], [0, 2]] },
  { id: 't4', name: 'T-4', weight: 8, cells: [[0, 0], [1, 0], [2, 0], [1, 1]] },
  { id: 's4', name: 'S-4', weight: 7, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
];

/**
 * Rotate piece cells 90 degrees clockwise and normalize to origin (0,0).
 */
export function rotateCells(cells) {
  const rotated = cells.map(([x, y]) => [-y, x]);
  let minX = Infinity;
  let minY = Infinity;
  for (const [x, y] of rotated) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
  }
  return rotated.map(([x, y]) => [x - minX, y - minY]);
}

export const ENEMY_TYPES = {
  drone: {
    id: 'drone',
    name: 'Drone',
    hp: 1,
    armor: 0,
    speed: 1,
    gold: 2,
    score: 25,
    color: '#c8372d',
    desc: 'Fast 1 HP swarm unit.',
  },
  raider: {
    id: 'raider',
    name: 'Raider',
    hp: 1,
    armor: 0,
    speed: 2,
    gold: 3,
    score: 40,
    color: '#d97706',
    desc: 'Sprints 2 tiles per turn toward your Core.',
  },
  brute: {
    id: 'brute',
    name: 'Brute',
    hp: 3,
    armor: 0,
    speed: 1,
    gold: 4,
    score: 60,
    color: '#c2571a',
    desc: 'Armored hull with 3 HP.',
  },
  splitter: {
    id: 'splitter',
    name: 'Splitter',
    hp: 2,
    armor: 0,
    speed: 1,
    gold: 3,
    score: 45,
    color: '#7b3460',
    desc: 'Spawns a Drone nearby if killed outside an Overload.',
  },
  shield: {
    id: 'shield',
    name: 'Bulwark',
    hp: 2,
    armor: 1,
    speed: 1,
    gold: 5,
    score: 75,
    color: '#355c7d',
    desc: '1 Armor reduces non-Prism hits by 1 DMG.',
  },
  boss: {
    id: 'boss',
    name: 'Dreadnought',
    hp: 8,
    armor: 1,
    speed: 1,
    gold: 15,
    score: 220,
    color: '#991b1b',
    desc: 'Moves every 2 turns. Deals 2 Core DMG and bounces back.',
  },
};

export const RELICS = [
  {
    id: 'tesla_coil',
    name: 'Tesla Coil',
    tag: 'ARC',
    color: '#b86b00',
    desc: 'Arc nodes chain to radius 2 and deal +1 DMG.',
  },
  {
    id: 'overclock_core',
    name: 'Overclock Core',
    tag: 'LINE',
    color: '#2563a6',
    desc: 'Center Row 3 & Col 3 deal +100% Overload damage.',
  },
  {
    id: 'kinetic_slam',
    name: 'Kinetic Slam',
    tag: 'TACTIC',
    color: '#355c7d',
    desc: 'Placing a piece pushes orthogonally adjacent enemies 1 tile away from Core.',
  },
  {
    id: 'chain_reaction',
    name: 'Chain Reaction',
    tag: 'TEMPO',
    color: '#8e3563',
    desc: 'Overloading 2+ lines in one turn grants a Free Turn (enemies do not advance).',
  },
  {
    id: 'double_prism',
    name: 'Double Prism',
    tag: 'PRISM',
    color: '#8e3563',
    desc: 'Prism nodes multiply line damage by x3 instead of x2.',
  },
  {
    id: 'magnet_siphon',
    name: 'Magnet Siphon',
    tag: 'SUSTAIN',
    color: '#287255',
    desc: 'Every 3rd Siphon node triggered heals +1 Core HP.',
  },
  {
    id: 'volatile_shards',
    name: 'Volatile Shards',
    tag: 'BLAST',
    color: '#c8372d',
    desc: 'Enemies killed by an Overload explode in a 3x3 area for 1 DMG.',
  },
  {
    id: 'capacitor',
    name: 'Capacitor',
    tag: 'COMBO',
    color: '#b8821c',
    desc: 'Consecutive turns with an Overload stack +1x Combo bonus.',
  },
  {
    id: 'gold_rush',
    name: 'Gold Rush',
    tag: 'ECON',
    color: '#b86b00',
    desc: '+50% Gold from all sources; +10 Score per Gold held on Overload.',
  },
  {
    id: 'free_reroll',
    name: 'Quantum Reroll',
    tag: 'TRAY',
    color: '#7b3460',
    desc: 'First tray reroll each turn is free.',
  },
  {
    id: 'pulse_pierce',
    name: 'Pulse Pierce',
    tag: 'PULSE',
    color: '#2563a6',
    desc: 'Pulse perpendicular bolts pierce through the entire row or column.',
  },
  {
    id: 'reactive_armor',
    name: 'Reactive Armor',
    tag: 'DEFENSE',
    color: '#355c7d',
    desc: 'Start each wave with +1 Shield that absorbs the next Core hit.',
  },
];

export const STARTER_CORES = [
  {
    id: 'standard',
    name: 'Standard Core',
    cost: 0,
    maxHp: 5,
    startGold: 6,
    startRelics: [],
    nodeWeights: { pulse: 30, arc: 26, prism: 18, siphon: 26 },
    desc: '5 Max HP, 6 Gold, balanced conductive node distribution.',
  },
  {
    id: 'volt',
    name: 'Volt Core',
    cost: 40,
    maxHp: 4,
    startGold: 6,
    startRelics: ['tesla_coil'],
    nodeWeights: { pulse: 22, arc: 42, prism: 14, siphon: 22 },
    desc: '4 Max HP. Starts with Tesla Coil & higher Arc node odds.',
  },
  {
    id: 'overclock',
    name: 'Overclock Core',
    cost: 80,
    maxHp: 4,
    startGold: 15,
    startRelics: ['overclock_core'],
    nodeWeights: { pulse: 24, arc: 20, prism: 34, siphon: 22 },
    desc: '4 Max HP, 15 Gold. Starts with Overclock Core & high Prism odds.',
  },
];

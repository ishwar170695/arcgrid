import { createRng, getTodayKey } from './rng.js';
import {
  GRID_SIZE,
  CORE_POS,
  NODE_TYPES,
  SHAPES,
  rotateCells,
  ENEMY_TYPES,
  RELICS,
  STARTER_CORES,
} from './data.js';

const META_KEY = 'arcgrid_meta_v1';

export function loadMeta() {
  const defaults = {
    shards: 0,
    unlockedCores: ['standard'],
    selectedCore: 'standard',
    bestScore: 0,
    bestWave: 0,
    dailyBestScore: 0,
    dailyLastDate: '',
    dailyStreak: 0,
    gamesPlayed: 0,
    tutorialDone: false,
  };
  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      ...defaults,
      ...parsed,
      unlockedCores: Array.isArray(parsed.unlockedCores) && parsed.unlockedCores.length > 0
        ? parsed.unlockedCores
        : ['standard'],
    };
  } catch {
    return defaults;
  }
}

export function saveMeta(meta) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(META_KEY, JSON.stringify(meta));
    }
  } catch {
    // ignore storage errors
  }
}

export class GameEngine {
  constructor(options = {}) {
    this.mode = options.mode === 'daily' ? 'daily' : 'standard';
    this.difficulty = options.difficulty === 'hard' ? 'hard' : 'normal';
    this.dateKey = options.dateKey || getTodayKey();
    this.coreId = options.coreId || 'standard';
    this.coreDef = STARTER_CORES.find((c) => c.id === this.coreId) || STARTER_CORES[0];
    this.seed = options.seed ?? (this.mode === 'daily' ? `ARCGRID-${this.dateKey}` : `STD-${Date.now()}-${Math.random()}`);
    this.rng = createRng(this.seed);

    this.gridSize = GRID_SIZE;
    this.corePos = { ...CORE_POS };

    // 7x7 grid: null | { type: 'core' } | { type: 'tile', nodeType: string }
    this.grid = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(null));
    this.grid[CORE_POS.y][CORE_POS.x] = { type: 'core' };

    this.enemies = [];
    this.nextEnemyId = 1;

    this.maxCoreHp = this.difficulty === 'hard'
      ? Math.max(3, this.coreDef.maxHp - 1)
      : this.coreDef.maxHp;
    this.coreHp = this.maxCoreHp;
    this.shield = 0;
    this.repairCount = 0;

    this.gold = this.coreDef.startGold;
    this.score = 0;
    this.wave = 1;
    this.turn = 1;
    this.combo = 0;
    this.maxCombo = 0;
    this.totalKills = 0;
    this.totalOverloads = 0;
    this.siphonCount = 0;

    this.relics = new Set(this.coreDef.startRelics);
    this.rerolledThisTurn = false;
    this.phase = 'play'; // 'play' | 'draft' | 'gameover'

    this.draftOptions = [];
    this.tray = [];
    this.selectedTrayIndex = 0;

    // Wave spawn queue
    this.spawnQueue = [];
    this.waveHistory = []; // for share card

    this.tutorialActive = Boolean(options.tutorial);
    this.tutorialStep = this.tutorialActive ? 1 : 0;
    this.tutorialTarget = null;

    if (this.tutorialActive) {
      this._setupTutorialStep(1);
    } else {
      this._initWave(1);
      this._refillTray();
    }
  }

  _setupTutorialStep(step) {
    this.tutorialStep = step;
    this.grid = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(null));
    this.grid[CORE_POS.y][CORE_POS.x] = { type: 'core' };
    this.enemies = [];
    this.spawnQueue = [];

    if (step === 1) {
      for (const x of [0, 1, 2, 4]) {
        this.grid[3][x] = { type: 'tile', nodeType: 'pulse' };
      }
      this._spawnEnemy('drone', 6, 3);
      this._recomputeAllEnemyIntents();
      this.tray = [
        { shapeId: 'dot', cells: [[0, 0]], nodes: ['prism'] },
        this._createPiece(),
        this._createPiece(),
      ];
      this.selectedTrayIndex = 0;
      this.tutorialTarget = { pieceIndex: 0, x: 5, y: 3, needRotate: false };
    } else if (step === 2) {
      for (const y of [0, 1, 2]) {
        this.grid[y][3] = { type: 'tile', nodeType: 'pulse' };
      }
      this._spawnEnemy('drone', 3, 6);
      this._spawnEnemy('drone', 4, 4);
      this._recomputeAllEnemyIntents();
      this.tray = [
        { shapeId: 'bar2', cells: [[0, 0], [1, 0]], nodes: ['arc', 'siphon'] },
        this._createPiece(),
        this._createPiece(),
      ];
      this.selectedTrayIndex = 0;
      this.tutorialTarget = { pieceIndex: 0, x: 3, y: 4, needRotate: true };
    } else if (step === 3) {
      this.tutorialTarget = null;
      this._refillTray();
      this._spawnEnemy('drone', 0, 1);
      this._spawnEnemy('drone', 6, 5);
      this.spawnQueue = ['drone'];
      this._recomputeAllEnemyIntents();
    }
  }

  skipTutorial() {
    if (!this.tutorialActive) return;
    this.tutorialActive = false;
    this.tutorialStep = 0;
    this.tutorialTarget = null;
    this.grid = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(null));
    this.grid[CORE_POS.y][CORE_POS.x] = { type: 'core' };
    this.enemies = [];
    this._initWave(1);
    this._refillTray();
  }

  getTutorialState() {
    if (!this.tutorialActive) {
      return { active: false, step: 0, target: null, banner: '' };
    }
    let banner = '';
    if (this.tutorialStep === 1) {
      banner = 'Step 1/3: Cobalt PULSE adds +1 DMG & Plum PRISM doubles line DMG (x2). Click the glowing tile to OVERLOAD Row 3!';
    } else if (this.tutorialStep === 2) {
      banner = this.tutorialTarget?.needRotate
        ? 'Step 2/3: Amber ARC zaps nearby enemies & Jade SIPHON gives +3 Gold. Press R (or Rotate) to turn vertical!'
        : 'Step 2/3: Drop in Col 3 to OVERLOAD, zap the side enemy with ARC lightning, and earn +3 Gold!';
    } else {
      banner = 'Step 3/3: You know all 4 Nodes! Clear the remaining enemies to draft your first Relic.';
    }
    return {
      active: true,
      step: this.tutorialStep,
      target: this.tutorialTarget,
      banner,
    };
  }

  getLineCounts() {
    const isFilled = (x, y) => this.grid[y][x] !== null || this.getEnemyAt(x, y) !== null;
    const rows = [];
    const cols = [];
    for (let y = 0; y < this.gridSize; y++) {
      let c = 0;
      for (let x = 0; x < this.gridSize; x++) {
        if (isFilled(x, y)) c += 1;
      }
      rows.push(c);
    }
    for (let x = 0; x < this.gridSize; x++) {
      let c = 0;
      for (let y = 0; y < this.gridSize; y++) {
        if (isFilled(x, y)) c += 1;
      }
      cols.push(c);
    }
    return { rows, cols };
  }

  hasRelic(id) {
    return this.relics.has(id);
  }

  getEnemyAt(x, y) {
    return this.enemies.find((e) => e.x === x && e.y === y) || null;
  }

  isCellOccupied(x, y) {
    if (x < 0 || y < 0 || x >= this.gridSize || y >= this.gridSize) return true;
    if (this.grid[y][x] !== null) return true;
    if (this.getEnemyAt(x, y) !== null) return true;
    return false;
  }

  _weightedPick(items, weightFn) {
    let total = 0;
    for (const item of items) total += weightFn(item);
    let roll = this.rng.next() * total;
    for (const item of items) {
      roll -= weightFn(item);
      if (roll <= 0) return item;
    }
    return items[items.length - 1];
  }

  _rollNodeType() {
    const weights = this.coreDef.nodeWeights;
    const keys = Object.keys(NODE_TYPES);
    return this._weightedPick(keys, (k) => weights[k] || 20);
  }

  _createPiece() {
    const shape = this._weightedPick(SHAPES, (s) => s.weight);
    const cells = shape.cells.map(([x, y]) => [x, y]);
    const rotations = this.rng.int(0, 3);
    let cur = cells;
    for (let i = 0; i < rotations; i++) {
      cur = rotateCells(cur);
    }
    const nodes = cur.map(() => this._rollNodeType());
    return {
      shapeId: shape.id,
      cells: cur,
      nodes,
    };
  }

  _refillTray() {
    this.tray = [this._createPiece(), this._createPiece(), this._createPiece()];
    this.selectedTrayIndex = 0;
  }

  selectTrayPiece(index) {
    if (index >= 0 && index < this.tray.length && this.tray[index]) {
      this.selectedTrayIndex = index;
      return true;
    }
    return false;
  }

  rotatePiece(index = this.selectedTrayIndex) {
    const piece = this.tray[index];
    if (!piece || this.phase !== 'play') return false;
    piece.cells = rotateCells(piece.cells);
    if (this.tutorialActive && this.tutorialStep === 2 && this.tutorialTarget && index === 0) {
      const isVertical = piece.cells[0][0] === piece.cells[1][0];
      this.tutorialTarget.needRotate = !isVertical;
    }
    return true;
  }

  getRerollCost() {
    if (this.hasRelic('free_reroll') && !this.rerolledThisTurn) return 0;
    return 3;
  }

  rerollTray() {
    if (this.phase !== 'play') return { ok: false, reason: 'Not in play phase' };
    const cost = this.getRerollCost();
    if (this.gold < cost) return { ok: false, reason: 'Not enough Gold' };
    this.gold -= cost;
    this.rerolledThisTurn = true;
    this._refillTray();
    return { ok: true, cost };
  }

  _initWave(waveNum) {
    this.wave = waveNum;
    if (this.hasRelic('reactive_armor')) {
      this.shield = Math.max(this.shield, 1);
    }

    // Build wave spawn queue
    const count = 3 + Math.floor(waveNum * 1.8) + (this.difficulty === 'hard' ? 1 : 0);
    const queue = [];
    for (let i = 0; i < count; i++) {
      let type = 'drone';
      const r = this.rng.next();
      if (waveNum >= 3 && r < 0.16) type = 'shield';
      else if (waveNum >= 2 && r < 0.38) type = 'raider';
      else if (waveNum >= 2 && r < 0.54) type = 'splitter';
      else if (waveNum >= 1 && r < 0.72 && i > 0) type = 'brute';
      queue.push(type);
    }
    if (waveNum % 3 === 0) {
      queue.push('boss');
    }

    this.spawnQueue = queue;

    // Initial wave spawns (2 to 3 enemies immediately)
    const initialSpawns = Math.min(this.spawnQueue.length, 2 + Math.floor(waveNum / 2));
    for (let i = 0; i < initialSpawns; i++) {
      this._spawnFromQueue();
    }
    this._recomputeAllEnemyIntents();
  }

  _getOpenPerimeterCells() {
    const rim = [];
    const max = this.gridSize - 1;
    for (let x = 0; x < this.gridSize; x++) {
      rim.push([x, 0]);
      rim.push([x, max]);
    }
    for (let y = 1; y < max; y++) {
      rim.push([0, y]);
      rim.push([max, y]);
    }
    return rim.filter(([x, y]) => !this.isCellOccupied(x, y));
  }

  _spawnEnemy(typeId, x, y) {
    const def = ENEMY_TYPES[typeId] || ENEMY_TYPES.drone;
    const hardBonus = (this.difficulty === 'hard' && this.wave >= 2) ? 1 : 0;
    const waveScale = typeId === 'boss'
      ? Math.floor(this.wave * 2.5) + hardBonus
      : Math.floor((this.wave - 1) / 3) + hardBonus;
    const enemy = {
      id: this.nextEnemyId++,
      type: def.id,
      name: def.name,
      x,
      y,
      hp: def.hp + waveScale,
      maxHp: def.hp + waveScale,
      armor: def.armor,
      speed: def.speed || 1,
      gold: def.gold,
      score: def.score,
      color: def.color,
      moveCooldown: 0,
      nextPos: null,
    };
    this.enemies.push(enemy);
    return enemy;
  }

  _spawnFromQueue() {
    if (this.spawnQueue.length === 0) return null;
    const open = this._getOpenPerimeterCells();
    if (open.length === 0) return null;
    const [x, y] = this.rng.pick(open);
    const typeId = this.spawnQueue.shift();
    return this._spawnEnemy(typeId, x, y);
  }

  _computeNextPos(enemy) {
    if (enemy.type === 'boss' && enemy.moveCooldown > 0) {
      return { x: enemy.x, y: enemy.y, wait: true };
    }
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let best = null;
    let bestDist = Infinity;

    for (const [dx, dy] of dirs) {
      const nx = enemy.x + dx;
      const ny = enemy.y + dy;
      if (nx < 0 || ny < 0 || nx >= this.gridSize || ny >= this.gridSize) continue;

      // Attacking core is always valid if adjacent
      if (nx === this.corePos.x && ny === this.corePos.y) {
        return { x: nx, y: ny, attackCore: true, speed: enemy.speed || 1 };
      }

      if (this.isCellOccupied(nx, ny)) continue;
      const dist = Math.abs(nx - this.corePos.x) + Math.abs(ny - this.corePos.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = { x: nx, y: ny, attackCore: false, speed: enemy.speed || 1 };
      }
    }
    return best || { x: enemy.x, y: enemy.y, blocked: true };
  }

  _recomputeAllEnemyIntents() {
    for (const enemy of this.enemies) {
      enemy.nextPos = this._computeNextPos(enemy);
    }
  }

  /**
   * Preview what happens if tray[pieceIndex] is placed at top-left anchor (gx, gy).
   */
  previewPlacement(pieceIndex, gx, gy) {
    const piece = this.tray[pieceIndex];
    if (!piece || this.phase !== 'play') {
      return { valid: false, cells: [], completedRows: [], completedCols: [], estimatedDamage: 0 };
    }

    const absCells = piece.cells.map(([cx, cy], idx) => ({
      x: gx + cx,
      y: gy + cy,
      nodeType: piece.nodes[idx],
    }));

    let valid = true;
    for (const c of absCells) {
      if (this.isCellOccupied(c.x, c.y)) {
        valid = false;
        break;
      }
    }

    if (!valid) {
      return { valid: false, cells: absCells, completedRows: [], completedCols: [], estimatedDamage: 0 };
    }

    const placedSet = new Set(absCells.map((c) => `${c.x},${c.y}`));
    const placedMap = new Map(absCells.map((c) => [`${c.x},${c.y}`, c.nodeType]));

    const isFilled = (x, y) => {
      if (placedSet.has(`${x},${y}`)) return true;
      if (this.grid[y][x] !== null) return true;
      if (this.getEnemyAt(x, y) !== null) return true;
      return false;
    };

    const completedRows = [];
    for (let y = 0; y < this.gridSize; y++) {
      let full = true;
      for (let x = 0; x < this.gridSize; x++) {
        if (!isFilled(x, y)) {
          full = false;
          break;
        }
      }
      if (full) completedRows.push(y);
    }

    const completedCols = [];
    for (let x = 0; x < this.gridSize; x++) {
      let full = true;
      for (let y = 0; y < this.gridSize; y++) {
        if (!isFilled(x, y)) {
          full = false;
          break;
        }
      }
      if (full) completedCols.push(x);
    }

    let estimatedDamage = 0;
    const totalLines = completedRows.length + completedCols.length;
    if (totalLines > 0) {
      const calcLineDmg = (coords, isCenter) => {
        let base = 2;
        let prisms = 0;
        for (const [x, y] of coords) {
          const nt = placedMap.get(`${x},${y}`) || (this.grid[y][x]?.type === 'tile' ? this.grid[y][x].nodeType : null);
          if (nt === 'pulse') base += 1;
          if (nt === 'prism') prisms += 1;
        }
        const prismMult = this.hasRelic('double_prism') ? 3 : 2;
        let dmg = base * Math.pow(prismMult, prisms);
        if (isCenter && this.hasRelic('overclock_core')) dmg *= 2;
        return dmg;
      };

      for (const r of completedRows) {
        const coords = Array.from({ length: this.gridSize }, (_, x) => [x, r]);
        estimatedDamage = Math.max(estimatedDamage, calcLineDmg(coords, r === this.corePos.y));
      }
      for (const c of completedCols) {
        const coords = Array.from({ length: this.gridSize }, (_, y) => [c, y]);
        estimatedDamage = Math.max(estimatedDamage, calcLineDmg(coords, c === this.corePos.x));
      }
      estimatedDamage += Math.max(0, totalLines - 1);
    }

    return { valid: true, cells: absCells, completedRows, completedCols, estimatedDamage };
  }

  hasAnyValidPlacement() {
    for (let i = 0; i < this.tray.length; i++) {
      const piece = this.tray[i];
      if (!piece) continue;
      for (let rot = 0; rot < 4; rot++) {
        let testCells = piece.cells;
        for (let r = 0; r < rot; r++) testCells = rotateCells(testCells);
        for (let gy = 0; gy < this.gridSize; gy++) {
          for (let gx = 0; gx < this.gridSize; gx++) {
            let ok = true;
            for (const [cx, cy] of testCells) {
              if (this.isCellOccupied(gx + cx, gy + cy)) {
                ok = false;
                break;
              }
            }
            if (ok) return true;
          }
        }
      }
    }
    return false;
  }

  _awardGold(amount) {
    if (amount <= 0) return 0;
    const finalAmt = this.hasRelic('gold_rush') ? Math.ceil(amount * 1.5) : amount;
    this.gold += finalAmt;
    return finalAmt;
  }

  _damageEnemy(enemy, rawDmg, isPrismBoosted, source, events) {
    if (!enemy || enemy.hp <= 0) return false;
    let dmg = rawDmg;
    if (enemy.armor > 0 && !isPrismBoosted) {
      dmg = Math.max(0, dmg - enemy.armor);
    }
    if (dmg <= 0) {
      events.push({ type: 'float', x: enemy.x, y: enemy.y, text: 'ARMOR', color: '#93c5fd' });
      return false;
    }

    enemy.hp -= dmg;
    events.push({ type: 'hit', x: enemy.x, y: enemy.y, dmg });
    events.push({ type: 'float', x: enemy.x, y: enemy.y, text: `-${dmg}`, color: '#fda4af' });

    if (enemy.hp <= 0) {
      this.totalKills += 1;
      const g = this._awardGold(enemy.gold);
      const pts = enemy.score + this.combo * 10;
      this.score += pts;
      events.push({ type: 'kill', x: enemy.x, y: enemy.y, color: enemy.color, gold: g, score: pts });

      // Splitter spawns a drone if killed outside an Overload
      if (enemy.type === 'splitter' && source !== 'overload') {
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dx, dy] of dirs) {
          const nx = enemy.x + dx;
          const ny = enemy.y + dy;
          if (!this.isCellOccupied(nx, ny)) {
            this._spawnEnemy('drone', nx, ny);
            events.push({ type: 'float', x: nx, y: ny, text: 'SPLIT!', color: '#c084fc' });
            break;
          }
        }
      }

      // Volatile Shards relic
      if (source === 'overload' && this.hasRelic('volatile_shards')) {
        events.push({ type: 'explosion', x: enemy.x, y: enemy.y, color: '#fb7185' });
        for (const other of this.enemies) {
          if (other.id !== enemy.id && other.hp > 0) {
            if (Math.abs(other.x - enemy.x) <= 1 && Math.abs(other.y - enemy.y) <= 1) {
              this._damageEnemy(other, 1, false, 'blast', events);
            }
          }
        }
      }
      return true;
    }
    return false;
  }

  /**
   * Place a piece from tray[pieceIndex] at (gx, gy) and resolve the full turn.
   */
  placePiece(pieceIndex, gx, gy) {
    if (this.tutorialActive && (this.tutorialStep === 1 || this.tutorialStep === 2) && this.tutorialTarget) {
      const t = this.tutorialTarget;
      if (t.needRotate || pieceIndex !== t.pieceIndex || gx !== t.x || gy !== t.y) {
        return { ok: false, events: [] };
      }
    }

    const preview = this.previewPlacement(pieceIndex, gx, gy);
    if (!preview.valid) return { ok: false, events: [] };

    const events = [];
    events.push({ type: 'place', cells: preview.cells });

    // 1. Place tiles onto grid
    for (const c of preview.cells) {
      this.grid[c.y][c.x] = { type: 'tile', nodeType: c.nodeType };
    }
    this.tray[pieceIndex] = null;

    // 2. Kinetic Slam relic: push adjacent enemies 1 tile away from Core
    if (this.hasRelic('kinetic_slam')) {
      const pushed = new Set();
      for (const c of preview.cells) {
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dx, dy] of dirs) {
          const enemy = this.getEnemyAt(c.x + dx, c.y + dy);
          if (enemy && !pushed.has(enemy.id)) {
            pushed.add(enemy.id);
            const awayX = Math.sign(enemy.x - this.corePos.x);
            const awayY = Math.sign(enemy.y - this.corePos.y);
            const candidates = [];
            if (awayX !== 0) candidates.push([enemy.x + awayX, enemy.y]);
            if (awayY !== 0) candidates.push([enemy.x, enemy.y + awayY]);
            for (const [nx, ny] of candidates) {
              if (!this.isCellOccupied(nx, ny)) {
                enemy.x = nx;
                enemy.y = ny;
                events.push({ type: 'float', x: nx, y: ny, text: 'SLAM!', color: '#38bdf8' });
                break;
              }
            }
          }
        }
      }
    }

    // 3. Recompute completed lines (in case Kinetic Slam moved an enemy)
    const isFilled = (x, y) => this.grid[y][x] !== null || this.getEnemyAt(x, y) !== null;
    const completedRows = [];
    for (let y = 0; y < this.gridSize; y++) {
      let full = true;
      for (let x = 0; x < this.gridSize; x++) {
        if (!isFilled(x, y)) {
          full = false;
          break;
        }
      }
      if (full) completedRows.push(y);
    }
    const completedCols = [];
    for (let x = 0; x < this.gridSize; x++) {
      let full = true;
      for (let y = 0; y < this.gridSize; y++) {
        if (!isFilled(x, y)) {
          full = false;
          break;
        }
      }
      if (full) completedCols.push(x);
    }

    const totalLines = completedRows.length + completedCols.length;
    let freeTurn = false;

    if (totalLines > 0) {
      this.totalOverloads += totalLines;
      if (this.hasRelic('capacitor')) {
        this.combo += totalLines;
      } else {
        this.combo = totalLines;
      }
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      if (totalLines >= 2 && this.hasRelic('chain_reaction')) {
        freeTurn = true;
      }

      const tilesToClear = new Set();
      const enemyLineHits = new Map(); // enemyId -> { dmg, prismBoosted }
      const triggeredNodes = [];

      const processLine = (coords, kind, index, isCenter) => {
        let baseDmg = 2 + (totalLines - 1);
        let prismCount = 0;
        const lineNodes = [];

        for (const [x, y] of coords) {
          const cell = this.grid[y][x];
          if (cell && cell.type === 'tile') {
            tilesToClear.add(`${x},${y}`);
            lineNodes.push({ x, y, nodeType: cell.nodeType });
            if (cell.nodeType === 'pulse') baseDmg += 1;
            if (cell.nodeType === 'prism') prismCount += 1;
          }
        }

        const prismMult = this.hasRelic('double_prism') ? 3 : 2;
        let lineDmg = baseDmg * Math.pow(prismMult, prismCount);
        if (isCenter && this.hasRelic('overclock_core')) lineDmg *= 2;
        if (this.hasRelic('capacitor') && this.combo > 1) {
          lineDmg += this.combo - 1;
        }

        events.push({ type: 'beam', kind, index, dmg: lineDmg, superchain: totalLines >= 2 });

        for (const [x, y] of coords) {
          const enemy = this.getEnemyAt(x, y);
          if (enemy) {
            const prev = enemyLineHits.get(enemy.id) || { dmg: 0, prismBoosted: false };
            enemyLineHits.set(enemy.id, {
              dmg: prev.dmg + lineDmg,
              prismBoosted: prev.prismBoosted || prismCount > 0,
            });
          }
        }

        for (const n of lineNodes) {
          if (!triggeredNodes.some((t) => t.x === n.x && t.y === n.y)) {
            triggeredNodes.push({ ...n, lineKind: kind });
          }
        }
      };

      for (const r of completedRows) {
        const coords = Array.from({ length: this.gridSize }, (_, x) => [x, r]);
        processLine(coords, 'row', r, r === this.corePos.y);
      }
      for (const c of completedCols) {
        const coords = Array.from({ length: this.gridSize }, (_, y) => [c, y]);
        processLine(coords, 'col', c, c === this.corePos.x);
      }

      // Base line clear score
      const lineScore = totalLines * 60 * Math.max(1, this.combo);
      this.score += lineScore;
      if (this.hasRelic('gold_rush') && this.gold > 0) {
        this.score += this.gold * 10;
      }

      // Apply line damage to enemies
      for (const [enemyId, hitInfo] of enemyLineHits.entries()) {
        const enemy = this.enemies.find((e) => e.id === enemyId);
        if (enemy) {
          this._damageEnemy(enemy, hitInfo.dmg, hitInfo.prismBoosted, 'overload', events);
        }
      }

      // Trigger special node effects
      for (const node of triggeredNodes) {
        if (node.nodeType === 'siphon') {
          const g = this._awardGold(3);
          this.score += 15;
          this.siphonCount += 1;
          events.push({ type: 'float', x: node.x, y: node.y, text: `+${g} Gold`, color: '#34d399' });
          if (this.hasRelic('magnet_siphon') && this.siphonCount % 3 === 0) {
            if (this.coreHp < this.maxCoreHp) {
              this.coreHp += 1;
              events.push({ type: 'float', x: this.corePos.x, y: this.corePos.y, text: '+1 HP', color: '#4ade80' });
            }
          }
        } else if (node.nodeType === 'arc') {
          const radius = this.hasRelic('tesla_coil') ? 2 : 1;
          const arcDmg = this.hasRelic('tesla_coil') ? 3 : 2;
          for (const enemy of this.enemies) {
            if (enemy.hp <= 0) continue;
            const dist = Math.max(Math.abs(enemy.x - node.x), Math.abs(enemy.y - node.y));
            if (dist <= radius) {
              events.push({ type: 'arc', x1: node.x, y1: node.y, x2: enemy.x, y2: enemy.y });
              this._damageEnemy(enemy, arcDmg, false, 'arc', events);
            }
          }
        } else if (node.nodeType === 'pulse') {
          const pierce = this.hasRelic('pulse_pierce');
          // Fire perpendicular to the line that triggered it
          const dx = node.lineKind === 'row' ? 0 : 1;
          const dy = node.lineKind === 'row' ? 1 : 0;
          const targets = [];
          for (const dir of [-1, 1]) {
            for (let step = 1; step < this.gridSize; step++) {
              const tx = node.x + dx * dir * step;
              const ty = node.y + dy * dir * step;
              if (tx < 0 || ty < 0 || tx >= this.gridSize || ty >= this.gridSize) break;
              const enemy = this.getEnemyAt(tx, ty);
              if (enemy && enemy.hp > 0) {
                targets.push(enemy);
                if (!pierce) break;
              }
            }
          }
          for (const target of targets) {
            events.push({ type: 'bolt', x1: node.x, y1: node.y, x2: target.x, y2: target.y });
            this._damageEnemy(target, 1, false, 'pulse', events);
          }
        }
      }

      // Clear completed player tiles
      for (const key of tilesToClear) {
        const [tx, ty] = key.split(',').map(Number);
        if (this.grid[ty][tx]?.type === 'tile') {
          this.grid[ty][tx] = null;
        }
      }

      // Clean up dead enemies
      this.enemies = this.enemies.filter((e) => e.hp > 0);
    } else {
      this.combo = 0;
    }

    // Refill tray if all 3 pieces used
    if (this.tray.every((p) => p === null)) {
      this._refillTray();
    } else {
      const nextIdx = this.tray.findIndex((p) => p !== null);
      if (nextIdx !== -1) this.selectedTrayIndex = nextIdx;
    }

    // Tutorial step transitions after Step 1 or Step 2
    if (this.tutorialActive && this.tutorialStep === 1) {
      this._setupTutorialStep(2);
      this.turn += 1;
      return { ok: true, events, freeTurn };
    }
    if (this.tutorialActive && this.tutorialStep === 2) {
      this._setupTutorialStep(3);
      this.turn += 1;
      return { ok: true, events, freeTurn };
    }

    // Check wave clear before enemy phase if queue is empty and no enemies left
    if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
      this._enterDraftPhase(events);
      return { ok: true, events, freeTurn };
    }

    // 4. Enemy Phase (skipped on Chain Reaction free turn)
    if (!freeTurn) {
      this._runEnemyPhase(events);
    } else {
      events.push({ type: 'float', x: this.corePos.x, y: this.corePos.y, text: 'FREE TURN!', color: '#f472b6' });
    }

    // Clean up enemies that died attacking Core
    this.enemies = this.enemies.filter((e) => e.hp > 0);

    if (this.coreHp <= 0) {
      this.coreHp = 0;
      this.phase = 'gameover';
      events.push({ type: 'gameover' });
      return { ok: true, events, freeTurn };
    }

    // Recompute intents after movement & spawns
    this._recomputeAllEnemyIntents();

    // Check wave clear again
    if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
      this._enterDraftPhase(events);
      return { ok: true, events, freeTurn };
    }

    // Check if player has any legal move left; if board is completely jammed, auto-clear 1 random rim ring or end game
    if (!this.hasAnyValidPlacement()) {
      // Emergency Core Pulse: spend 1 HP to clear adjacent tiles if possible, else gameover
      if (this.coreHp > 1) {
        this.coreHp -= 1;
        for (let y = 0; y < this.gridSize; y++) {
          for (let x = 0; x < this.gridSize; x++) {
            if (this.grid[y][x]?.type === 'tile' && Math.abs(x - 3) <= 1 && Math.abs(y - 3) <= 1) {
              this.grid[y][x] = null;
            }
          }
        }
        events.push({ type: 'core_hit', dmg: 1 });
        events.push({ type: 'float', x: 3, y: 3, text: 'EMERGENCY PULSE!', color: '#f87171' });
        if (!this.hasAnyValidPlacement()) {
          this.phase = 'gameover';
          events.push({ type: 'gameover' });
        }
      } else {
        this.coreHp = 0;
        this.phase = 'gameover';
        events.push({ type: 'gameover' });
      }
    }

    this.turn += 1;
    this.rerolledThisTurn = false;
    return { ok: true, events, freeTurn };
  }

  _runEnemyPhase(events) {
    // Sort by distance to core so closer enemies move first
    const ordered = this.enemies
      .slice()
      .sort((a, b) => (Math.abs(a.x - 3) + Math.abs(a.y - 3)) - (Math.abs(b.x - 3) + Math.abs(b.y - 3)));

    for (const enemy of ordered) {
      if (enemy.hp <= 0) continue;
      if (enemy.type === 'boss' && enemy.moveCooldown > 0) {
        enemy.moveCooldown -= 1;
        continue;
      }

      const steps = enemy.speed || 1;
      let moved = false;
      for (let s = 0; s < steps; s++) {
        if (enemy.hp <= 0) break;
        const step = this._computeNextPos(enemy);
        if (step.attackCore) {
          const dmg = enemy.type === 'boss' ? 2 : 1;
          if (this.shield > 0) {
            this.shield -= 1;
            events.push({ type: 'float', x: this.corePos.x, y: this.corePos.y, text: 'SHIELD!', color: '#60a5fa' });
          } else {
            this.coreHp -= dmg;
            events.push({ type: 'core_hit', dmg });
            events.push({ type: 'float', x: this.corePos.x, y: this.corePos.y, text: `-${dmg} CORE`, color: '#ef4444' });
          }
          if (enemy.type !== 'boss') {
            enemy.hp = 0;
          } else {
            // Boss bounces back 1 tile away from Core if space is open
            const bx = enemy.x + Math.sign(enemy.x - this.corePos.x);
            const by = enemy.y + Math.sign(enemy.y - this.corePos.y);
            if (!this.isCellOccupied(bx, by)) {
              enemy.x = bx;
              enemy.y = by;
            }
          }
          break;
        } else if (!step.blocked && !step.wait) {
          enemy.x = step.x;
          enemy.y = step.y;
          moved = true;
        } else {
          break;
        }
      }

      // Boss board disruption: shatter an adjacent player tile or deploy a Drone
      if (enemy.type === 'boss' && enemy.hp > 0) {
        enemy.moveCooldown = 1;
        if (moved) {
          const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        let shattered = false;
        for (const [dx, dy] of dirs) {
          const nx = enemy.x + dx;
          const ny = enemy.y + dy;
          if (nx >= 0 && ny >= 0 && nx < this.gridSize && ny < this.gridSize && this.grid[ny][nx]?.type === 'tile') {
            this.grid[ny][nx] = null;
            events.push({ type: 'explosion', x: nx, y: ny, color: '#c8372d' });
            events.push({ type: 'float', x: nx, y: ny, text: 'SHATTER!', color: '#f5d061' });
            shattered = true;
            break;
          }
        }
        if (!shattered) {
          for (const [dx, dy] of dirs) {
            const nx = enemy.x + dx;
            const ny = enemy.y + dy;
            if (!this.isCellOccupied(nx, ny)) {
              this._spawnEnemy('drone', nx, ny);
              events.push({ type: 'float', x: nx, y: ny, text: 'DEPLOY!', color: '#f5d061' });
              break;
            }
          }
        }
        }
      }
    }

    // Faster wave spawn cadence
    let spawnsPerTurn = 1;
    if (this.wave >= 5) spawnsPerTurn = 3;
    else if (this.wave >= 3 || (this.difficulty === 'hard' && this.wave >= 2)) spawnsPerTurn = 2;
    for (let i = 0; i < spawnsPerTurn; i++) {
      this._spawnFromQueue();
    }
  }

  _enterDraftPhase(events) {
    this.tutorialActive = false;
    this.tutorialTarget = null;
    this.phase = 'draft';
    this.waveHistory.push(this.wave);
    this.score += 100 * this.wave;
    events.push({ type: 'wave_clear', wave: this.wave });
    this._rollDraftOptions();
  }

  _rollDraftOptions() {
    const available = RELICS.filter((r) => !this.relics.has(r.id));
    const shuffled = this.rng.shuffle(available);
    this.draftOptions = shuffled.slice(0, 3);
  }

  pickRelic(relicId) {
    if (this.phase !== 'draft') return false;
    this.relics.add(relicId);
    this._advanceNextWave();
    return true;
  }

  skipDraft() {
    if (this.phase !== 'draft') return false;
    this._awardGold(4);
    this._advanceNextWave();
    return true;
  }

  getRepairCost() {
    return 8 + this.repairCount * 4;
  }

  repairCoreInShop() {
    if (this.phase !== 'draft') return { ok: false, reason: 'Not in draft' };
    if (this.coreHp >= this.maxCoreHp) return { ok: false, reason: 'Core already full HP' };
    const cost = this.getRepairCost();
    if (this.gold < cost) return { ok: false, reason: `Need ${cost} Gold` };
    this.gold -= cost;
    this.repairCount += 1;
    this.coreHp += 1;
    return { ok: true, cost };
  }

  rerollDraftInShop() {
    if (this.phase !== 'draft') return { ok: false, reason: 'Not in draft' };
    if (this.gold < 4) return { ok: false, reason: 'Need 4 Gold' };
    this.gold -= 4;
    this._rollDraftOptions();
    return { ok: true };
  }

  _advanceNextWave() {
    this.phase = 'play';
    this.turn += 1;
    this.rerolledThisTurn = false;
    this._initWave(this.wave + 1);
    this._refillTray();
  }

  getEarnedShards() {
    return Math.max(2, Math.floor(this.score / 120) + this.wave * 3);
  }

  getShareText() {
    const baseMode = this.mode === 'daily' ? `Daily ${this.dateKey}` : 'Standard Run';
    const modeLabel = this.difficulty === 'hard' ? `${baseMode} (HARD)` : baseMode;
    const bars = [];
    for (let y = 0; y < this.gridSize; y++) {
      let row = '';
      for (let x = 0; x < this.gridSize; x++) {
        if (x === 3 && y === 3) row += '💠';
        else if (this.getEnemyAt(x, y)) row += '🟥';
        else if (this.grid[y][x]?.type === 'tile') {
          const nt = this.grid[y][x].nodeType;
          row += nt === 'pulse' ? '🟦' : nt === 'arc' ? '🟨' : nt === 'prism' ? '🟪' : '🟩';
        } else {
          row += '⬛';
        }
      }
      bars.push(row);
    }
    return [
      `ARCGRID // ${modeLabel}`,
      `Wave ${this.wave} | Score ${this.score} | Max Combo x${Math.max(1, this.maxCombo)}`,
      `Relics: ${this.relics.size} | Overloads: ${this.totalOverloads}`,
      ...bars,
    ].join('\n');
  }
}

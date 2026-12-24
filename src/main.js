import { AudioEngine } from './audio.js';
import { NODE_TYPES, RELICS, STARTER_CORES } from './data.js';
import { GameEngine, loadMeta, saveMeta } from './game.js';
import { GameRenderer } from './renderer.js';
import { getTodayKey } from './rng.js';

const audio = new AudioEngine();
const canvas = document.getElementById('gameCanvas');
const renderer = new GameRenderer(canvas, audio);

let meta = loadMeta();
let engine = null;
let dragState = null; // { pieceIndex, active }
let lastHover = null;
let selectedDifficulty = 'normal';

// DOM refs
const el = {
  modeBadge: document.getElementById('modeBadge'),
  hudWave: document.getElementById('hudWave'),
  hudScore: document.getElementById('hudScore'),
  hudCombo: document.getElementById('hudCombo'),
  hudGold: document.getElementById('hudGold'),
  hudHp: document.getElementById('hudHp'),
  btnMute: document.getElementById('btnMute'),
  btnHelp: document.getElementById('btnHelp'),
  btnMenu: document.getElementById('btnMenu'),
  traySlots: document.getElementById('traySlots'),
  pieceInfoStrip: document.getElementById('pieceInfoStrip'),
  btnRotate: document.getElementById('btnRotate'),
  btnReroll: document.getElementById('btnReroll'),
  rerollCost: document.getElementById('rerollCost'),
  nodeLegend: document.getElementById('nodeLegend'),
  relicCount: document.getElementById('relicCount'),
  relicList: document.getElementById('relicList'),
  metaShards: document.getElementById('metaShards'),
  metaBest: document.getElementById('metaBest'),
  metaStreak: document.getElementById('metaStreak'),
  startModal: document.getElementById('startModal'),
  modalShards: document.getElementById('modalShards'),
  coreGrid: document.getElementById('coreGrid'),
  dailyDateLabel: document.getElementById('dailyDateLabel'),
  btnPlayTutorial: document.getElementById('btnPlayTutorial'),
  btnPlayStandard: document.getElementById('btnPlayStandard'),
  btnPlayDaily: document.getElementById('btnPlayDaily'),
  btnDiffNormal: document.getElementById('btnDiffNormal'),
  btnDiffHard: document.getElementById('btnDiffHard'),
  tutorialBanner: document.getElementById('tutorialBanner'),
  tutorialText: document.getElementById('tutorialText'),
  btnSkipTutorial: document.getElementById('btnSkipTutorial'),
  draftModal: document.getElementById('draftModal'),
  draftWaveNum: document.getElementById('draftWaveNum'),
  draftGold: document.getElementById('draftGold'),
  draftGrid: document.getElementById('draftGrid'),
  btnShopRepair: document.getElementById('btnShopRepair'),
  btnShopReroll: document.getElementById('btnShopReroll'),
  btnShopSkip: document.getElementById('btnShopSkip'),
  gameOverModal: document.getElementById('gameOverModal'),
  goModeBadge: document.getElementById('goModeBadge'),
  goWave: document.getElementById('goWave'),
  goScore: document.getElementById('goScore'),
  goCombo: document.getElementById('goCombo'),
  goShards: document.getElementById('goShards'),
  sharePreview: document.getElementById('sharePreview'),
  btnCopyShare: document.getElementById('btnCopyShare'),
  btnPlayAgain: document.getElementById('btnPlayAgain'),
  helpModal: document.getElementById('helpModal'),
  btnCloseHelp: document.getElementById('btnCloseHelp'),
};

function getNodeGraphicSvg(nodeType, size = 18) {
  const nt = NODE_TYPES[nodeType] || NODE_TYPES.pulse;
  let inner = '';
  if (nodeType === 'pulse') {
    inner = `<polygon points="9,4 14,9 9,14 4,9" fill="none" stroke="${nt.color}" stroke-width="1.8"/>`;
  } else if (nodeType === 'arc') {
    inner = `<polygon points="10.5,3.5 5.5,9.5 9,9.5 7.5,14.5 12.5,8.5 9,8.5" fill="${nt.color}"/>`;
  } else if (nodeType === 'prism') {
    inner = `<polygon points="9,4.2 14,13.5 4,13.5" fill="none" stroke="${nt.color}" stroke-width="1.8"/>`;
  } else {
    inner = `<polygon points="9,4 13.3,6.5 13.3,11.5 9,14 4.7,11.5 4.7,6.5" fill="none" stroke="${nt.color}" stroke-width="1.8"/>`;
  }
  return `<svg class="node-svg" width="${size}" height="${size}" viewBox="0 0 18 18" aria-hidden="true">
    <rect x="1" y="1" width="16" height="16" rx="3.5" fill="${nt.face || '#f7f3eb'}" stroke="${nt.color}" stroke-width="1.6"/>
    ${inner}
  </svg>`;
}

function initLegend() {
  el.nodeLegend.innerHTML = '';
  for (const nt of Object.values(NODE_TYPES)) {
    const li = document.createElement('li');
    li.className = 'legend-item';
    li.innerHTML = `
      ${getNodeGraphicSvg(nt.id, 20)}
      <span><strong>${nt.name}:</strong> ${nt.short}</span>
    `;
    el.nodeLegend.appendChild(li);
  }
}

function updateMuteButton() {
  el.btnMute.textContent = audio.muted ? '🔇' : '🔊';
}

function renderMetaUI() {
  el.metaShards.textContent = String(meta.shards);
  el.metaBest.textContent = String(meta.bestScore);
  el.metaStreak.textContent = `${meta.dailyStreak} 🔥`;
  el.modalShards.textContent = String(meta.shards);
  el.dailyDateLabel.textContent = getTodayKey();
}

function renderCoreSelector() {
  el.coreGrid.innerHTML = '';
  for (const core of STARTER_CORES) {
    const unlocked = meta.unlockedCores.includes(core.id);
    const selected = meta.selectedCore === core.id;
    const btn = document.createElement('button');
    btn.className = `core-card ${selected ? 'selected' : ''}`;
    btn.innerHTML = `
      <strong>${core.name}</strong>
      <span>${core.desc}</span>
      <span>${unlocked ? (selected ? '✓ Selected' : 'Click to Select') : `🔒 Unlock (${core.cost} 💎)`}</span>
    `;
    btn.addEventListener('click', () => {
      audio.unlock();
      if (unlocked) {
        meta.selectedCore = core.id;
        saveMeta(meta);
        audio.playSelect();
        renderCoreSelector();
      } else if (meta.shards >= core.cost) {
        meta.shards -= core.cost;
        meta.unlockedCores.push(core.id);
        meta.selectedCore = core.id;
        saveMeta(meta);
        audio.playUpgrade();
        renderMetaUI();
        renderCoreSelector();
      }
    });
    el.coreGrid.appendChild(btn);
  }
}

function renderPieceInfoStrip() {
  if (!engine || !el.pieceInfoStrip) return;
  const piece = engine.tray[engine.selectedTrayIndex];
  if (!piece) {
    el.pieceInfoStrip.innerHTML = '<span class="muted">Select a piece to inspect its Nodes.</span>';
    return;
  }
  el.pieceInfoStrip.innerHTML = '';
  const unique = [...new Set(piece.nodes)];
  for (const ntKey of unique) {
    const nt = NODE_TYPES[ntKey];
    if (!nt) continue;
    const chip = document.createElement('span');
    chip.className = 'info-chip';
    chip.style.borderColor = nt.color;
    chip.innerHTML = `${getNodeGraphicSvg(ntKey, 18)} <strong>${nt.name}:</strong> ${nt.short}`;
    el.pieceInfoStrip.appendChild(chip);
  }
}

function renderTray() {
  el.traySlots.innerHTML = '';
  if (!engine) return;
  renderPieceInfoStrip();

  engine.tray.forEach((piece, idx) => {
    const slot = document.createElement('div');
    slot.className = `tray-slot ${!piece ? 'empty' : ''} ${engine.selectedTrayIndex === idx && piece ? 'selected' : ''}`;
    slot.innerHTML = `<span class="slot-key">${idx + 1}</span>`;

    if (piece) {
      const mini = document.createElement('canvas');
      mini.width = 76;
      mini.height = 76;
      const mctx = mini.getContext('2d');
      let maxX = 0;
      let maxY = 0;
      for (const [cx, cy] of piece.cells) {
        if (cx > maxX) maxX = cx;
        if (cy > maxY) maxY = cy;
      }
      const cols = maxX + 1;
      const rows = maxY + 1;
      const size = Math.min(20, Math.floor(60 / Math.max(cols, rows)));
      const ox = (76 - cols * size) / 2;
      const oy = (76 - rows * size) / 2;

      piece.cells.forEach(([cx, cy], i) => {
        const nodeKey = piece.nodes[i];
        const nt = NODE_TYPES[nodeKey] || NODE_TYPES.pulse;
        mctx.fillStyle = nt.face || '#f7f3eb';
        mctx.strokeStyle = nt.color;
        mctx.lineWidth = 2;
        const rx = ox + cx * size + 1;
        const ry = oy + cy * size + 1;
        const s = size - 2;
        mctx.fillRect(rx, ry, s, s);
        mctx.strokeRect(rx, ry, s, s);

        // Draw matching node icon inside mini cell
        const mcx = rx + s / 2;
        const mcy = ry + s / 2;
        const ir = s * 0.28;
        mctx.lineWidth = 1.5;
        mctx.fillStyle = nt.color;
        mctx.beginPath();
        if (nodeKey === 'pulse') {
          mctx.moveTo(mcx, mcy - ir);
          mctx.lineTo(mcx + ir, mcy);
          mctx.lineTo(mcx, mcy + ir);
          mctx.lineTo(mcx - ir, mcy);
          mctx.closePath();
          mctx.stroke();
        } else if (nodeKey === 'arc') {
          mctx.moveTo(mcx + 1.5, mcy - ir);
          mctx.lineTo(mcx - 2.5, mcy + 0.5);
          mctx.lineTo(mcx + 0.5, mcy + 0.5);
          mctx.lineTo(mcx - 1.5, mcy + ir);
          mctx.lineTo(mcx + 2.5, mcy - 0.5);
          mctx.lineTo(mcx - 0.5, mcy - 0.5);
          mctx.closePath();
          mctx.fill();
        } else if (nodeKey === 'prism') {
          mctx.moveTo(mcx, mcy - ir);
          mctx.lineTo(mcx + ir, mcy + ir * 0.85);
          mctx.lineTo(mcx - ir, mcy + ir * 0.85);
          mctx.closePath();
          mctx.stroke();
        } else {
          for (let k = 0; k < 6; k++) {
            const ang = (Math.PI / 3) * k - Math.PI / 6;
            const px = mcx + Math.cos(ang) * ir;
            const py = mcy + Math.sin(ang) * ir;
            if (k === 0) mctx.moveTo(px, py);
            else mctx.lineTo(px, py);
          }
          mctx.closePath();
          mctx.stroke();
        }
      });

      slot.appendChild(mini);

      const uniqueNames = [...new Set(piece.nodes.map((n) => NODE_TYPES[n]?.name || n))];
      const label = document.createElement('span');
      label.className = 'slot-node-label';
      label.textContent = uniqueNames.join(' + ');
      slot.appendChild(label);

      slot.addEventListener('pointerdown', (ev) => {
        if (engine.phase !== 'play') return;
        audio.unlock();
        engine.selectTrayPiece(idx);
        audio.playSelect();
        dragState = { pieceIndex: idx, active: true };
        renderTray();
      });
    }

    el.traySlots.appendChild(slot);
  });

  const rCost = engine.getRerollCost();
  el.rerollCost.textContent = rCost === 0 ? '(FREE)' : `(${rCost} Gold)`;
  el.btnReroll.disabled = engine.phase !== 'play' || engine.gold < rCost;
  el.btnRotate.disabled = engine.phase !== 'play' || !engine.tray[engine.selectedTrayIndex];
}

function renderHUD() {
  if (!engine) return;
  const tut = engine.getTutorialState();
  if (tut.active) {
    el.tutorialBanner.classList.remove('hidden');
    el.tutorialText.textContent = tut.banner;
  } else {
    el.tutorialBanner.classList.add('hidden');
  }

  const baseLabel = engine.mode === 'daily' ? `DAILY ${engine.dateKey}` : 'STANDARD';
  el.modeBadge.textContent = tut.active
    ? 'TUTORIAL'
    : engine.difficulty === 'hard'
      ? `${baseLabel} • HARD`
      : baseLabel;
  el.modeBadge.className = `badge ${engine.mode === 'daily' && !tut.active ? 'daily' : ''}`;
  el.hudWave.textContent = String(engine.wave);
  el.hudScore.textContent = String(engine.score);
  el.hudCombo.textContent = `x${engine.combo}`;
  el.hudGold.textContent = String(engine.gold);
  el.hudHp.textContent = engine.shield > 0
    ? `${engine.coreHp}/${engine.maxCoreHp} (+${engine.shield}🛡)`
    : `${engine.coreHp}/${engine.maxCoreHp}`;

  el.relicCount.textContent = `(${engine.relics.size})`;
  if (engine.relics.size === 0) {
    el.relicList.innerHTML = '<span class="muted">Clear Wave 1 to draft a Relic.</span>';
  } else {
    el.relicList.innerHTML = '';
    for (const id of engine.relics) {
      const r = RELICS.find((item) => item.id === id);
      if (!r) continue;
      const pill = document.createElement('span');
      pill.className = 'relic-pill';
      pill.style.borderColor = r.color;
      pill.title = r.desc;
      pill.textContent = r.name;
      el.relicList.appendChild(pill);
    }
  }
}

function openDraftModal() {
  el.draftWaveNum.textContent = String(engine.wave);
  el.draftGold.textContent = String(engine.gold);
  const repairCost = engine.getRepairCost();
  el.btnShopRepair.textContent = `❤️ Repair +1 Core HP (${repairCost} Gold)`;
  el.btnShopRepair.disabled = engine.gold < repairCost || engine.coreHp >= engine.maxCoreHp;
  el.btnShopReroll.disabled = engine.gold < 4;

  el.draftGrid.innerHTML = '';
  for (const r of engine.draftOptions) {
    const card = document.createElement('button');
    card.className = 'draft-card';
    card.innerHTML = `
      <span class="draft-tag" style="color:${r.color}">${r.tag}</span>
      <strong>${r.name}</strong>
      <p>${r.desc}</p>
    `;
    card.addEventListener('click', () => {
      audio.playUpgrade();
      engine.pickRelic(r.id);
      el.draftModal.classList.add('hidden');
      syncAll();
    });
    el.draftGrid.appendChild(card);
  }
  el.draftModal.classList.remove('hidden');
}

function handleGameOver() {
  const shards = engine.getEarnedShards();
  meta.shards += shards;
  meta.gamesPlayed += 1;
  if (engine.score > meta.bestScore) meta.bestScore = engine.score;
  if (engine.wave > meta.bestWave) meta.bestWave = engine.wave;

  if (engine.mode === 'daily') {
    const today = getTodayKey();
    if (meta.dailyLastDate !== today) {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yKey = getTodayKey(yesterday);
      meta.dailyStreak = meta.dailyLastDate === yKey ? meta.dailyStreak + 1 : 1;
      meta.dailyLastDate = today;
      meta.dailyBestScore = engine.score;
    } else if (engine.score > meta.dailyBestScore) {
      meta.dailyBestScore = engine.score;
    }
  }

  saveMeta(meta);
  renderMetaUI();

  el.goModeBadge.textContent = engine.mode === 'daily' ? `DAILY ${engine.dateKey}` : 'STANDARD';
  el.goWave.textContent = String(engine.wave);
  el.goScore.textContent = String(engine.score);
  el.goCombo.textContent = `x${Math.max(1, engine.maxCombo)}`;
  el.goShards.textContent = `+${shards} 💎`;
  el.sharePreview.textContent = engine.getShareText();
  el.btnCopyShare.textContent = '📋 Copy Share Card';
  el.gameOverModal.classList.remove('hidden');
}

function syncAll() {
  renderHUD();
  renderTray();
  if (lastHover && engine && engine.phase === 'play') {
    const preview = engine.previewPlacement(engine.selectedTrayIndex, lastHover.x, lastHover.y);
    renderer.setHover(lastHover, preview);
  } else {
    renderer.setHover(null, null);
  }
}

function startRun(mode, tutorial = false) {
  audio.unlock();
  engine = new GameEngine({
    mode,
    tutorial,
    difficulty: tutorial ? 'normal' : selectedDifficulty,
    coreId: meta.selectedCore || 'standard',
    dateKey: getTodayKey(),
  });
  renderer.setEngine(engine);
  el.startModal.classList.add('hidden');
  el.draftModal.classList.add('hidden');
  el.gameOverModal.classList.add('hidden');
  syncAll();
}

function attemptPlaceAt(gx, gy) {
  if (!engine || engine.phase !== 'play') return;
  const wasTut = engine.tutorialActive;
  const res = engine.placePiece(engine.selectedTrayIndex, gx, gy);
  if (!res.ok) return;
  renderer.triggerEvents(res.events);
  lastHover = null;
  renderer.setHover(null, null);
  syncAll();

  if (engine.phase === 'draft') {
    if (wasTut && !meta.tutorialDone) {
      meta.tutorialDone = true;
      saveMeta(meta);
    }
    setTimeout(() => openDraftModal(), 260);
  } else if (engine.phase === 'gameover') {
    setTimeout(() => handleGameOver(), 360);
  }
}

// Canvas pointer interactions
canvas.addEventListener('pointermove', (ev) => {
  if (!engine || engine.phase !== 'play') return;
  const cell = renderer.screenToGrid(ev.clientX, ev.clientY);
  lastHover = cell;
  if (cell) {
    const preview = engine.previewPlacement(engine.selectedTrayIndex, cell.x, cell.y);
    renderer.setHover(cell, preview);
  } else {
    renderer.setHover(null, null);
  }
});

canvas.addEventListener('pointerleave', () => {
  lastHover = null;
  renderer.setHover(null, null);
});

canvas.addEventListener('pointerdown', (ev) => {
  if (!engine || engine.phase !== 'play') return;
  audio.unlock();
  if (ev.button === 2) {
    engine.rotatePiece();
    audio.playRotate();
    syncAll();
    return;
  }
  const cell = renderer.screenToGrid(ev.clientX, ev.clientY);
  if (cell) {
    attemptPlaceAt(cell.x, cell.y);
  }
});

canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

window.addEventListener('pointermove', (ev) => {
  if (!dragState || !dragState.active || !engine || engine.phase !== 'play') return;
  const cell = renderer.screenToGrid(ev.clientX, ev.clientY);
  lastHover = cell;
  if (cell) {
    const preview = engine.previewPlacement(dragState.pieceIndex, cell.x, cell.y);
    renderer.setHover(cell, preview);
  } else {
    renderer.setHover(null, null);
  }
});

window.addEventListener('pointerup', (ev) => {
  if (!dragState || !dragState.active) return;
  const cell = renderer.screenToGrid(ev.clientX, ev.clientY);
  dragState = null;
  if (cell && engine && engine.phase === 'play') {
    attemptPlaceAt(cell.x, cell.y);
  }
});

// Buttons & Keyboard
el.btnRotate.addEventListener('click', () => {
  if (!engine || engine.phase !== 'play') return;
  engine.rotatePiece();
  audio.playRotate();
  syncAll();
});

el.btnReroll.addEventListener('click', () => {
  if (!engine || engine.phase !== 'play') return;
  const res = engine.rerollTray();
  if (res.ok) {
    audio.playSelect();
    syncAll();
  }
});

el.btnMute.addEventListener('click', () => {
  audio.toggleMute();
  updateMuteButton();
});

el.btnHelp.addEventListener('click', () => el.helpModal.classList.remove('hidden'));
el.btnCloseHelp.addEventListener('click', () => el.helpModal.classList.add('hidden'));
el.btnMenu.addEventListener('click', () => {
  renderMetaUI();
  renderCoreSelector();
  el.startModal.classList.remove('hidden');
});

el.btnDiffNormal.addEventListener('click', () => {
  selectedDifficulty = 'normal';
  el.btnDiffNormal.classList.add('selected');
  el.btnDiffHard.classList.remove('selected');
  audio.playSelect();
});
el.btnDiffHard.addEventListener('click', () => {
  selectedDifficulty = 'hard';
  el.btnDiffHard.classList.add('selected');
  el.btnDiffNormal.classList.remove('selected');
  audio.playSelect();
});

el.btnPlayTutorial.addEventListener('click', () => startRun('standard', true));
el.btnPlayStandard.addEventListener('click', () => startRun('standard', false));
el.btnPlayDaily.addEventListener('click', () => startRun('daily', false));
el.btnSkipTutorial.addEventListener('click', () => {
  if (!engine) return;
  engine.skipTutorial();
  meta.tutorialDone = true;
  saveMeta(meta);
  audio.playSelect();
  syncAll();
});

el.btnShopRepair.addEventListener('click', () => {
  const res = engine.repairCoreInShop();
  if (res.ok) {
    audio.playUpgrade();
    renderHUD();
    openDraftModal();
  }
});

el.btnShopReroll.addEventListener('click', () => {
  const res = engine.rerollDraftInShop();
  if (res.ok) {
    audio.playSelect();
    renderHUD();
    openDraftModal();
  }
});

el.btnShopSkip.addEventListener('click', () => {
  audio.playSelect();
  engine.skipDraft();
  el.draftModal.classList.add('hidden');
  syncAll();
});

el.btnCopyShare.addEventListener('click', async () => {
  if (!engine) return;
  try {
    await navigator.clipboard.writeText(engine.getShareText());
    el.btnCopyShare.textContent = '✓ Copied!';
  } catch {
    el.btnCopyShare.textContent = 'Select & Copy Above';
  }
});

el.btnPlayAgain.addEventListener('click', () => {
  startRun(engine ? engine.mode : 'standard');
});

window.addEventListener('keydown', (ev) => {
  if (!engine || engine.phase !== 'play') return;
  if (ev.key === 'r' || ev.key === 'R') {
    engine.rotatePiece();
    audio.playRotate();
    syncAll();
  } else if (ev.key === '1' || ev.key === '2' || ev.key === '3') {
    const idx = Number(ev.key) - 1;
    if (engine.selectTrayPiece(idx)) {
      audio.playSelect();
      syncAll();
    }
  } else if (ev.code === 'Space') {
    ev.preventDefault();
    const res = engine.rerollTray();
    if (res.ok) {
      audio.playSelect();
      syncAll();
    }
  }
});

window.addEventListener('resize', () => renderer.resize());

// Boot
initLegend();
updateMuteButton();
renderMetaUI();
renderCoreSelector();
renderer.start();

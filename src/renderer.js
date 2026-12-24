import { NODE_TYPES, GRID_SIZE } from './data.js';

export class GameRenderer {
  constructor(canvas, audio) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.audio = audio;

    this.boardSize = 490;
    this.pad = 30;
    this.padRight = 12;
    this.cellSize = 64;
    this.dpr = 1;

    this.beams = [];
    this.arcs = [];
    this.particles = [];
    this.floats = [];
    this.shake = 0;

    this.hoverCell = null; // { x, y }
    this.preview = null;
    this.engine = null;

    this._raf = null;
    this.resize();
  }

  setEngine(engine) {
    this.engine = engine;
  }

  setHover(cell, preview) {
    this.hoverCell = cell;
    this.preview = preview;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const cssSize = Math.max(280, Math.floor(Math.min(rect.width || 500, rect.height || 500)));
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.floor(cssSize * this.dpr);
    this.canvas.height = Math.floor(cssSize * this.dpr);
    this.boardSize = cssSize;
    this.pad = Math.round(cssSize * 0.062);
    this.padRight = Math.round(cssSize * 0.024);
    this.cellSize = (cssSize - this.pad - this.padRight) / GRID_SIZE;
  }

  screenToGrid(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left - this.pad;
    const y = clientY - rect.top - this.pad;
    const gx = Math.floor(x / this.cellSize);
    const gy = Math.floor(y / this.cellSize);
    if (gx < 0 || gy < 0 || gx >= GRID_SIZE || gy >= GRID_SIZE) return null;
    return { x: gx, y: gy };
  }

  _cellCenter(gx, gy) {
    return {
      x: this.pad + (gx + 0.5) * this.cellSize,
      y: this.pad + (gy + 0.5) * this.cellSize,
    };
  }

  _spawnParticles(gx, gy, color, count = 10) {
    const c = this._cellCenter(gx, gy);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.2 + Math.random() * 3.2;
      this.particles.push({
        x: c.x,
        y: c.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        decay: 0.025 + Math.random() * 0.02,
        size: 2 + Math.random() * 2.8,
        color,
      });
    }
  }

  triggerEvents(events) {
    if (!events || events.length === 0) return;
    let beamStep = 0;

    for (const ev of events) {
      if (ev.type === 'place') {
        this.audio?.playPlace();
        for (const c of ev.cells) {
          const nt = NODE_TYPES[c.nodeType];
          this._spawnParticles(c.x, c.y, nt ? nt.color : '#d4a02c', 5);
        }
      } else if (ev.type === 'beam') {
        if (ev.superchain) {
          this.audio?.playSuperchain();
          this.shake = Math.max(this.shake, 8);
        } else {
          this.audio?.playOverloadStep(beamStep++);
          this.shake = Math.max(this.shake, 3.5);
        }
        this.beams.push({
          kind: ev.kind,
          index: ev.index,
          dmg: ev.dmg,
          superchain: ev.superchain,
          life: 1,
        });
      } else if (ev.type === 'arc' || ev.type === 'bolt') {
        const p1 = this._cellCenter(ev.x1, ev.y1);
        const p2 = this._cellCenter(ev.x2, ev.y2);
        this.arcs.push({
          x1: p1.x,
          y1: p1.y,
          x2: p2.x,
          y2: p2.y,
          color: ev.type === 'arc' ? '#f5d061' : '#93c5fd',
          life: 1,
        });
      } else if (ev.type === 'hit') {
        this.audio?.playHit();
        this._spawnParticles(ev.x, ev.y, '#fef3c7', 6);
      } else if (ev.type === 'kill') {
        this.audio?.playEnemyDie();
        this._spawnParticles(ev.x, ev.y, ev.color || '#c8372d', 15);
      } else if (ev.type === 'explosion') {
        this._spawnParticles(ev.x, ev.y, '#f5d061', 18);
        this.shake = Math.max(this.shake, 5.5);
      } else if (ev.type === 'core_hit') {
        this.audio?.playCoreDamage();
        this.shake = Math.max(this.shake, 10);
        this._spawnParticles(3, 3, '#c8372d', 16);
      } else if (ev.type === 'wave_clear') {
        this.audio?.playUpgrade();
      } else if (ev.type === 'gameover') {
        this.audio?.playGameOver();
      } else if (ev.type === 'float') {
        const c = this._cellCenter(ev.x, ev.y);
        this.floats.push({
          x: c.x,
          y: c.y - this.cellSize * 0.15,
          text: ev.text,
          color: ev.color || '#fef3c7',
          life: 1,
        });
      }
    }
  }

  start() {
    if (this._raf) return;
    const loop = (t) => {
      this._draw(t * 0.001);
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  stop() {
    if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = null;
    }
  }

  _draw(time) {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Carved dark walnut board surface
    ctx.fillStyle = '#241d18';
    ctx.fillRect(0, 0, this.boardSize, this.boardSize);

    // Subtle horizontal wood-grain lines
    ctx.strokeStyle = 'rgba(255, 235, 205, 0.03)';
    ctx.lineWidth = 1;
    for (let gy = 8; gy < this.boardSize; gy += 14) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(this.boardSize, gy + ((gy % 28 === 0) ? 1.5 : -1.5));
      ctx.stroke();
    }

    // Warm antique-brass inner border around playfield
    ctx.strokeStyle = 'rgba(212, 160, 44, 0.28)';
    ctx.lineWidth = 1.5;
    this._roundRect(ctx, this.pad - 2, this.pad - 2, GRID_SIZE * this.cellSize + 4, GRID_SIZE * this.cellSize + 4, 10);
    ctx.stroke();

    // Screen shake
    if (this.shake > 0.2) {
      const sx = (Math.random() - 0.5) * this.shake;
      const sy = (Math.random() - 0.5) * this.shake;
      ctx.translate(sx, sy);
      this.shake *= 0.85;
    } else {
      this.shake = 0;
    }

    const cs = this.cellSize;
    const pad = this.pad;

    // Draw recessed walnut cell sockets
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const rx = pad + x * cs;
        const ry = pad + y * cs;
        const isCenterAxis = x === 3 || y === 3;
        ctx.fillStyle = isCenterAxis ? '#2b221b' : '#1a1410';
        this._roundRect(ctx, rx + 2.5, ry + 2.5, cs - 5, cs - 5, 8);
        ctx.fill();

        ctx.strokeStyle = isCenterAxis ? 'rgba(212, 160, 44, 0.22)' : 'rgba(255, 238, 214, 0.07)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    if (!this.engine) {
      ctx.restore();
      return;
    }

    // Draw row & column fill counters (e.g. 6/7) along top and left gutters
    const counts = this.engine.getLineCounts();
    ctx.save();
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const pulseAlpha = 0.78 + 0.22 * Math.sin(time * 6);
    for (let i = 0; i < GRID_SIZE; i++) {
      const rc = counts.rows[i];
      const ry = pad + (i + 0.5) * cs;
      ctx.fillStyle = rc === 6 ? `rgba(245, 208, 97, ${pulseAlpha})` : rc === 5 ? '#e2a84b' : '#9c8d7e';
      ctx.fillText(`${rc}/7`, pad * 0.5, ry);

      const cc = counts.cols[i];
      const cx = pad + (i + 0.5) * cs;
      ctx.fillStyle = cc === 6 ? `rgba(245, 208, 97, ${pulseAlpha})` : cc === 5 ? '#e2a84b' : '#9c8d7e';
      ctx.fillText(`${cc}/7`, cx, pad * 0.5);
    }
    ctx.restore();

    // Tutorial target highlight (molten gold)
    const tut = this.engine.getTutorialState();
    if (tut.active && tut.target) {
      const t = tut.target;
      const highlightCells = tut.step === 2 && !t.needRotate
        ? [[t.x, t.y], [t.x, t.y + 1]]
        : [[t.x, t.y]];
      const pulse = 0.22 + 0.16 * Math.sin(time * 6.5);

      ctx.save();
      ctx.fillStyle = `rgba(245, 208, 97, ${pulse})`;
      ctx.strokeStyle = '#f5d061';
      ctx.lineWidth = 2.5;
      for (const [hx, hy] of highlightCells) {
        const rx = pad + hx * cs + 2;
        const ry = pad + hy * cs + 2;
        this._roundRect(ctx, rx, ry, cs - 4, cs - 4, 8);
        ctx.fill();
        ctx.stroke();
      }

      const anchor = this._cellCenter(t.x, t.y);
      const badgeText = t.needRotate ? 'PRESS R TO ROTATE' : 'CLICK HERE!';
      ctx.font = 'bold 11px system-ui, sans-serif';
      const tw = ctx.measureText(badgeText).width + 14;
      const bx = Math.min(this.boardSize - tw - 6, Math.max(pad, anchor.x - tw / 2));
      const by = Math.max(pad + 2, anchor.y - cs * 0.72);
      ctx.fillStyle = '#241d18';
      ctx.strokeStyle = '#f5d061';
      ctx.lineWidth = 1.5;
      this._roundRect(ctx, bx, by, tw, 20, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, bx + tw / 2, by + 10.5);
      ctx.restore();
    }

    // Highlight incoming Overload preview lines (molten gold)
    if (this.preview && this.preview.valid && (this.preview.completedRows.length > 0 || this.preview.completedCols.length > 0)) {
      const pulse = 0.2 + 0.1 * Math.sin(time * 7);
      ctx.fillStyle = `rgba(245, 208, 97, ${pulse})`;
      ctx.strokeStyle = 'rgba(245, 208, 97, 0.92)';
      ctx.lineWidth = 2;

      for (const r of this.preview.completedRows) {
        const ry = pad + r * cs + 2;
        this._roundRect(ctx, pad + 2, ry, GRID_SIZE * cs - 4, cs - 4, 8);
        ctx.fill();
        ctx.stroke();
      }
      for (const c of this.preview.completedCols) {
        const rx = pad + c * cs + 2;
        this._roundRect(ctx, rx, pad + 2, cs - 4, GRID_SIZE * cs - 4, 8);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Draw Brushed Brass Core at (3,3)
    this._drawCore(ctx, 3, 3, time);

    // Draw placed ceramic tiles
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const cell = this.engine.grid[y][x];
        if (cell && cell.type === 'tile') {
          this._drawNodeTile(ctx, x, y, cell.nodeType, 1);
        }
      }
    }

    // Draw lacquer enemy stones + telegraphed intent arrows
    for (const enemy of this.engine.enemies) {
      this._drawEnemy(ctx, enemy, time);
    }

    // Draw placement ghost preview
    if (this.preview && this.preview.cells.length > 0) {
      for (const c of this.preview.cells) {
        if (c.x < 0 || c.y < 0 || c.x >= GRID_SIZE || c.y >= GRID_SIZE) continue;
        if (this.preview.valid) {
          this._drawNodeTile(ctx, c.x, c.y, c.nodeType, 0.56);
          const rx = pad + c.x * cs + 3;
          const ry = pad + c.y * cs + 3;
          ctx.strokeStyle = '#f5d061';
          ctx.lineWidth = 2;
          this._roundRect(ctx, rx, ry, cs - 6, cs - 6, 8);
          ctx.stroke();
        } else {
          const rx = pad + c.x * cs + 3;
          const ry = pad + c.y * cs + 3;
          ctx.fillStyle = 'rgba(200, 55, 45, 0.36)';
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)';
          ctx.lineWidth = 2;
          this._roundRect(ctx, rx, ry, cs - 6, cs - 6, 8);
          ctx.fill();
          ctx.stroke();
        }
      }

      if (this.preview.valid && (this.preview.completedRows.length > 0 || this.preview.completedCols.length > 0)) {
        const total = this.preview.completedRows.length + this.preview.completedCols.length;
        const anchor = this.preview.cells[0];
        const center = this._cellCenter(anchor.x, anchor.y);
        const label = `OVERLOAD x${total}! (~${this.preview.estimatedDamage} DMG)`;
        ctx.font = 'bold 12px system-ui, sans-serif';
        const tw = ctx.measureText(label).width + 16;
        const bx = Math.min(this.boardSize - tw - 6, Math.max(6, center.x - tw / 2));
        const by = Math.max(8, center.y - cs * 0.72);
        ctx.fillStyle = '#241d18';
        ctx.strokeStyle = '#f5d061';
        ctx.lineWidth = 1.5;
        this._roundRect(ctx, bx, by, tw, 22, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fef3c7';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, bx + tw / 2, by + 11.5);
      }
    }

    // FX: Molten Gold Kintsugi Beams
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      ctx.save();
      ctx.globalAlpha = b.life;
      ctx.fillStyle = b.superchain ? '#fef08a' : '#f5d061';
      ctx.shadowColor = '#d4a02c';
      ctx.shadowBlur = b.superchain ? 22 : 14;
      if (b.kind === 'row') {
        const cy = pad + (b.index + 0.5) * cs;
        const h = cs * 0.4 * b.life;
        ctx.fillRect(pad, cy - h / 2, GRID_SIZE * cs, h);
      } else {
        const cx = pad + (b.index + 0.5) * cs;
        const w = cs * 0.4 * b.life;
        ctx.fillRect(cx - w / 2, pad, w, GRID_SIZE * cs);
      }
      ctx.restore();
      b.life -= 0.055;
      if (b.life <= 0) this.beams.splice(i, 1);
    }

    // FX: Lightning Arcs & Pulse Bolts
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i];
      ctx.save();
      ctx.globalAlpha = a.life;
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 3;
      ctx.shadowColor = a.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(a.x1, a.y1);
      const midX = (a.x1 + a.x2) / 2 + (Math.random() - 0.5) * 14;
      const midY = (a.y1 + a.y2) / 2 + (Math.random() - 0.5) * 14;
      ctx.lineTo(midX, midY);
      ctx.lineTo(a.x2, a.y2);
      ctx.stroke();
      ctx.restore();
      a.life -= 0.07;
      if (a.life <= 0) this.arcs.splice(i, 1);
    }

    // FX: Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      ctx.save();
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= p.decay;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    // FX: Floating text
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      ctx.save();
      ctx.globalAlpha = Math.min(1, f.life * 1.3);
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1a1410';
      ctx.fillText(f.text, f.x + 1, f.y + 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
      f.y -= 0.7;
      f.life -= 0.022;
      if (f.life <= 0) this.floats.splice(i, 1);
    }

    ctx.restore();
  }

  _drawCore(ctx, gx, gy, time) {
    const c = this._cellCenter(gx, gy);
    const r = this.cellSize * 0.37;
    const pulse = 1 + 0.04 * Math.sin(time * 3.5);

    ctx.save();
    ctx.shadowColor = 'rgba(212, 160, 44, 0.45)';
    ctx.shadowBlur = 12;

    // Embossed bronze outer rim
    ctx.strokeStyle = this.engine.shield > 0 ? '#fef3c7' : '#d4a02c';
    ctx.lineWidth = this.engine.shield > 0 ? 4 : 2.5;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r * pulse, 0, Math.PI * 2);
    ctx.stroke();

    // Brushed antique brass inner disc
    const grad = ctx.createRadialGradient(c.x - r * 0.25, c.y - r * 0.25, 2, c.x, c.y, r);
    grad.addColorStop(0, '#fef3c7');
    grad.addColorStop(0.55, '#d4a02c');
    grad.addColorStop(1, '#8a5f14');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r * 0.8, 0, Math.PI * 2);
    ctx.fill();

    // Espresso HP numeral
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#1c1510';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${this.engine.coreHp}`, c.x, c.y + 0.5);
    ctx.restore();
  }

  _drawNodeTile(ctx, gx, gy, nodeType, alpha = 1) {
    const def = NODE_TYPES[nodeType] || NODE_TYPES.pulse;
    const rx = this.pad + gx * this.cellSize + 4;
    const ry = this.pad + gy * this.cellSize + 4;
    const size = this.cellSize - 8;
    const cx = rx + size / 2;
    const cy = ry + size / 2 - 1;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Drop shadow into walnut socket
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    this._roundRect(ctx, rx, ry + 2, size, size, 8);
    ctx.fill();

    // 3D ceramic bottom bevel lip
    ctx.fillStyle = def.lip || def.color;
    this._roundRect(ctx, rx, ry + 1, size, size - 1, 8);
    ctx.fill();

    // Glazed ivory face
    ctx.fillStyle = def.face || '#f7f3eb';
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 2;
    this._roundRect(ctx, rx, ry, size, size - 3, 7);
    ctx.fill();
    ctx.stroke();

    // Top-edge porcelain sheen
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rx + 6, ry + 2);
    ctx.lineTo(rx + size - 6, ry + 2);
    ctx.stroke();

    // Geometric node glyph
    ctx.strokeStyle = def.color;
    ctx.fillStyle = def.color;
    ctx.lineWidth = 2.2;
    const ir = size * 0.23;

    if (nodeType === 'pulse') {
      ctx.beginPath();
      ctx.moveTo(cx, cy - ir);
      ctx.lineTo(cx + ir, cy);
      ctx.lineTo(cx, cy + ir);
      ctx.lineTo(cx - ir, cy);
      ctx.closePath();
      ctx.stroke();
    } else if (nodeType === 'arc') {
      ctx.beginPath();
      ctx.moveTo(cx + 3, cy - ir);
      ctx.lineTo(cx - 5, cy + 1);
      ctx.lineTo(cx + 1, cy + 1);
      ctx.lineTo(cx - 3, cy + ir);
      ctx.lineTo(cx + 6, cy - 1);
      ctx.lineTo(cx, cy - 1);
      ctx.closePath();
      ctx.fill();
    } else if (nodeType === 'prism') {
      ctx.beginPath();
      ctx.moveTo(cx, cy - ir);
      ctx.lineTo(cx + ir, cy + ir * 0.85);
      ctx.lineTo(cx - ir, cy + ir * 0.85);
      ctx.closePath();
      ctx.stroke();
    } else {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI / 3) * i - Math.PI / 6;
        const px = cx + Math.cos(ang) * ir;
        const py = cy + Math.sin(ang) * ir;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawEnemy(ctx, enemy, time) {
    const c = this._cellCenter(enemy.x, enemy.y);
    const r = this.cellSize * (enemy.type === 'boss' ? 0.37 : 0.3);

    ctx.save();

    // Telegraphed intent arrow
    if (enemy.nextPos && !enemy.nextPos.wait && !enemy.nextPos.blocked) {
      const target = this._cellCenter(enemy.nextPos.x, enemy.nextPos.y);
      const dx = target.x - c.x;
      const dy = target.y - c.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const startX = c.x + ux * (r + 2);
      const startY = c.y + uy * (r + 2);
      const endX = c.x + ux * (this.cellSize * 0.52);
      const endY = c.y + uy * (this.cellSize * 0.52);

      ctx.strokeStyle = enemy.nextPos.attackCore ? '#f5d061' : '#e05a47';
      ctx.lineWidth = enemy.nextPos.attackCore ? 3 : 2.2;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();

      const head = 6;
      const angle = Math.atan2(dy, dx);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.moveTo(endX, endY);
      ctx.lineTo(endX - head * Math.cos(angle - 0.55), endY - head * Math.sin(angle - 0.55));
      ctx.lineTo(endX - head * Math.cos(angle + 0.55), endY - head * Math.sin(angle + 0.55));
      ctx.closePath();
      ctx.fill();

      // Double chevron for 2-tile sprinters (Raider)
      if ((enemy.speed || 1) >= 2) {
        const midX = endX - ux * 5.5;
        const midY = endY - uy * 5.5;
        ctx.beginPath();
        ctx.moveTo(midX, midY);
        ctx.lineTo(midX - head * Math.cos(angle - 0.55), midY - head * Math.sin(angle - 0.55));
        ctx.lineTo(midX - head * Math.cos(angle + 0.55), midY - head * Math.sin(angle + 0.55));
        ctx.closePath();
        ctx.fill();
      }
    }

    const wobble = Math.sin(time * 4.5 + enemy.id) * 1;
    const lacquerColors = {
      drone: '#c8372d',
      raider: '#d97706',
      brute: '#c2571a',
      splitter: '#7b3460',
      shield: '#355c7d',
      boss: '#991b1b',
    };
    const fillHex = lacquerColors[enemy.type] || '#c8372d';

    if (enemy.nextPos?.attackCore) {
      const dangerPulse = 0.4 + 0.3 * Math.sin(time * 8);
      ctx.strokeStyle = `rgba(245, 208, 97, ${dangerPulse})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(c.x, c.y + wobble, r + 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Lacquer stone drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.beginPath();
    ctx.arc(c.x, c.y + wobble + 2.5, r * 0.9, 0, Math.PI * 2);
    ctx.fill();

    // Lacquer stone body
    ctx.fillStyle = fillHex;
    ctx.strokeStyle = '#f5e6d3';
    ctx.lineWidth = 1.8;

    ctx.beginPath();
    if (enemy.type === 'drone') {
      ctx.arc(c.x, c.y + wobble, r * 0.84, 0, Math.PI * 2);
    } else if (enemy.type === 'raider') {
      ctx.moveTo(c.x, c.y - r * 1.05 + wobble);
      ctx.lineTo(c.x + r * 0.92, c.y + r * 0.82 + wobble);
      ctx.lineTo(c.x - r * 0.92, c.y + r * 0.82 + wobble);
      ctx.closePath();
    } else if (enemy.type === 'brute' || enemy.type === 'boss') {
      const s = r * 1.65;
      this._roundRect(ctx, c.x - s / 2, c.y - s / 2 + wobble, s, s, 6);
    } else if (enemy.type === 'splitter') {
      ctx.moveTo(c.x, c.y - r + wobble);
      ctx.lineTo(c.x + r, c.y + wobble);
      ctx.lineTo(c.x, c.y + r + wobble);
      ctx.lineTo(c.x - r, c.y + wobble);
      ctx.closePath();
    } else {
      ctx.arc(c.x, c.y + wobble, r * 0.95, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();

    // Glossy lacquer specular dot
    ctx.fillStyle = 'rgba(255, 250, 240, 0.35)';
    ctx.beginPath();
    ctx.arc(c.x - r * 0.28, c.y + wobble - r * 0.28, r * 0.18, 0, Math.PI * 2);
    ctx.fill();

    // Armor ring
    if (enemy.armor > 0) {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(c.x, c.y + wobble, r + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Warm cream HP numeral
    ctx.fillStyle = '#fefaf2';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${enemy.hp}`, c.x, c.y + wobble + 0.5);

    ctx.restore();
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

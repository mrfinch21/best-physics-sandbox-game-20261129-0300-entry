// Drawing only: the world's state in, pixels out. The 1280x720 playfield is scaled to
// fit the window and centred. Materials get texture drawn in canvas — wood grain and
// nails, brushed metal with rivets, speckled stone, spoked wheels — so the scene looks
// built, not dumped. Particles, screen shake and the result banner live here too.
import { CHALLENGE, FIELD, FONT, MATERIALS, PALETTE } from './config.js';
import { hash01 } from './random.js';
import { worldPoint } from './physics.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';

const fonts = new Map();
function font(size, bold) {
  const key = `${bold ? 'b' : ''}${size}`;
  if (!fonts.has(key)) fonts.set(key, `${bold ? '700 ' : ''}${size}px ${FONT}`);
  return fonts.get(key);
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, bold) {
    context.font = font(size, bold);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function drawSky(state) {
    const g = context.createLinearGradient(0, 0, 0, FIELD.height);
    g.addColorStop(0, PALETTE.skyTop);
    g.addColorStop(0.55, PALETTE.skyMid);
    g.addColorStop(1, PALETTE.skyLow);
    context.fillStyle = g;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Sun with a soft halo.
    const sun = context.createRadialGradient(1080, 110, 8, 1080, 110, 90);
    sun.addColorStop(0, 'rgba(255, 236, 170, 0.95)');
    sun.addColorStop(0.4, 'rgba(255, 214, 110, 0.55)');
    sun.addColorStop(1, 'rgba(255, 214, 110, 0)');
    context.fillStyle = sun;
    context.fillRect(960, 0, 240, 230);
    context.fillStyle = '#ffe9a8';
    context.beginPath();
    context.arc(1080, 110, 34, 0, Math.PI * 2);
    context.fill();
    // Drifting clouds (seeded positions, slow drift from elapsed time).
    context.fillStyle = 'rgba(255, 255, 255, 0.85)';
    const clouds = [[180, 90, 1], [520, 60, 0.7], [820, 140, 0.9], [300, 170, 0.6]];
    for (const [cx, cy, s] of clouds) {
      const x = ((cx + state.elapsed * 6 * s) % (FIELD.width + 260)) - 130;
      context.beginPath();
      context.ellipse(x, cy, 64 * s, 20 * s, 0, 0, Math.PI * 2);
      context.ellipse(x + 40 * s, cy + 8 * s, 44 * s, 16 * s, 0, 0, Math.PI * 2);
      context.ellipse(x - 44 * s, cy + 10 * s, 40 * s, 14 * s, 0, 0, Math.PI * 2);
      context.fill();
    }
    // Rolling hills, far and near.
    context.fillStyle = PALETTE.hillFar;
    context.beginPath();
    context.moveTo(0, FIELD.groundY);
    context.quadraticCurveTo(320, 520, 640, FIELD.groundY);
    context.quadraticCurveTo(960, 560, 1280, FIELD.groundY);
    context.lineTo(1280, FIELD.groundY);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.hillNear;
    context.beginPath();
    context.moveTo(0, FIELD.groundY);
    context.quadraticCurveTo(240, 590, 560, FIELD.groundY);
    context.quadraticCurveTo(900, 600, 1280, FIELD.groundY);
    context.lineTo(1280, FIELD.groundY);
    context.closePath();
    context.fill();
  }

  function drawGround(state) {
    if (state.mode === 'bridge') {
      // The chasm: a dark pit between the cliffs.
      const c = CHALLENGE.bridge;
      context.fillStyle = PALETTE.chasm;
      context.fillRect(c.gapLeft, FIELD.groundY - 4, c.gapRight - c.gapLeft, FIELD.height - FIELD.groundY + 4);
      context.fillStyle = '#3a2a18';
      context.beginPath();
      context.moveTo(c.gapLeft, FIELD.groundY);
      context.lineTo(c.gapLeft + 26, FIELD.height);
      context.lineTo(c.gapRight - 26, FIELD.height);
      context.lineTo(c.gapRight, FIELD.groundY);
      context.closePath();
      context.fill();
      // Danger chevrons on both cliff edges.
      context.fillStyle = PALETTE.danger;
      for (const x of [c.gapLeft - 34, c.gapRight + 6]) {
        context.fillRect(x, FIELD.groundY - 10, 28, 6);
      }
      text('CHASM', (c.gapLeft + c.gapRight) / 2, FIELD.groundY + 46, 20, '#8a6a45', 'center', true);
    }
    // Grass strip and dirt for each ground body (static boxes at ground level).
    for (const body of state.bodies) {
      if (!body.static || body.kind !== 'box') continue;
      if (body.y - body.h / 2 > FIELD.groundY + 2) continue; // walls, platforms
      const top = body.y - body.h / 2;
      const left = body.x - body.w / 2;
      context.fillStyle = PALETTE.dirt;
      context.fillRect(left, top, body.w, FIELD.height - top);
      context.fillStyle = PALETTE.groundTop;
      context.fillRect(left, top, body.w, 14);
      context.fillStyle = PALETTE.ground;
      context.fillRect(left, top + 14, body.w, 6);
      // Dirt speckles, seeded by the body's id so they never move.
      context.fillStyle = PALETTE.dirtDark;
      for (let i = 0; i < body.w / 26; i += 1) {
        const sx = left + hash01(body.id * 31 + i) * body.w;
        const sy = top + 26 + hash01(body.id * 17 + i) * (FIELD.height - top - 30);
        context.fillRect(sx, sy, 5, 3);
      }
      // Grass tufts along the top edge.
      context.strokeStyle = '#4c6b2c';
      context.lineWidth = 2;
      for (let i = 0; i < body.w / 34; i += 1) {
        const gx = left + 8 + i * 34 + hash01(body.id * 7 + i) * 12;
        context.beginPath();
        context.moveTo(gx, top);
        context.lineTo(gx - 3, top - 7);
        context.moveTo(gx + 4, top);
        context.lineTo(gx + 7, top - 6);
        context.stroke();
      }
    }
  }

  function drawPlatformAndRamp(state) {
    if (state.mode === 'tower') {
      const c = CHALLENGE.tower;
      // The tower's stone platform, drawn as a block with a flag on top.
      context.fillStyle = MATERIALS.stone.dark;
      context.fillRect(c.platformX, c.platformY, c.platformW, 80);
      context.fillStyle = MATERIALS.stone.base;
      context.fillRect(c.platformX, c.platformY, c.platformW, 12);
      context.fillStyle = MATERIALS.stone.light;
      for (let i = 0; i < 8; i += 1) {
        context.fillRect(c.platformX + 10 + i * 30, c.platformY + 26 + (i % 3) * 16, 7, 5);
      }
      text('TOWER', c.platformX + c.platformW / 2, c.platformY - 12, 18, '#5d4a33', 'center', true);
      // The cannon on the left.
      context.fillStyle = '#3a3f4a';
      context.fillRect(c.cannonX - 6, c.cannonY - 8, 66, 16);
      context.beginPath();
      context.arc(c.cannonX + 66, c.cannonY, 16, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#20242e';
      context.beginPath();
      context.arc(c.cannonX + 66, c.cannonY, 9, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#6b5a3e';
      context.fillRect(c.cannonX + 8, c.cannonY + 8, 40, 26);
      text('CANNON', c.cannonX + 28, c.cannonY + 52, 14, '#5d4a33', 'center', true);
      // Balls left as cannonballs.
      for (let i = 0; i < state.ballsLeft; i += 1) {
        context.fillStyle = '#3a3f4a';
        context.beginPath();
        context.arc(c.cannonX + 12 + i * 26, c.cannonY + 66, 9, 0, Math.PI * 2);
        context.fill();
      }
    }
    if (state.mode === 'cart') {
      // The flag at the end of the run.
      const fx = CHALLENGE.cart.flagX;
      context.strokeStyle = '#7a6a4a';
      context.lineWidth = 5;
      context.beginPath();
      context.moveTo(fx, FIELD.groundY);
      context.lineTo(fx, FIELD.groundY - 150);
      context.stroke();
      const wave = Math.sin(state.elapsed * 4) * 6;
      context.fillStyle = PALETTE.accent;
      context.beginPath();
      context.moveTo(fx, FIELD.groundY - 150);
      context.lineTo(fx + 56, FIELD.groundY - 134 + wave);
      context.lineTo(fx, FIELD.groundY - 116);
      context.closePath();
      context.fill();
      text('FLAG', fx + 28, FIELD.groundY - 158, 16, '#5d4a33', 'center', true);
      // Distance markers along the ground.
      context.fillStyle = 'rgba(93, 74, 51, 0.7)';
      for (let x = 500; x <= 1100; x += 100) {
        context.fillRect(x, FIELD.groundY - 4, 2, 10);
        text(String(x), x, FIELD.groundY + 26, 13, 'rgba(93, 74, 51, 0.8)', 'center');
      }
    }
  }

  function woodGrain(body) {
    const mat = MATERIALS[body.material];
    context.fillStyle = mat.base;
    context.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
    // Grain lines along the length, seeded by the body id.
    context.strokeStyle = mat.dark;
    context.lineWidth = 1.5;
    context.globalAlpha = 0.55;
    const lines = Math.max(2, Math.floor(body.h / 7));
    for (let i = 0; i < lines; i += 1) {
      const gy = -body.h / 2 + ((i + 0.5) / lines) * body.h + (hash01(body.id * 13 + i) - 0.5) * 3;
      context.beginPath();
      context.moveTo(-body.w / 2 + 3, gy);
      context.bezierCurveTo(-body.w / 6, gy + (hash01(body.id * 29 + i) - 0.5) * 5, body.w / 6, gy - (hash01(body.id * 41 + i) - 0.5) * 5, body.w / 2 - 3, gy);
      context.stroke();
    }
    context.globalAlpha = 1;
    // Nails near the ends.
    context.fillStyle = mat.dark;
    for (const nx of [-body.w / 2 + 8, body.w / 2 - 8]) {
      context.beginPath();
      context.arc(nx, 0, 2.5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function metalFinish(body) {
    const mat = MATERIALS[body.material];
    const g = context.createLinearGradient(0, -body.h / 2, 0, body.h / 2);
    g.addColorStop(0, mat.light);
    g.addColorStop(0.5, mat.base);
    g.addColorStop(1, mat.dark);
    context.fillStyle = g;
    context.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
    // Rivets along the beam.
    context.fillStyle = mat.dark;
    const count = Math.max(2, Math.floor(body.w / 46));
    for (let i = 0; i < count; i += 1) {
      const rx = -body.w / 2 + ((i + 0.5) / count) * body.w;
      context.beginPath();
      context.arc(rx, 0, 2.5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function stoneFinish(body) {
    const mat = MATERIALS[body.material];
    context.fillStyle = mat.base;
    context.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
    context.fillStyle = mat.light;
    for (let i = 0; i < 6; i += 1) {
      const sx = (hash01(body.id * 53 + i) - 0.5) * (body.w - 10);
      const sy = (hash01(body.id * 71 + i) - 0.5) * (body.h - 10);
      context.fillRect(sx, sy, 5, 4);
    }
    context.strokeStyle = mat.dark;
    context.lineWidth = 1;
    context.strokeRect(-body.w / 2 + 2, -body.h / 2 + 2, body.w - 4, body.h - 4);
  }

  function drawBody(body) {
    context.save();
    context.translate(body.x, body.y);
    context.rotate(body.angle);
    const mat = MATERIALS[body.material];
    if (body.kind === 'circle') {
      if (body.shape === 'wheel') {
        // Rubber tyre, metal hub, spokes.
        context.fillStyle = mat.base;
        context.beginPath();
        context.arc(0, 0, body.r, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = mat.dark;
        context.beginPath();
        context.arc(0, 0, body.r * 0.72, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = mat.light;
        context.lineWidth = 3;
        for (let i = 0; i < 5; i += 1) {
          const a = (i / 5) * Math.PI * 2;
          context.beginPath();
          context.moveTo(0, 0);
          context.lineTo(Math.cos(a) * body.r * 0.68, Math.sin(a) * body.r * 0.68);
          context.stroke();
        }
        context.fillStyle = '#f2b23e';
        context.beginPath();
        context.arc(0, 0, body.r * 0.22, 0, Math.PI * 2);
        context.fill();
      } else {
        // Ball: shaded sphere with a highlight.
        const g = context.createRadialGradient(-body.r * 0.35, -body.r * 0.4, body.r * 0.1, 0, 0, body.r);
        g.addColorStop(0, mat.light);
        g.addColorStop(0.6, mat.base);
        g.addColorStop(1, mat.dark);
        context.fillStyle = g;
        context.beginPath();
        context.arc(0, 0, body.r, 0, Math.PI * 2);
        context.fill();
        if (body.shape === 'load' || body.shape === 'wrecker') {
          context.fillStyle = 'rgba(255,255,255,0.25)';
          context.beginPath();
          context.arc(-body.r * 0.3, -body.r * 0.35, body.r * 0.28, 0, Math.PI * 2);
          context.fill();
        }
      }
    } else if (body.shape === 'plank') {
      woodGrain(body);
      context.strokeStyle = mat.dark;
      context.lineWidth = 2;
      context.strokeRect(-body.w / 2, -body.h / 2, body.w, body.h);
    } else if (body.shape === 'beam') {
      metalFinish(body);
      context.strokeStyle = mat.dark;
      context.lineWidth = 1.5;
      context.strokeRect(-body.w / 2, -body.h / 2, body.w, body.h);
    } else if (body.material === 'stone') {
      stoneFinish(body);
    } else {
      // Crate: wood with a cross brace.
      woodGrain(body);
      context.strokeStyle = mat.dark;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(-body.w / 2, -body.h / 2);
      context.lineTo(body.w / 2, body.h / 2);
      context.moveTo(body.w / 2, -body.h / 2);
      context.lineTo(-body.w / 2, body.h / 2);
      context.stroke();
      context.strokeRect(-body.w / 2, -body.h / 2, body.w, body.h);
    }
    context.restore();
  }

  function drawJoints(state) {
    for (const joint of state.joints) {
      const a = worldPoint(joint.a, joint.ax, joint.ay);
      const b = worldPoint(joint.b, joint.bx, joint.by);
      if (joint.kind === 'spring') {
        // A coil drawn as a zig-zag between the anchors.
        context.strokeStyle = '#e5534b';
        context.lineWidth = 2.5;
        context.beginPath();
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 1;
        const nx = -dy / dist;
        const ny = dx / dist;
        const coils = 7;
        context.moveTo(a.x, a.y);
        for (let i = 1; i < coils; i += 1) {
          const t = i / coils;
          const off = (i % 2 === 0 ? -7 : 7);
          context.lineTo(a.x + dx * t + nx * off, a.y + dy * t + ny * off);
        }
        context.lineTo(b.x, b.y);
        context.stroke();
      } else {
        // A bolt at each welded anchor.
        context.fillStyle = '#20242e';
        for (const p of [a, b]) {
          context.beginPath();
          context.arc(p.x, p.y, 4, 0, Math.PI * 2);
          context.fill();
          context.fillStyle = '#f2b23e';
          context.beginPath();
          context.arc(p.x, p.y, 1.8, 0, Math.PI * 2);
          context.fill();
          context.fillStyle = '#20242e';
        }
      }
    }
  }

  function drawDragPreview(state) {
    if (!state.dragStart) return;
    const s = state.dragStart;
    const dx = s.x - s.px;
    const dy = s.y - s.py;
    const len = Math.hypot(dx, dy);
    if (len < 8) return;
    context.save();
    context.globalAlpha = 0.6;
    context.translate(s.px, s.py);
    context.rotate(Math.atan2(dy, dx));
    context.fillStyle = s.tool === 'beam' ? MATERIALS.metal.base : MATERIALS.wood.base;
    context.fillRect(0, -6, Math.min(len, 320), 12);
    context.restore();
    context.fillStyle = PALETTE.text;
    text(`${Math.round(Math.min(len, 320))}px`, s.x + 12, s.y - 10, 15, PALETTE.text, 'left');
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      const alpha = 1 - p.life / p.maxLife;
      context.globalAlpha = Math.max(0, alpha);
      context.fillStyle = p.color;
      context.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    context.globalAlpha = 1;
  }

  function drawBanner(state) {
    const banner = state.banner;
    if (!banner) return;
    const width = 620;
    const x = (FIELD.width - width) / 2;
    const y = 96;
    context.fillStyle = banner.kind === 'good' ? 'rgba(38, 94, 52, 0.92)' : 'rgba(94, 38, 38, 0.92)';
    context.fillRect(x, y, width, 96);
    context.strokeStyle = banner.kind === 'good' ? PALETTE.good : PALETTE.danger;
    context.lineWidth = 3;
    context.strokeRect(x, y, width, 96);
    text(banner.title, FIELD.width / 2, y + 42, 34, '#ffffff', 'center', true);
    text(banner.sub, FIELD.width / 2, y + 76, 18, '#e8e8e8', 'center');
  }

  function drawTitle(state, best) {
    context.fillStyle = 'rgba(16, 20, 28, 0.55)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const x = (FIELD.width - 640) / 2;
    const y = 150;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, 640, 330);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, 640, 330);
    text('TIMBERWORKS', FIELD.width / 2, y + 74, 52, PALETTE.accent, 'center', true);
    text('a physics sandbox — build it, break it, launch it', FIELD.width / 2, y + 112, 20, PALETTE.muted, 'center');
    text('Drag planks and beams to build. Grab anything.', FIELD.width / 2, y + 168, 20, PALETTE.text, 'center');
    text('Three challenges: Bridge the Gap · Topple the Tower · Cart to the Flag.', FIELD.width / 2, y + 200, 20, PALETTE.text, 'center');
    text('Mouse builds, keyboard 1-9 picks a tool, Space pauses.', FIELD.width / 2, y + 232, 20, PALETTE.text, 'center');
    if (best > 0) text(`Best score ${best}`, FIELD.width / 2, y + 272, 20, PALETTE.accent, 'center', true);
    text('Click anywhere to start', FIELD.width / 2, y + 312, 22, PALETTE.accent, 'center', true);
  }

  function drawPaused() {
    context.fillStyle = 'rgba(16, 20, 28, 0.5)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    text('Paused', FIELD.width / 2, FIELD.height / 2 - 10, 48, PALETTE.text, 'center', true);
    text('Press P or Space to resume', FIELD.width / 2, FIELD.height / 2 + 34, 22, PALETTE.muted, 'center');
  }

  /** Paint one frame: scenery, bodies, joints, particles, banner, then the screen overlay. */
  function draw(state, screen, best, ghost) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#10141c';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const shakeX = state.shake > 0 ? (hash01(Math.floor(state.elapsed * 60)) - 0.5) * state.shake : 0;
    const shakeY = state.shake > 0 ? (hash01(Math.floor(state.elapsed * 60) + 7) - 0.5) * state.shake : 0;
    context.setTransform(view.scale, 0, 0, view.scale, view.x + shakeX * view.scale, view.y + shakeY * view.scale);
    drawSky(state);
    drawGround(state);
    drawPlatformAndRamp(state);
    // Static scenery that is not ground: walls and the ramp plate.
    for (const body of state.bodies) {
      if (!body.static) continue;
      if (body.kind === 'box' && body.y - body.h / 2 <= FIELD.groundY + 2 && body.h <= 80) continue;
      if (body.kind === 'box' && Math.abs(body.angle) > 0.01) {
        // The cart ramp: a tilted steel plate.
        context.save();
        context.translate(body.x, body.y);
        context.rotate(body.angle);
        context.fillStyle = MATERIALS.metal.base;
        context.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
        context.fillStyle = MATERIALS.metal.light;
        context.fillRect(-body.w / 2, -body.h / 2, body.w, 4);
        context.restore();
        continue;
      }
      if (body.material === 'stone' && body.w < 300) drawBody(body);
    }
    for (const body of state.bodies) {
      if (!body.static) drawBody(body);
    }
    drawJoints(state);
    drawParticles(state);
    if (ghost) drawDragPreview({ ...state, dragStart: ghost });
    drawBanner(state);
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_PAUSED) drawPaused();
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, resize };
}

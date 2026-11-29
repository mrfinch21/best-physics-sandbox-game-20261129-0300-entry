// Timberworks' rules and state, with no drawing and no browser in it: bodies and joints,
// the build tools, the three staged challenges, particles, shake and score. step()
// advances one fixed step; the caller passes the pointer state for dragging.
import { CHALLENGE, FIELD, MODES, STEP } from './config.js';
import { bodyContains, createBody, createJoint, explode, localPoint, stepPhysics, worldPoint } from './physics.js';

export const MAX_PARTICLES = 240;

function groundBox(cx, top, w, h) {
  return createBody('box', cx, top + h / 2, { w, h, material: 'stone', static: true });
}

export function createWorld(random) {
  const state = {
    mode: 'free',
    bodies: [],
    joints: [],
    particles: [],
    score: 0,
    result: null, // 'won' | 'lost' | null
    banner: null, // { title, sub, kind } drawn over the scene
    partsUsed: 0,
    ballsLeft: 0,
    gravityScale: 1,
    windOn: false,
    paused: false,
    drag: null, // { body, lx, ly, x, y }
    springFrom: null, // { body, x, y } while placing a spring
    dragStart: null, // { x, y } while dragging a plank/beam
    test: 'idle', // bridge test: idle | running | won | lost
    testTimer: 0,
    towerSettle: 0, // seconds since the last ball ran out, before judging
    cartTimer: 0, // seconds since launch, before judging by distance
    loadBall: null,
    towerBlocks: [],
    towerTotal: 0,
    cartParts: [],
    cartBest: 0,
    cartLaunched: false,
    shake: 0,
    elapsed: 0,
    message: '',
  };

  function clearDynamics() {
    state.bodies = state.bodies.filter((b) => b.static);
    state.joints = [];
    state.particles = [];
    state.drag = null;
    state.springFrom = null;
    state.dragStart = null;
    state.score = 0;
    state.result = null;
    state.banner = null;
    state.partsUsed = 0;
    state.ballsLeft = 0;
    state.test = 'idle';
    state.testTimer = 0;
    state.towerSettle = 0;
    state.cartTimer = 0;
    state.loadBall = null;
    state.towerBlocks = [];
    state.towerTotal = 0;
    state.cartParts = [];
    state.cartBest = 0;
    state.cartLaunched = false;
    state.shake = 0;
  }

  function addStatic(body) {
    state.bodies.push(body);
    return body;
  }

  /** Lay the static scenery for a mode: ground, chasm, platform, ramp, walls. */
  function buildScenery(mode) {
    // Keep nothing: rebuild the whole static set.
    state.bodies = [];
    // Edge walls keep everything inside the yard.
    addStatic(createBody('box', -24, 360, { w: 48, h: 720, material: 'stone', static: true }));
    addStatic(createBody('box', FIELD.width + 24, 360, { w: 48, h: 720, material: 'stone', static: true }));
    if (mode === 'bridge') {
      addStatic(groundBox(CHALLENGE.bridge.gapLeft / 2, FIELD.groundY, CHALLENGE.bridge.gapLeft, 80));
      const rightW = FIELD.width - CHALLENGE.bridge.gapRight;
      addStatic(groundBox(CHALLENGE.bridge.gapRight + rightW / 2, FIELD.groundY, rightW, 80));
    } else {
      addStatic(groundBox(FIELD.width / 2, FIELD.groundY, FIELD.width, 80));
    }
    if (mode === 'tower') {
      const c = CHALLENGE.tower;
      addStatic(createBody('box', c.platformX + c.platformW / 2, c.platformY + 40, { w: c.platformW, h: 80, material: 'stone', static: true }));
    }
    if (mode === 'cart') {
      // A launch ramp on the left: a tilted steel plate.
      addStatic(createBody('box', 210, 606, { w: 280, h: 22, angle: -0.38, material: 'metal', static: true }));
    }
  }

  function spawnCrate(x, y, size, material) {
    const body = createBody('box', x, y, { w: size, h: size, material: material ?? 'wood' });
    state.bodies.push(body);
    return body;
  }

  function spawnBallAt(x, y, r, material) {
    const body = createBody('circle', x, y, { r, material: material ?? 'rubber' });
    state.bodies.push(body);
    return body;
  }

  function setupFree() {
    spawnCrate(300, 560, 56);
    spawnCrate(360, 560, 56);
    spawnCrate(330, 500, 56);
    spawnBallAt(520, 580, 30);
    spawnBallAt(760, 580, 22, 'metal');
    state.message = 'Free Play — build anything. Drag parts, stack them, knock them down.';
  }

  function setupBridge() {
    state.ballsLeft = 0;
    state.message = `Bridge the Gap — span the chasm with at most ${CHALLENGE.bridge.budget} parts, then press TEST.`;
  }

  function setupTower() {
    const c = CHALLENGE.tower;
    const size = 46;
    // A tall, narrow stack, two crates wide and six high: it stands fine on its
    // own, but a good hit at the base brings the whole column down like
    // dominoes — a pyramid is too stable to topple reliably.
    const rows = [2, 2, 2, 2, 2, 2];
    const baseY = c.platformY - size / 2;
    const cx = c.platformX + c.platformW / 2;
    rows.forEach((count, row) => {
      const y = baseY - row * size;
      for (let i = 0; i < count; i += 1) {
        const x = cx + (i - (count - 1) / 2) * (size + 2);
        const body = spawnCrate(x, y, size, row % 2 === 0 ? 'wood' : 'stone');
        state.towerBlocks.push({ body, homeX: x, homeY: y });
      }
    });
    state.towerTotal = state.towerBlocks.length;
    state.ballsLeft = c.balls;
    state.message = 'Topple the Tower — click anywhere to fire a wrecking ball from the cannon.';
  }

  function setupCart() {
    state.message = 'Cart to the Flag — build a cart on the ramp (chassis + wheels), then press LAUNCH.';
  }

  function setMode(mode) {
    state.mode = mode;
    clearDynamics();
    buildScenery(mode);
    if (mode === 'free') setupFree();
    else if (mode === 'bridge') setupBridge();
    else if (mode === 'tower') setupTower();
    else if (mode === 'cart') setupCart();
  }

  function countPart() {
    if (state.mode === 'bridge') {
      state.partsUsed += 1;
      if (state.partsUsed > CHALLENGE.bridge.budget) {
        state.banner = { title: 'Over budget!', sub: `Bridge parts: ${state.partsUsed} / ${CHALLENGE.bridge.budget} — erase something first.`, kind: 'bad' };
      }
    }
  }

  function spawnBall(x, y) {
    countPart();
    return spawnBallAt(x, y, 24 + random() * 10, 'rubber');
  }

  function spawnBox(x, y) {
    countPart();
    return spawnCrate(x, y, 48 + random() * 16);
  }

  function spawnWheel(x, y) {
    countPart();
    const wheel = createBody('circle', x, y, { r: 24, material: 'rubber', shape: 'wheel' });
    state.bodies.push(wheel);
    // A wheel dropped onto a chassis welds an axle to it.
    for (const body of state.bodies) {
      if (body === wheel || body.static || body.kind !== 'box') continue;
      if (bodyContains(body, x, y)) {
        const local = localPoint(body, x, y);
        state.joints.push(createJoint(wheel, body, 0, 0, local.x, local.y, { breakStretch: 40 }));
        break;
      }
    }
    return wheel;
  }

  /** Lay a plank (loose timber) or a beam (steel, welds to what it touches). */
  function spawnSpan(x1, y1, x2, y2, kind) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 24) return null;
    const clamped = Math.min(len, 320);
    const angle = Math.atan2(dy, dx);
    const cx = x1 + (Math.cos(angle) * clamped) / 2;
    const cy = y1 + (Math.sin(angle) * clamped) / 2;
    const isBeam = kind === 'beam';
    const body = createBody('box', cx, cy, {
      w: clamped,
      h: isBeam ? 10 : 13,
      angle,
      material: isBeam ? 'metal' : 'wood',
      shape: isBeam ? 'beam' : 'plank',
    });
    state.bodies.push(body);
    countPart();
    if (isBeam) {
      // Weld each end to the first body it overlaps there (ground included).
      // A weld is TWO pin joints, one each side of the beam's centreline: a single
      // pin is a hinge and the joint would rotate under load, but two pins 9 px
      // apart lock the angle, so a bolted beam stays bolted.
      for (const end of [0, 1]) {
        const ex = x1 + Math.cos(angle) * clamped * end;
        const ey = y1 + Math.sin(angle) * clamped * end;
        for (const other of state.bodies) {
          if (other === body || other.dead) continue;
          if (bodyContains(other, ex, ey)) {
            const px = -Math.sin(angle);
            const py = Math.cos(angle);
            for (const off of [-4.5, 4.5]) {
              const wx = ex + px * off;
              const wy = ey + py * off;
              const local = localPoint(other, wx, wy);
              const beamLocal = localPoint(body, wx, wy);
              state.joints.push(createJoint(body, other, beamLocal.x, beamLocal.y, local.x, local.y, { breakStretch: 40 }));
            }
            break;
          }
        }
      }
    }
    return body;
  }

  function spawnSpring(x, y) {
    // First click picks a body; the second click links it with a spring.
    let hit = null;
    for (let i = state.bodies.length - 1; i >= 0; i -= 1) {
      const body = state.bodies[i];
      if (!body.static && !body.dead && bodyContains(body, x, y)) { hit = body; break; }
    }
    if (!hit) {
      state.springFrom = null;
      return null;
    }
    if (!state.springFrom) {
      state.springFrom = { body: hit, x, y };
      return null;
    }
    const from = state.springFrom;
    state.springFrom = null;
    if (from.body === hit) return null;
    const aLocal = localPoint(from.body, from.x, from.y);
    const bLocal = localPoint(hit, x, y);
    const joint = createJoint(from.body, hit, aLocal.x, aLocal.y, bLocal.x, bLocal.y, { kind: 'spring', stiffness: 0.22 });
    state.joints.push(joint);
    countPart();
    return joint;
  }

  function removeBodyAt(x, y) {
    for (let i = state.bodies.length - 1; i >= 0; i -= 1) {
      const body = state.bodies[i];
      if (!body.static && !body.dead && bodyContains(body, x, y)) {
        body.dead = true;
        spawnParticles(x, y, 10, '#c9a06a', 'splinter');
        return body;
      }
    }
    return null;
  }

  function spawnParticles(x, y, count, color, kind) {
    for (let i = 0; i < count && state.particles.length < MAX_PARTICLES; i += 1) {
      const angle = random() * Math.PI * 2;
      const speed = 40 + random() * (kind === 'blast' ? 420 : 160);
      state.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        life: 0,
        maxLife: 0.4 + random() * 0.7,
        size: 2 + random() * (kind === 'dust' ? 5 : 3),
        color,
        kind,
      });
    }
  }

  function onJointBreak(joint, x, y) {
    spawnParticles(x, y, 8, '#d9a55c', 'splinter');
    state.shake = Math.min(10, state.shake + 4);
  }

  function detonate(x, y) {
    explode(state.bodies, state.joints, x, y, 170, 26, onJointBreak);
    spawnParticles(x, y, 26, '#f2b23e', 'blast');
    spawnParticles(x, y, 14, '#8a8f96', 'dust');
    state.shake = 14;
  }

  // ---- Challenges ----

  function testBridge() {
    if (state.mode !== 'bridge' || state.test === 'running') return;
    if (state.partsUsed === 0) {
      state.banner = { title: 'Build first!', sub: 'Lay planks and beams across the chasm, then press TEST.', kind: 'bad' };
      return;
    }
    const c = CHALLENGE.bridge;
    // Spawned already rolling at ground level (vx matched by spin, so no landing
    // impact eats its speed): a real load ball rolls in from the left.
    const ball = createBody('circle', c.loadX, FIELD.groundY - c.loadR, { r: c.loadR, material: 'steel', shape: 'load' });
    ball.vx = 320;
    ball.av = 320 / c.loadR;
    state.bodies.push(ball);
    state.loadBall = ball;
    state.test = 'running';
    state.testTimer = 0;
    state.result = null;
    state.banner = null;
    state.message = 'Bridge test running — the load ball is rolling…';
  }

  function fireCannon(tx, ty) {
    if (state.mode !== 'tower' || state.ballsLeft <= 0) return null;
    const c = CHALLENGE.tower;
    const mx = c.cannonX + 40;
    const my = c.cannonY - 30;
    const dx = tx - mx;
    const dy = ty - my;
    // Ballistic aim: the low arc that lands on the clicked point at cannon speed.
    // (Solve tan(theta) from the projectile equation; fall back to 45 degrees.)
    const speed = 1150;
    const g = 1500;
    const disc = speed ** 4 - g * (g * dx * dx + 2 * dy * speed * speed);
    let vx;
    let vy;
    if (disc > 0 && dx > 0) {
      const tan = (speed * speed - Math.sqrt(disc)) / (g * dx);
      const angle = Math.atan(tan);
      vx = speed * Math.cos(angle);
      vy = -speed * Math.sin(angle);
    } else {
      const angle = Math.PI / 4;
      vx = speed * Math.cos(angle);
      vy = -speed * Math.sin(angle);
    }
    const ball = createBody('circle', mx, my, { r: 22, material: 'steel', shape: 'wrecker' });
    ball.vx = vx;
    ball.vy = vy;
    state.bodies.push(ball);
    state.ballsLeft -= 1;
    state.shake = Math.min(12, state.shake + 5);
    spawnParticles(mx, my, 8, '#c9c9c9', 'dust');
    return ball;
  }

  function launchCart() {
    if (state.mode !== 'cart' || state.cartLaunched) return;
    state.cartLaunched = true;
    state.cartParts = state.bodies.filter((b) => !b.static && !b.dead && b.x < 460 && b.y > 460);
    const power = CHALLENGE.cart.launchPower;
    for (const body of state.cartParts) {
      body.vx += power * body.invMass * 90;
      body.vy -= 60;
      body.asleep = false;
      body.sleepTimer = 0;
    }
    state.shake = Math.min(10, state.shake + 4);
    state.message = 'Cart launched — roll it to the flag!';
  }

  function towerToppledCount() {
    let toppled = 0;
    for (const entry of state.towerBlocks) {
      const { body, homeX, homeY } = entry;
      if (body.dead) { toppled += 1; continue; }
      const moved = Math.hypot(body.x - homeX, body.y - homeY);
      const offPlatform = body.x < CHALLENGE.tower.platformX - 30 || body.x > CHALLENGE.tower.platformX + CHALLENGE.tower.platformW + 30;
      if (moved > 70 || offPlatform || body.y > CHALLENGE.tower.platformY + 60) toppled += 1;
    }
    return toppled;
  }

  function finishChallenge(won, title, sub) {
    state.result = won ? 'won' : 'lost';
    state.score = won ? state.score : state.score;
    state.banner = { title, sub, kind: won ? 'good' : 'bad' };
  }

  function updateChallenges(dt) {
    if (state.mode === 'bridge' && state.test === 'running' && state.loadBall) {
      const ball = state.loadBall;
      state.testTimer += dt;
      if (ball.dead || ball.y > 760) {
        state.test = 'lost';
        finishChallenge(false, 'Into the chasm!', 'The load ball fell. Rebuild the bridge and test again.');
      } else if (ball.x > CHALLENGE.bridge.targetX && ball.y < FIELD.groundY + 4) {
        state.test = 'won';
        state.score = Math.max(100, 1200 - 60 * state.partsUsed);
        finishChallenge(true, 'Bridge holds!', `The load ball crossed on ${state.partsUsed} parts. Score ${state.score}.`);
      } else if (state.testTimer > 8) {
        state.test = 'lost';
        finishChallenge(false, 'The ball stalled', 'It stopped short of the far cliff. Give the bridge a flatter run.');
      }
    }
    if (state.mode === 'tower') {
      const toppled = towerToppledCount();
      const fraction = state.towerTotal === 0 ? 0 : toppled / state.towerTotal;
      if (!state.result && fraction >= CHALLENGE.tower.needToppled) {
        state.score = toppled * 25 + state.ballsLeft * 150;
        finishChallenge(true, 'Tower toppled!', `${toppled} of ${state.towerTotal} blocks down — ${Math.round(fraction * 100)}% cleared. Score ${state.score}.`);
      } else if (!state.result && state.ballsLeft === 0) {
        // Balls roll for a long time (no rolling friction), so judge on a timer
        // after the last ball, not on everything coming to rest.
        state.towerSettle += dt;
        if (state.towerSettle > 5) {
          state.score = toppled * 25;
          finishChallenge(false, 'Out of balls', `${toppled} of ${state.towerTotal} blocks down — needed ${Math.round(CHALLENGE.tower.needToppled * 100)}%. Score ${state.score}.`);
        }
      }
    }
    if (state.mode === 'cart' && state.cartLaunched) {
      state.cartTimer += dt;
      let best = 0;
      for (const body of state.cartParts) {
        if (!body.dead) best = Math.max(best, body.x);
      }
      state.cartBest = Math.max(state.cartBest, best);
      if (!state.result && best >= CHALLENGE.cart.flagX) {
        state.score = Math.round(best * 2) + 500;
        finishChallenge(true, 'Flag reached!', `The cart rolled ${Math.round(best)}px to the flag. Score ${state.score}.`);
      } else if (!state.result) {
        const moving = state.cartParts.some((b) => !b.dead && !b.asleep && Math.hypot(b.vx, b.vy) > 25);
        if ((!moving && state.cartParts.length > 0) || state.cartTimer > 12) {
          state.score = Math.round(state.cartBest * 2);
          finishChallenge(false, 'Cart stopped short', `Best distance ${Math.round(state.cartBest)}px — the flag is at ${CHALLENGE.cart.flagX}px. Rebuild and launch again.`);
        }
      }
    }
  }

  /** One fixed step: physics, particles, challenge checks, clean-up. */
  function step(dt) {
    state.elapsed += dt;
    const events = [];
    const wind = state.windOn ? 90 * Math.sin(state.elapsed * 0.7) : 0;
    stepPhysics(state.bodies, state.joints, dt, {
      gravityScale: state.gravityScale,
      wind,
      drag: state.drag,
      events,
      onBreak: onJointBreak,
    });
    for (const event of events) {
      spawnParticles(event.x, event.y, 4, '#cbb98a', 'dust');
      state.shake = Math.min(8, state.shake + Math.min(3, event.strength / 600));
    }
    // Particles drift and fade.
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 500 * dt;
      if (p.life >= p.maxLife) state.particles.splice(i, 1);
    }
    state.shake = Math.max(0, state.shake - dt * 26);
    // Bodies that fell out of the yard are gone.
    for (const body of state.bodies) {
      if (!body.static && !body.dead && body.y > 900) body.dead = true;
    }
    for (let i = state.bodies.length - 1; i >= 0; i -= 1) {
      if (state.bodies[i].dead) state.bodies.splice(i, 1);
    }
    updateChallenges(dt);
  }

  function reset() {
    setMode(state.mode);
  }

  /** Cycle gravity 1g -> half -> weightless, and toggle the wind. */
  function setGravity() {
    state.gravityScale = state.gravityScale === 1 ? 0.5 : state.gravityScale === 0.5 ? 0 : 1;
    for (const body of state.bodies) {
      if (!body.static) { body.asleep = false; body.sleepTimer = 0; }
    }
  }

  function setWind() {
    state.windOn = !state.windOn;
  }

  setMode('free');
  return {
    state,
    setMode,
    reset,
    step,
    spawnBall,
    spawnBox,
    spawnWheel,
    spawnSpan,
    spawnSpring,
    removeBodyAt,
    detonate,
    testBridge,
    fireCannon,
    launchCart,
    spawnParticles,
    setGravity,
    setWind,
  };
}

/** The challenge's goal line, for the HUD. */
export function modeGoal(mode) {
  const found = MODES.find((m) => m.id === mode);
  return found ? found.goal : '';
}

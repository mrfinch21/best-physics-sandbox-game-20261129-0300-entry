// Timberworks' own physics engine, written from scratch: rigid circles and boxes,
// sequential-impulse contacts with friction and restitution, breakable pin joints and
// soft springs, mouse-drag springs and radial bomb blasts. Fixed 1/60 s steps, two
// substeps each, so the same inputs always give the same world.
import { GRAVITY, MATERIALS, SOLVER } from './config.js';

let nextBodyId = 1;

/**
 * A body. kind 'circle' uses r; kind 'box' uses w/h. Static bodies have invMass 0
 * and never move — the ground, walls, ramps and platforms are static boxes.
 * material names a row of MATERIALS; shape is how the renderer draws it.
 */
export function createBody(kind, x, y, opts = {}) {
  const material = MATERIALS[opts.material ?? 'wood'];
  const body = {
    id: nextBodyId,
    kind,
    x, y,
    vx: 0, vy: 0,
    angle: opts.angle ?? 0,
    av: 0,
    r: opts.r ?? 0,
    w: opts.w ?? 0,
    h: opts.h ?? 0,
    material: opts.material ?? 'wood',
    friction: material.friction,
    restitution: material.restitution,
    static: !!opts.static,
    shape: opts.shape ?? kind,
    dead: false,
    // Sleep: bodies at rest stop being integrated until something touches them.
    asleep: false,
    sleepTimer: 0,
  };
  nextBodyId += 1;
  // Mass from area * density; circles use pi r^2, boxes w*h. Inertia from the
  // standard formulas; static bodies get zero inverse mass and inertia.
  let mass;
  let inertia;
  if (kind === 'circle') {
    mass = Math.PI * body.r * body.r * material.density;
    inertia = 0.5 * mass * body.r * body.r;
  } else {
    mass = body.w * body.h * material.density;
    inertia = (mass * (body.w * body.w + body.h * body.h)) / 12;
  }
  // Scale mass down so the numbers stay friendly: a 40px wooden crate is ~1 unit.
  mass /= 1200;
  inertia /= 1200;
  body.invMass = body.static ? 0 : 1 / mass;
  body.invInertia = body.static ? 0 : 1 / inertia;
  return body;
}

/** A joint between two bodies at local anchor points (ax,ay on a; bx,by on b). */
export function createJoint(a, b, ax, ay, bx, by, opts = {}) {
  const wa = worldPoint(a, ax, ay);
  const wb = worldPoint(b, bx, by);
  return {
    a, b,
    ax, ay, bx, by,
    kind: opts.kind ?? 'pin', // 'pin' (rigid, breakable) or 'spring' (soft)
    rest: Math.hypot(wb.x - wa.x, wb.y - wa.y),
    breakStretch: opts.breakStretch ?? 26, // pin snaps when stretched past this (px)
    stiffness: opts.stiffness ?? 0.35, // spring pull per step (0..1)
    broken: false,
  };
}

export function worldPoint(body, lx, ly) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
}

export function localPoint(body, wx, wy) {
  const c = Math.cos(-body.angle);
  const s = Math.sin(-body.angle);
  const dx = wx - body.x;
  const dy = wy - body.y;
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

/** True when the point lies inside the body (circle or rotated box). */
export function bodyContains(body, px, py) {
  if (body.kind === 'circle') {
    const dx = px - body.x;
    const dy = py - body.y;
    return dx * dx + dy * dy <= body.r * body.r;
  }
  const p = localPoint(body, px, py);
  return Math.abs(p.x) <= body.w / 2 && Math.abs(p.y) <= body.h / 2;
}

function bodyVelocityAt(body, px, py) {
  const rx = px - body.x;
  const ry = py - body.y;
  return { x: body.vx - body.av * ry, y: body.vy + body.av * rx };
}

function applyImpulse(body, px, py, jx, jy) {
  if (body.invMass === 0) return;
  body.vx += jx * body.invMass;
  body.vy += jy * body.invMass;
  const rx = px - body.x;
  const ry = py - body.y;
  body.av += body.invInertia * (rx * jy - ry * jx);
}

/** One contact: the two bodies, the outward normal from a to b, penetration, point. */
function contact(a, b, nx, ny, pen, px, py) {
  return { a, b, nx, ny, pen, px, py, jn: 0, jt: 0 };
}

function circleCircle(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = a.r + b.r;
  if (dist >= min || dist === 0) return null;
  return contact(a, b, dx / dist, dy / dist, min - dist, a.x + (dx / dist) * a.r, a.y + (dy / dist) * a.r);
}

function circleBox(circle, box) {
  // Closest point on the box (in its local frame) to the circle centre.
  const p = localPoint(box, circle.x, circle.y);
  const cx = Math.max(-box.w / 2, Math.min(box.w / 2, p.x));
  const cy = Math.max(-box.h / 2, Math.min(box.h / 2, p.y));
  let nx;
  let ny;
  let pen;
  let px;
  let py;
  if (cx === p.x && cy === p.y) {
    // Centre inside the box: push out along the shallowest axis.
    const dx = box.w / 2 - Math.abs(p.x);
    const dy = box.h / 2 - Math.abs(p.y);
    if (dx < dy) {
      nx = p.x >= 0 ? 1 : -1; ny = 0; pen = dx + circle.r;
      px = box.x + nx * box.w / 2; py = circle.y;
    } else {
      nx = 0; ny = p.y >= 0 ? 1 : -1; pen = dy + circle.r;
      px = circle.x; py = box.y + ny * box.h / 2;
    }
  } else {
    const wx = worldPoint(box, cx, cy);
    const dx = circle.x - wx.x;
    const dy = circle.y - wx.y;
    const dist = Math.hypot(dx, dy);
    if (dist >= circle.r) return null;
    nx = dx / dist; ny = dy / dist; pen = circle.r - dist;
    px = wx.x; py = wx.y;
  }
  // Normal must point from a (circle) to b (box): flip when it does not.
  const toBox = (box.x - circle.x) * nx + (box.y - circle.y) * ny;
  if (toBox < 0) { nx = -nx; ny = -ny; }
  return contact(circle, box, nx, ny, pen, px, py);
}

function boxCorners(body) {
  const hw = body.w / 2;
  const hh = body.h / 2;
  return [
    worldPoint(body, -hw, -hh), worldPoint(body, hw, -hh),
    worldPoint(body, hw, hh), worldPoint(body, -hw, hh),
  ];
}

function project(corners, ax, ay) {
  let min = Infinity;
  let max = -Infinity;
  for (const p of corners) {
    const d = p.x * ax + p.y * ay;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

function support(corners, ax, ay) {
  let best = corners[0];
  let bestD = -Infinity;
  for (const p of corners) {
    const d = p.x * ax + p.y * ay;
    if (d > bestD) { bestD = d; best = p; }
  }
  return best;
}

function boxBox(a, b) {
  const ca = boxCorners(a);
  const cb = boxCorners(b);
  const axes = [];
  for (const body of [a, b]) {
    const c = Math.cos(body.angle);
    const s = Math.sin(body.angle);
    axes.push({ x: c, y: s });
    axes.push({ x: -s, y: c });
  }
  let minPen = Infinity;
  let minAxis = null;
  for (const axis of axes) {
    const pa = project(ca, axis.x, axis.y);
    const pb = project(cb, axis.x, axis.y);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return null;
    if (overlap < minPen) {
      minPen = overlap;
      minAxis = axis;
    }
  }
  // Normal points from a to b.
  let nx = minAxis.x;
  let ny = minAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
  // Contact points: the penetrating vertices (a corner of one box inside the other).
  // A support-point midpoint would sit at a far corner of a huge body (the ground)
  // and inject wild torque; the penetrating vertices sit right where the boxes meet.
  const points = [];
  for (const p of ca) if (pointInBox(p, b)) points.push(p);
  for (const p of cb) if (pointInBox(p, a)) points.push(p);
  if (points.length === 0) {
    const pa = support(ca, nx, ny);
    const pb = support(cb, -nx, -ny);
    return [contact(a, b, nx, ny, minPen, (pa.x + pb.x) / 2, (pa.y + pb.y) / 2)];
  }
  if (points.length === 1) return [contact(a, b, nx, ny, minPen, points[0].x, points[0].y)];
  // Two contacts at the extremes along the tangent: a flat box then rests on two
  // points and its tilt is corrected instead of spinning.
  const tx = -ny;
  const ty = nx;
  let lo = points[0];
  let hi = points[0];
  let loD = Infinity;
  let hiD = -Infinity;
  for (const p of points) {
    const d = p.x * tx + p.y * ty;
    if (d < loD) { loD = d; lo = p; }
    if (d > hiD) { hiD = d; hi = p; }
  }
  if (lo === hi) return [contact(a, b, nx, ny, minPen, lo.x, lo.y)];
  return [
    contact(a, b, nx, ny, minPen, lo.x, lo.y),
    contact(a, b, nx, ny, minPen, hi.x, hi.y),
  ];
}

function pointInBox(p, body) {
  const local = localPoint(body, p.x, p.y);
  return Math.abs(local.x) <= body.w / 2 + 0.5 && Math.abs(local.y) <= body.h / 2 + 0.5;
}

function collidePair(a, b) {
  if (a.static && b.static) return null;
  if (a.kind === 'circle' && b.kind === 'circle') {
    const c = circleCircle(a, b);
    return c ? [c] : null;
  }
  if (a.kind === 'circle') {
    const c = circleBox(a, b);
    return c ? [c] : null;
  }
  if (b.kind === 'circle') {
    const c = circleBox(b, a);
    if (!c) return null;
    // circleBox returns (circle, box) order; swap so a/b stay in pair order.
    return [contact(a, b, -c.nx, -c.ny, c.pen, c.px, c.py)];
  }
  return boxBox(a, b);
}

function solveContact(c, restitutionScale) {
  const { a, b } = c;
  const va = bodyVelocityAt(a, c.px, c.py);
  const vb = bodyVelocityAt(b, c.px, c.py);
  const rvx = vb.x - va.x;
  const rvy = vb.y - va.y;
  const vn = rvx * c.nx + rvy * c.ny;
  const raX = c.px - a.x;
  const raY = c.py - a.y;
  const rbX = c.px - b.x;
  const rbY = c.py - b.y;
  const rnA = raX * c.ny - raY * c.nx;
  const rnB = rbX * c.ny - rbY * c.nx;
  const invMassSum = a.invMass + b.invMass + a.invInertia * rnA * rnA + b.invInertia * rnB * rnB;
  if (invMassSum === 0) return 0;
  // Restitution only when the impact is fast enough to be a real bounce.
  const restitution = vn < -120 ? Math.min(a.restitution, b.restitution) : 0;
  let jn = (-(vn - restitution * Math.min(vn, 0)) * restitutionScale) / invMassSum;
  // Accumulated normal impulse never pulls the bodies together.
  const oldJn = c.jn;
  c.jn = Math.max(0, oldJn + jn);
  jn = c.jn - oldJn;
  applyImpulse(a, c.px, c.py, -c.nx * jn, -c.ny * jn);
  applyImpulse(b, c.px, c.py, c.nx * jn, c.ny * jn);
  // Friction, clamped by the normal impulse so far.
  const va2 = bodyVelocityAt(a, c.px, c.py);
  const vb2 = bodyVelocityAt(b, c.px, c.py);
  const tx = -c.ny;
  const ty = c.nx;
  const vt = (vb2.x - va2.x) * tx + (vb2.y - va2.y) * ty;
  const mu = Math.sqrt(a.friction * b.friction);
  let jt = (-vt / invMassSum) * 0.9;
  const maxFriction = mu * c.jn;
  const oldJt = c.jt;
  c.jt = Math.max(-maxFriction, Math.min(maxFriction, oldJt + jt));
  jt = c.jt - oldJt;
  applyImpulse(a, c.px, c.py, -tx * jt, -ty * jt);
  applyImpulse(b, c.px, c.py, tx * jt, ty * jt);
  return Math.abs(jn);
}

function positionalCorrection(c) {
  const { a, b } = c;
  const total = a.invMass + b.invMass;
  if (total === 0 || c.pen <= 0.5) return;
  // Push apart 80% of the penetration past a small slop, split by inverse mass.
  const correction = ((c.pen - 0.5) * 0.8) / total;
  a.x -= c.nx * correction * a.invMass;
  a.y -= c.ny * correction * a.invMass;
  b.x += c.nx * correction * b.invMass;
  b.y += c.ny * correction * b.invMass;
  c.pen *= 0.2;
}

function solveJoint(joint, onBreak, h) {
  if (joint.broken) return;
  const { a, b } = joint;
  const wa = worldPoint(a, joint.ax, joint.ay);
  const wb = worldPoint(b, joint.bx, joint.by);
  let dx = wb.x - wa.x;
  let dy = wb.y - wa.y;
  const dist = Math.hypot(dx, dy) || 0.0001;
  dx /= dist;
  dy /= dist;
  if (joint.kind === 'spring') {
    // A soft spring: a tenth of a pin's pull, so it stretches and bounces.
    const stretch = dist - joint.rest;
    const invSum = a.invMass + b.invMass;
    if (invSum === 0) return;
    const correction = (stretch * 0.06) / invSum;
    a.x += dx * correction * a.invMass;
    a.y += dy * correction * a.invMass;
    b.x -= dx * correction * b.invMass;
    b.y -= dy * correction * b.invMass;
    applyJointVelocity(a, b, wa, wb, dx, dy, 0.2);
    return;
  }
  // Pin: a rigid distance constraint, held by Baumgarte stabilization — a
  // velocity bias that closes the stretch, solved with the full effective mass
  // at the anchors (translation plus the lever arm's rotation). A plain
  // positional shove of the centres cannot close stretch caused by a beam
  // rotating about its pin, so the joint went soft under load; the bias can.
  const stretch = dist - joint.rest;
  if (Math.abs(stretch) > joint.breakStretch) {
    joint.broken = true;
    if (onBreak) onBreak(joint, (wa.x + wb.x) / 2, (wa.y + wb.y) / 2);
    return;
  }
  const invSum = a.invMass + b.invMass;
  if (invSum === 0) return;
  const bias = (-0.3 * stretch) / h;
  applyJointVelocityBias(a, b, wa, wb, dx, dy, bias);
}

/**
 * One velocity-level impulse along (dx, dy) at the joint anchors, driving the
 * separating velocity toward `bias` (0 = hold still). Uses the full effective
 * mass at the anchors — linear plus the rotational term — so a beam pinned at
 * its end is not flung apart by its own lever arm.
 */
function applyJointVelocityBias(a, b, wa, wb, dx, dy, bias) {
  const va = bodyVelocityAt(a, wa.x, wa.y);
  const vb = bodyVelocityAt(b, wb.x, wb.y);
  const vn = (vb.x - va.x) * dx + (vb.y - va.y) * dy;
  const raX = wa.x - a.x;
  const raY = wa.y - a.y;
  const rbX = wb.x - b.x;
  const rbY = wb.y - b.y;
  const rnA = raX * dy - raY * dx;
  const rnB = rbX * dy - rbY * dx;
  const invMassSum = a.invMass + b.invMass + a.invInertia * rnA * rnA + b.invInertia * rnB * rnB;
  if (invMassSum === 0) return;
  const j = (-(vn - bias)) / invMassSum;
  applyImpulse(a, wa.x, wa.y, -dx * j, -dy * j);
  applyImpulse(b, wb.x, wb.y, dx * j, dy * j);
}

/**
 * One velocity-level impulse along (dx, dy) at the joint anchors, killing `factor`
 * of the separating velocity. Uses the full effective mass, rotation included.
 */
function applyJointVelocity(a, b, wa, wb, dx, dy, factor) {
  const va = bodyVelocityAt(a, wa.x, wa.y);
  const vb = bodyVelocityAt(b, wb.x, wb.y);
  const vn = (vb.x - va.x) * dx + (vb.y - va.y) * dy;
  const raX = wa.x - a.x;
  const raY = wa.y - a.y;
  const rbX = wb.x - b.x;
  const rbY = wb.y - b.y;
  const rnA = raX * dy - raY * dx;
  const rnB = rbX * dy - rbY * dx;
  const invMassSum = a.invMass + b.invMass + a.invInertia * rnA * rnA + b.invInertia * rnB * rnB;
  if (invMassSum === 0) return;
  const j = (-vn * factor) / invMassSum;
  applyImpulse(a, wa.x, wa.y, -dx * j, -dy * j);
  applyImpulse(b, wb.x, wb.y, dx * j, dy * j);
}

/**
 * One fixed physics step over the world's bodies and joints. `events` collects
 * impact reports {x, y, strength} for particles and shake; `drag` is the mouse
 * spring {body, lx, ly, x, y} or null; `wind` is a horizontal acceleration.
 */
export function stepPhysics(bodies, joints, dt, opts = {}) {
  const gravityScale = opts.gravityScale ?? 1;
  const wind = opts.wind ?? 0;
  const events = opts.events ?? [];
  const onBreak = opts.onBreak;
  const sub = SOLVER.substeps;
  const h = dt / sub;
  for (let s = 0; s < sub; s += 1) {
    // Forces and integration.
    for (const body of bodies) {
      if (body.static || body.dead || body.asleep) continue;
      body.vy += GRAVITY * gravityScale * h;
      body.vx += wind * h;
      body.vx *= 0.999;
      body.vy *= 0.999;
      body.av *= 0.999;
      body.x += body.vx * h;
      body.y += body.vy * h;
      body.angle += body.av * h;
    }
    // Mouse drag: a stiff spring from the grabbed point to the pointer.
    if (opts.drag && opts.drag.body && !opts.drag.body.dead) {
      const drag = opts.drag;
      const anchor = worldPoint(drag.body, drag.lx, drag.ly);
      const k = 0.12;
      const fx = (drag.x - anchor.x) * k;
      const fy = (drag.y - anchor.y) * k;
      drag.body.vx += fx * drag.body.invMass * 60;
      drag.body.vy += fy * drag.body.invMass * 60;
      drag.body.av *= 0.9;
    }
    // Joints, several passes so a chain of beams holds together. h is the substep
    // length, which the Baumgarte bias in the pin solver needs.
    for (let i = 0; i < SOLVER.joint; i += 1) {
      for (const joint of joints) solveJoint(joint, onBreak, h);
    }
    // Contacts. Bodies a joint already holds together never collide: two beams
    // sharing a weld point overlap in a wedge near it, and the contact solver
    // would shove them apart until the joint itself snapped. Beams never collide
    // with each other at all — they are structural and connect through joints;
    // planks, crates and balls still collide with everything.
    const joined = new Set();
    for (const joint of joints) {
      joined.add(`${joint.a.id},${joint.b.id}`);
      joined.add(`${joint.b.id},${joint.a.id}`);
    }
    const contacts = [];
    for (let i = 0; i < bodies.length; i += 1) {
      const a = bodies[i];
      if (a.dead) continue;
      for (let j = i + 1; j < bodies.length; j += 1) {
        const b = bodies[j];
        if (b.dead) continue;
        if (a.shape === 'beam' && b.shape === 'beam') continue;
        if (joined.has(`${a.id},${b.id}`)) continue;
        // Cheap broadphase: bounding circles.
        const ra = a.kind === 'circle' ? a.r : Math.hypot(a.w, a.h) / 2;
        const rb = b.kind === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (dx * dx + dy * dy > (ra + rb) * (ra + rb)) continue;
        const cs = collidePair(a, b);
        if (cs) contacts.push(...cs);
      }
    }
    for (let i = 0; i < SOLVER.contact; i += 1) {
      for (const c of contacts) {
        const impact = solveContact(c, 1);
        if (i === 0 && impact > 900 && events.length < 24) {
          events.push({ x: c.px, y: c.py, strength: impact });
        }
      }
    }
    for (const c of contacts) positionalCorrection(c);
    // Sleep: a slow body resting on something stops integrating until touched.
    for (const body of bodies) {
      if (body.static || body.dead) continue;
      const speed = Math.hypot(body.vx, body.vy) + Math.abs(body.av) * 20;
      if (speed < 6) {
        body.sleepTimer += h;
        if (body.sleepTimer > 0.6) body.asleep = true;
      } else {
        body.sleepTimer = 0;
        body.asleep = false;
      }
    }
    // A contact wakes a sleeping body it touches.
    for (const c of contacts) {
      if (c.a.asleep) { c.a.asleep = false; c.a.sleepTimer = 0; }
      if (c.b.asleep) { c.b.asleep = false; c.b.sleepTimer = 0; }
    }
  }
  // Prune broken joints and dead bodies (the world removes dead bodies itself).
  for (let i = joints.length - 1; i >= 0; i -= 1) {
    if (joints[i].broken || joints[i].a.dead || joints[i].b.dead) joints.splice(i, 1);
  }
}

/** Radial blast: everything within radius is thrown away from (x, y). */
export function explode(bodies, joints, x, y, radius, power, onBreak) {
  for (const body of bodies) {
    if (body.static || body.dead) continue;
    const dx = body.x - x;
    const dy = body.y - y;
    const dist = Math.hypot(dx, dy);
    if (dist > radius + 40) continue;
    const falloff = 1 - Math.min(1, dist / radius);
    const nx = dist === 0 ? 0 : dx / dist;
    const ny = dist === 0 ? -1 : dy / dist;
    const impulse = power * falloff;
    body.vx += nx * impulse * body.invMass * 60;
    body.vy += ny * impulse * body.invMass * 60 - impulse * 0.25 * body.invMass * 60;
    body.av += (nx * 0.4 - 0.2) * impulse * 0.002;
    body.asleep = false;
    body.sleepTimer = 0;
  }
  // Weak joints near the blast snap.
  for (const joint of joints) {
    if (joint.broken) continue;
    const wa = worldPoint(joint.a, joint.ax, joint.ay);
    const dist = Math.hypot(wa.x - x, wa.y - y);
    if (dist < radius * 0.8) {
      joint.broken = true;
      if (onBreak) onBreak(joint, wa.x, wa.y);
    }
  }
  for (let i = joints.length - 1; i >= 0; i -= 1) {
    if (joints[i].broken) joints.splice(i, 1);
  }
}

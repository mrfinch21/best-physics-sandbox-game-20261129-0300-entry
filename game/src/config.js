// Timberworks — every tuning number, tool and challenge definition in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales the canvas to
// the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720, groundY: 640 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display rate. */
export const STEP = 1 / 60;

/** Gravity in px/s^2, scaled by the world's gravityScale (1, 0.5 or 0). */
export const GRAVITY = 1500;

/** Solver iterations per fixed step. */
export const SOLVER = { contact: 6, joint: 16, substeps: 2 };

/** Material table: density (mass per area, arbitrary units), friction, restitution. */
export const MATERIALS = {
  wood:   { density: 0.55, friction: 0.55, restitution: 0.08, base: '#b07a3e', dark: '#8a5c28', light: '#d9a55c' },
  metal:  { density: 1.4,  friction: 0.35, restitution: 0.18, base: '#8f9aa8', dark: '#5d6875', light: '#c3cfdb' },
  steel:  { density: 2.6,  friction: 0.3,  restitution: 0.15, base: '#6e7a88', dark: '#454f5a', light: '#aeb9c6' },
  stone:  { density: 1.7,  friction: 0.75, restitution: 0.04, base: '#9a938a', dark: '#6f6960', light: '#c4bcb0' },
  rubber: { density: 0.8,  friction: 0.95, restitution: 0.55, base: '#3e4a5a', dark: '#2a3340', light: '#5d6d80' },
  glass:  { density: 0.9,  friction: 0.2,  restitution: 0.3,  base: '#a8d8e0', dark: '#6fa8b5', light: '#d8f0f4' },
};

/** Build tools, in toolbar order. kind: what a click/drag does. */
export const TOOLS = [
  { id: 'grab',   label: 'Grab',   hint: 'Drag parts around — click and hold a body to pick it up' },
  { id: 'ball',   label: 'Ball',   hint: 'Click to drop a rubber ball' },
  { id: 'box',    label: 'Crate',  hint: 'Click to drop a wooden crate' },
  { id: 'plank',  label: 'Plank',  hint: 'Drag to lay a wooden plank between two points' },
  { id: 'beam',   label: 'Beam',   hint: 'Drag to bolt a steel beam — it welds to whatever it touches' },
  { id: 'wheel',  label: 'Wheel',  hint: 'Click to drop a wheel — it rolls, and welds to a chassis it overlaps' },
  { id: 'spring', label: 'Spring', hint: 'Click one body, then another, to link them with a spring' },
  { id: 'bomb',   label: 'Bomb',   hint: 'Click to detonate — blasts parts apart and snaps weak joints' },
  { id: 'erase',  label: 'Erase',  hint: 'Click a part to remove it (and its joints)' },
];

/** The four modes: free play plus three staged challenges. */
export const MODES = [
  { id: 'free',   label: 'Free Play',  goal: 'Build anything. No budget, no timer — just timber, steel and gravity.' },
  { id: 'bridge', label: 'Bridge the Gap', goal: 'Span the chasm with at most 12 parts, then press TEST — the steel load ball must roll across to the far cliff.' },
  { id: 'tower',  label: 'Topple the Tower', goal: 'Three wrecking balls. Click anywhere to fire from the cannon. Knock 80% of the tower off its platform.' },
  { id: 'cart',   label: 'Cart to the Flag', goal: 'Build a cart on the ramp — chassis plus wheels — then press LAUNCH and roll it to the flag.' },
];

export const CHALLENGE = {
  bridge: { budget: 12, gapLeft: 430, gapRight: 850, loadX: 330, loadY: 560, loadR: 22, targetX: 880 },
  tower:  { balls: 3, platformX: 880, platformY: 560, platformW: 260, needToppled: 0.8, cannonX: 130, cannonY: 560 },
  cart:   { flagX: 1130, rampX: 120, rampY: 560, launchPower: 520 },
};

export const PALETTE = {
  skyTop: '#7ec8e3', skyMid: '#bfe6f2', skyLow: '#f6e7c1',
  hillFar: '#8fb573', hillNear: '#6a9a52',
  groundTop: '#7a9a4e', ground: '#5d7a38', dirt: '#6b4f2a', dirtDark: '#4e3a1e',
  panel: '#20242e', panelEdge: '#3a4152', text: '#f2f4f7', muted: '#9aa3b2',
  accent: '#f2b23e', danger: '#e5534b', good: '#58c472',
  chasm: '#2b1d12',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score per challenge is kept between visits (this browser only). */
export const BEST_KEY = 'timberworks.best';

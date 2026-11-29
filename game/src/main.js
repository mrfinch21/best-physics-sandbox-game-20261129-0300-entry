// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between three screens: title, play and paused. The toolbar and
// mode buttons are built from config.js so the DOM always matches the tools.
//
// ?seed=N fixes the scene's randomness. ?shot=start|play|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.
import { BEST_KEY, MODES, STEP, TOOLS } from './config.js';
import { createRandom } from './random.js';
import { createWorld, modeGoal } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest(mode) {
  try {
    return Number.parseInt(window.localStorage.getItem(`${BEST_KEY}.${mode}`) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(mode, value) {
  try {
    window.localStorage.setItem(`${BEST_KEY}.${mode}`, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

/**
 * Build the DOM chrome — toolbar, mode buttons, header controls — around the
 * world. The same chrome renders in shot mode (input null: the buttons are
 * inert but visible, and syncMode labels the staged scene without touching
 * the world), so a screenshot shows the game as a player sees it, not a
 * bare canvas. Hooks let the live game wire pause and per-mode best scores
 * back in; the shot path passes none.
 */
function buildChrome(world, input, hooks = {}) {
  const { onMode = () => {}, onPause = () => {} } = hooks;

  // ---- DOM: toolbar, mode buttons, header controls ----
  const toolbar = document.getElementById('toolbar');
  const toolButtons = new Map();
  TOOLS.forEach((toolDef, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tool';
    button.textContent = `${index + 1} ${toolDef.label}`;
    button.title = toolDef.hint;
    button.addEventListener('click', () => selectTool(toolDef.id));
    toolbar.appendChild(button);
    toolButtons.set(toolDef.id, button);
  });

  const modeBar = document.getElementById('modes');
  const modeButtons = new Map();
  for (const modeDef of MODES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mode';
    button.textContent = modeDef.label;
    button.addEventListener('click', () => selectMode(modeDef.id));
    modeBar.appendChild(button);
    modeButtons.set(modeDef.id, button);
  }

  const scoreEl = document.getElementById('score');
  const hintEl = document.getElementById('hint');
  const goalEl = document.getElementById('goal');
  const actionBtn = document.getElementById('action');
  const pauseBtn = document.getElementById('pause');
  const gravityBtn = document.getElementById('gravity');
  const windBtn = document.getElementById('wind');
  const clearBtn = document.getElementById('clear');

  function selectTool(id) {
    if (input) input.setTool(id);
    for (const [key, button] of toolButtons) button.classList.toggle('active', key === id);
    const def = TOOLS.find((t) => t.id === id);
    hintEl.textContent = def ? def.hint : '';
    announce(def ? `${def.label}. ${def.hint}` : '');
  }

  // Labels only: the mode buttons, goal line and action button for a mode,
  // without touching the world (the shot path stages its scene first).
  function syncMode(id) {
    for (const [key, button] of modeButtons) button.classList.toggle('active', key === id);
    goalEl.textContent = modeGoal(id);
    actionBtn.textContent = id === 'bridge' ? 'TEST BRIDGE' : id === 'cart' ? 'LAUNCH' : id === 'tower' ? 'CLICK SCENE TO FIRE' : 'FREE PLAY';
    actionBtn.disabled = id === 'tower' || id === 'free';
  }

  function selectMode(id) {
    world.setMode(id);
    onMode(id);
    syncMode(id);
    announce(`${MODES.find((m) => m.id === id).label}. ${modeGoal(id)}`);
  }

  actionBtn.addEventListener('click', () => {
    if (world.state.mode === 'bridge') world.testBridge();
    else if (world.state.mode === 'cart') world.launchCart();
  });
  pauseBtn.addEventListener('click', () => onPause());
  gravityBtn.addEventListener('click', () => { world.setGravity(); refreshToggles(); });
  windBtn.addEventListener('click', () => { world.setWind(); refreshToggles(); });
  clearBtn.addEventListener('click', () => { world.reset(); announce('Cleared.'); });

  function refreshToggles() {
    gravityBtn.textContent = `Gravity ${world.state.gravityScale === 1 ? '1g' : world.state.gravityScale === 0.5 ? '0.5g' : '0g'}`;
    windBtn.textContent = `Wind ${world.state.windOn ? 'on' : 'off'}`;
    windBtn.classList.toggle('active', world.state.windOn);
  }

  function announce(message) {
    status.textContent = message;
  }

  return { selectTool, selectMode, syncMode, refreshToggles, announce, scoreEl, goalEl };
}

function runShot(name) {
  const scene = stageShot(name, world);
  // The chrome renders around the staged scene, labelled for its mode.
  const chrome = buildChrome(world, null);
  chrome.selectTool('grab');
  chrome.syncMode(world.state.mode);
  chrome.refreshToggles();
  // The header score matches the staged result (the end shot's banner says
  // 400, so the header must not say 0).
  if (scene.best > 0) chrome.scoreEl.textContent = `Score ${scene.best} · Best ${scene.best}`;
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, null);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, world);
  let screen = SCREEN_TITLE;
  let best = readBest(world.state.mode);
  let accumulator = 0;
  let last = performance.now();

  const chrome = buildChrome(world, input, {
    onMode: (id) => { best = readBest(id); },
    onPause: () => togglePause(),
  });
  const { selectTool, selectMode, refreshToggles, announce, scoreEl, goalEl } = chrome;

  // ---- Screens and the loop ----
  let lastScoreText = '';
  function refreshHud() {
    const s = world.state;
    const parts = s.mode === 'bridge' ? ` · Parts ${s.partsUsed}/12` : '';
    const balls = s.mode === 'tower' ? ` · Balls ${s.ballsLeft}` : '';
    const dist = s.mode === 'cart' && s.cartLaunched ? ` · Best ${Math.round(s.cartBest)}px` : '';
    const text = `Score ${s.score} · Best ${best}${parts}${balls}${dist}`;
    if (text !== lastScoreText) {
      lastScoreText = text;
      scoreEl.textContent = text;
    }
    if (s.message) {
      goalEl.textContent = s.message;
      s.message = '';
    }
  }

  function togglePause() {
    if (screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      world.state.paused = true;
      announce('Paused.');
    } else if (screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      world.state.paused = false;
      announce('Playing.');
    }
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    world.state.paused = false;
    world.state.title = false;
    announce('Playing. Build something.');
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && screen === SCREEN_TITLE) startGame();
    else if (actions & ACTION_PAUSE && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED)) togglePause();
    else if (actions & ACTION_CONFIRM && screen === SCREEN_PAUSED) togglePause();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY && !world.state.paused) {
      while (accumulator >= STEP) {
        world.step(STEP);
        accumulator -= STEP;
        if (world.state.result && world.state.score > best) {
          best = world.state.score;
          saveBest(world.state.mode, best);
        }
      }
    } else {
      accumulator = 0;
    }
    refreshHud();
    renderer.draw(world.state, screen, best, input.ghost);
  }

  // Leaving the tab pauses a running game rather than letting things fall unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) togglePause();
  });

  selectTool('grab');
  selectMode('free');
  refreshToggles();
  // The title screen starts on a canvas click as well as on Space/Enter; the
  // input layer ignores clicks while world.state.title is set (see input.js).
  world.state.title = true;
  canvas.addEventListener('pointerdown', () => {
    if (screen === SCREEN_TITLE) startGame();
  });
  announce('Timberworks. Click anywhere to start.');
  // Debug handle for playtests: state, score and a one-line summary.
  window.__timber = {
    world,
    input,
    screen: () => screen,
    summary: () => JSON.stringify({
      mode: world.state.mode,
      bodies: world.state.bodies.length,
      joints: world.state.joints.length,
      score: world.state.score,
      result: world.state.result,
      parts: world.state.partsUsed,
      balls: world.state.ballsLeft,
    }),
  };
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

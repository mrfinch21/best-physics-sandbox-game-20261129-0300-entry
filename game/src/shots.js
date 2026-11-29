// The screenshot scenes behind ?shot=start|play|end. Each one builds a scene with the
// same tools a player has, then plays the real physics forward for a fixed number of
// steps, so the frame is what a short game really looks like and the same seed always
// gives the same frame.
import { STEP } from './config.js';
import { SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** Build a little yard in free play: two crate towers, a plank bridge, a beam frame. */
function buildYard(world) {
  world.setMode('free');
  // A pyramid of crates on the left.
  world.spawnSpan(250, 540, 430, 540, 'plank');
  world.spawnSpan(430, 540, 610, 540, 'plank');
  world.spawnSpan(250, 540, 250, 400, 'beam');
  world.spawnSpan(610, 540, 610, 400, 'beam');
  world.spawnSpan(250, 400, 610, 400, 'beam');
  world.spawnBall(340, 300, 0);
  world.spawnBall(520, 260, 0);
  world.spawnWheel(700, 500);
  world.spawnBox(820, 560);
  world.spawnBox(880, 560);
  world.spawnBox(850, 500);
  world.spawnBall(980, 300, 0);
}

/** An under-slung truss across the chasm, then the load ball rolls onto it. The deck
 * (two chord beams) is the only thing at the ball's level — the king post and the
 * diagonals hang below it, so nothing stands in the ball's path. */
function buildBridge(world) {
  world.setMode('bridge');
  const g = world.spawnSpan.bind(world);
  // Deck: two chord beams meeting at the centre post (their ends sit inside the
  // cliff tops at y 642, so they weld to the ground there).
  g(430, 642, 640, 642, 'beam');
  g(640, 642, 850, 642, 'beam');
  // King post hanging below the centre, and the two diagonals from the cliffs
  // down to its foot: together they triangulate the span.
  g(640, 642, 640, 700, 'beam');
  g(430, 642, 640, 700, 'beam');
  g(850, 642, 640, 700, 'beam');
}

/** Three cannon shots at the tower, spaced so each lands before the next fires. */
function toppleTower(world) {
  world.setMode('tower');
  // Three cannon shots sweeping the tower's second row, spaced so each lands
  // before the next fires: the middle gives way and the pyramid comes down.
  const shots = [
    { at: 0, x: 960, y: 500 },
    { at: 72, x: 1010, y: 500 },
    { at: 144, x: 1060, y: 500 },
  ];
  let fired = 0;
  for (let step = 0; step < 600; step += 1) {
    while (fired < shots.length && step >= shots[fired].at) {
      world.fireCannon(shots[fired].x, shots[fired].y);
      fired += 1;
    }
    world.step(STEP);
  }
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  if (name === 'play') {
    buildBridge(world);
    world.testBridge();
    // The load ball is mid-span, the truss sagging under it (90 steps ≈ 1.5s:
    // the ball rolls at ~320px/s and crosses in ~1.9s, so 2.5s is already won).
    for (let i = 0; i < 90; i += 1) world.step(STEP);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'end') {
    toppleTower(world);
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  buildYard(world);
  for (let i = 0; i < 150; i += 1) world.step(STEP);
  return { screen: SCREEN_PLAY, best: 0 };
}

export { SCREEN_PAUSED, SCREEN_TITLE };

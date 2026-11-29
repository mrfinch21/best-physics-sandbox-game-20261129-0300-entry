// Keyboard and pointer input for Timberworks. Pointer events on the canvas become
// tool actions in the world: grab-and-drag with a mouse spring, click-to-spawn,
// drag-to-lay a plank or beam, two-click springs, bombs and erasing. Keys 1-9 pick a
// tool, P pauses, G cycles gravity, W toggles wind, Space starts or pauses.
import { FIELD, TOOLS } from './config.js';
import { bodyContains } from './physics.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

const PAUSE_KEYS = new Set(['KeyP', 'Escape']);
const CONFIRM_KEYS = new Set(['Space', 'Enter']);

export function createInput(canvas, world) {
  let tool = 'grab';
  let actions = 0;
  let dragStart = null; // { px, py, x, y, tool } while laying a plank/beam
  let pointerDown = false;

  function toLogical(event) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
    const ox = (rect.width - FIELD.width * scale) / 2;
    const oy = (rect.height - FIELD.height * scale) / 2;
    return {
      x: (event.clientX - rect.left - ox) / scale,
      y: (event.clientY - rect.top - oy) / scale,
    };
  }

  function topBodyAt(x, y) {
    const bodies = world.state.bodies;
    for (let i = bodies.length - 1; i >= 0; i -= 1) {
      const body = bodies[i];
      if (!body.static && !body.dead && bodyContains(body, x, y)) return body;
    }
    return null;
  }

  function onDown(event) {
    if (world.state.paused || world.state.title) return;
    const { x, y } = toLogical(event);
    pointerDown = true;
    canvas.setPointerCapture?.(event.pointerId);
    if (tool === 'grab') {
      if (world.state.mode === 'tower') {
        // In Topple the Tower the grab click fires the cannon.
        world.fireCannon(x, y);
        return;
      }
      const body = topBodyAt(x, y);
      if (body) {
        const local = { x: x - body.x, y: y - body.y };
        // Rotate the offset into the body's local frame.
        const c = Math.cos(-body.angle);
        const s = Math.sin(-body.angle);
        world.state.drag = {
          body,
          lx: local.x * c - local.y * s,
          ly: local.x * s + local.y * c,
          x, y,
        };
        body.asleep = false;
        body.sleepTimer = 0;
      }
      return;
    }
    if (tool === 'ball') world.spawnBall(x, y);
    else if (tool === 'box') world.spawnBox(x, y);
    else if (tool === 'wheel') world.spawnWheel(x, y);
    else if (tool === 'spring') world.spawnSpring(x, y);
    else if (tool === 'bomb') world.detonate(x, y);
    else if (tool === 'erase') world.removeBodyAt(x, y);
    else if (tool === 'plank' || tool === 'beam') {
      dragStart = { px: x, py: y, x, y, tool };
    }
  }

  function onMove(event) {
    const { x, y } = toLogical(event);
    if (world.state.drag) {
      world.state.drag.x = x;
      world.state.drag.y = y;
    }
    if (dragStart) {
      dragStart.x = x;
      dragStart.y = y;
    }
  }

  function onUp() {
    pointerDown = false;
    if (world.state.drag) world.state.drag = null;
    if (dragStart) {
      const { px, py, x, y, tool: spanTool } = dragStart;
      dragStart = null;
      world.spawnSpan(px, py, x, y, spanTool);
    }
  }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (PAUSE_KEYS.has(event.code)) actions |= ACTION_PAUSE;
    else if (CONFIRM_KEYS.has(event.code)) actions |= ACTION_CONFIRM;
    else if (event.code.startsWith('Digit')) {
      const index = Number.parseInt(event.code.slice(5), 10) - 1;
      if (index >= 0 && index < TOOLS.length) setTool(TOOLS[index].id);
    } else if (event.code === 'KeyG') world.setGravity?.();
    else if (event.code === 'KeyW') world.setWind?.();
    else return;
    event.preventDefault();
  });

  function setTool(id) {
    tool = id;
    world.state.drag = null;
    dragStart = null;
    world.state.springFrom = null;
  }

  return {
    get tool() { return tool; },
    setTool,
    /** The in-progress plank/beam drag, for the renderer's ghost preview. */
    get ghost() { return dragStart; },
    get pointerDown() { return pointerDown; },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}

import * as THREE from 'three';
import {
  createInitialState, tick, EMBERBROOK,
  type Command, type GameState,
} from '@claudescape/core';
import { createFollowCamera } from './camera';
import { attachInput } from './input';
import { createGameScene } from './scene';
import { initUI } from './ui';
import { loadSave, saveNow } from './save';

const TICK_MS = 600;
const MAX_CATCHUP_TICKS = 3;
const AUTOSAVE_EVERY = 10;

// --- State ----------------------------------------------------------------
const loaded = loadSave();
let state: GameState =
  loaded.state ??
  createInitialState(crypto.getRandomValues(new Uint32Array(1))[0]!);
let prevState: GameState = state;
const pending: Command[] = [];
const enqueue = (cmd: Command) => pending.push(cmd);

// --- Rendering --------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.getElementById('app')!.appendChild(renderer.domElement);

const gameScene = createGameScene(EMBERBROOK, state);
const followCam = createFollowCamera(renderer.domElement);
attachInput(renderer.domElement, followCam.camera, gameScene, enqueue);
const ui = initUI(enqueue);

if (loaded.hadStaleSave) ui.toast('Save was from an older world — fresh start!');

window.addEventListener('resize', () => {
  followCam.handleResize();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Helpers ----------------------------------------------------------------
const playerWorldPos = new THREE.Vector3();
function interpolatedPlayerPos(alpha: number): THREE.Vector3 {
  const a = prevState.player.tile;
  const b = state.player.tile;
  playerWorldPos.set(a.x + (b.x - a.x) * alpha, 0, a.y + (b.y - a.y) * alpha);
  return playerWorldPos;
}

function playerScreenPos(): { x: number; y: number } {
  const v = playerWorldPos.clone();
  v.y += 1.6;
  v.project(followCam.camera);
  return {
    x: ((v.x + 1) / 2) * window.innerWidth,
    y: ((1 - v.y) / 2) * window.innerHeight,
  };
}

// --- Game loop ----------------------------------------------------------------
let accumulator = 0;
let lastTime = performance.now();
let ticksSinceSave = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  accumulator += now - lastTime;
  lastTime = now;
  accumulator = Math.min(accumulator, TICK_MS * MAX_CATCHUP_TICKS);

  let ticked = false;
  while (accumulator >= TICK_MS) {
    accumulator -= TICK_MS;
    prevState = state;
    state = tick(state, pending.splice(0));
    ticked = true;
    if (++ticksSinceSave >= AUTOSAVE_EVERY) {
      saveNow(state);
      ticksSinceSave = 0;
    }
  }

  const alpha = Math.min(accumulator / TICK_MS, 1);
  const pos = interpolatedPlayerPos(alpha);
  gameScene.playerMesh.position.copy(pos);
  followCam.follow(pos);
  gameScene.animate(now);

  if (ticked) {
    gameScene.syncNodes(state);
    ui.render(state, playerScreenPos());
  }

  renderer.render(gameScene.scene, followCam.camera);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveNow(state);
});

requestAnimationFrame(frame);

// Dev/test hook: project a tile to screen pixels through the live camera, and
// snapshot the current sim state. Used by automated browser verification.
declare global {
  interface Window {
    __cs: {
      project(x: number, y: number): { x: number; y: number };
      state(): GameState;
    };
  }
}
window.__cs = {
  project(x: number, y: number) {
    const v = new THREE.Vector3(x, 0.5, y);
    v.project(followCam.camera);
    return { x: ((v.x + 1) / 2) * window.innerWidth, y: ((1 - v.y) / 2) * window.innerHeight };
  },
  state: () => state,
};

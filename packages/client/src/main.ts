import * as THREE from 'three';
import { EMBERBROOK, type Command, type GameState } from '@claudescape/core';
import { createFollowCamera } from './camera';
import { attachInput } from './input';
import { createGameScene } from './scene';
import { initUI } from './ui';
import { NetSim } from './net';
import { createLocalSim, type Sim } from './sim';
import { loadSave, loadSessionId, saveNow, saveSessionId } from './save';

// --- Transport selection --------------------------------------------------
// `?server=ws://host:port` (or VITE_SERVER_URL) → authoritative NetSim.
// Otherwise the in-browser LocalSim (offline play, unchanged v1 behaviour).
const params = new URLSearchParams(location.search);
const serverUrl = params.get('server') ?? import.meta.env.VITE_SERVER_URL;

let statusToast: ((msg: string) => void) | null = null;
let staleToast = false;
const sim: Sim = serverUrl
  ? new NetSim(serverUrl, {
      sessionId: loadSessionId(),
      onSession: saveSessionId,
      onStatus: (s, detail) =>
        statusToast?.(s === 'open' ? 'Connected to server.' : detail ?? 'Disconnected — reconnecting…'),
    })
  : (() => {
      const loaded = loadSave();
      staleToast = loaded.hadStaleSave;
      return createLocalSim(loaded.state, { onPersist: saveNow });
    })();

const enqueue = (cmd: Command) => sim.enqueue(cmd);

// --- Rendering ------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.getElementById('app')!.appendChild(renderer.domElement);

const gameScene = createGameScene(EMBERBROOK, sim.state);
const followCam = createFollowCamera(renderer.domElement);
attachInput(renderer.domElement, followCam.camera, gameScene, enqueue);
const ui = initUI(enqueue);

if (staleToast) ui.toast('Save was from an older world — fresh start!');
// Wire status toasts now that the UI exists; NetSim reports real open/close events.
statusToast = (msg) => ui.toast(msg);

window.addEventListener('resize', () => {
  followCam.handleResize();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// State advanced (a tick boundary crossed): resync node meshes + HUD.
sim.onTick(() => {
  gameScene.syncNodes(sim.state);
  ui.render(sim.state, playerScreenPos());
});

// --- Helpers --------------------------------------------------------------
const playerWorldPos = new THREE.Vector3();
function interpolatedPlayerPos(alpha: number): THREE.Vector3 {
  const a = sim.prevState.player.tile;
  const b = sim.state.player.tile;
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

// --- Render loop (single RAF; the sim owns tick timing via pump) -----------
sim.start();
function frame(now: number): void {
  requestAnimationFrame(frame);
  sim.pump(now);

  const pos = interpolatedPlayerPos(sim.alpha());
  gameScene.playerMesh.position.copy(pos);
  followCam.follow(pos);
  gameScene.animate(now);

  renderer.render(gameScene.scene, followCam.camera);
}

// Ensure the HUD reflects initial state before the first tick.
ui.render(sim.state, playerScreenPos());

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && !serverUrl) saveNow(sim.state);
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
  state: () => sim.state,
};

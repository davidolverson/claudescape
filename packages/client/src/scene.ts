import * as THREE from 'three';
import { NODE_KINDS, type GameState, type GodId, type WorldMap } from '@claudescape/core';
import {
  buildBankChest, buildCampfire, buildDepletedMesh, buildNodeMesh, buildPlayer, buildShrine, PALETTE,
} from './assets';

export interface GameScene {
  scene: THREE.Scene;
  playerMesh: THREE.Object3D;
  /** Flat, invisible-to-logic plane used for ground picking. */
  groundPickPlane: THREE.Mesh;
  /** nodeId → group; group.userData.nodeId is set for picking. */
  nodeGroups: Map<number, THREE.Group>;
  bankMesh: THREE.Object3D;
  /** godId → shrine group; group.userData.shrine is set for picking. */
  shrineMeshes: Map<GodId, THREE.Object3D>;
  /** Sync node visuals + positions with a fresh core state. */
  syncNodes(state: GameState): void;
  /** Per-frame cosmetic animation (fishing ring bob, flame flicker). */
  animate(elapsedMs: number): void;
}

export function createGameScene(world: WorldMap, initial: GameState): GameScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0e131a);
  scene.fog = new THREE.Fog(0x0e131a, 30, 70);

  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const sun = new THREE.DirectionalLight(0xfff2d8, 1.1);
  sun.position.set(18, 30, 12);
  scene.add(sun);

  // --- Terrain -----------------------------------------------------------
  // Base grass slab under everything.
  const grass = new THREE.Mesh(
    new THREE.BoxGeometry(world.width, 0.5, world.height),
    new THREE.MeshLambertMaterial({ color: PALETTE.grass }),
  );
  grass.position.set(world.width / 2 - 0.5, -0.25, world.height / 2 - 0.5);
  scene.add(grass);

  // Checker variation so movement reads against the ground.
  const darkTiles: THREE.Vector3[] = [];
  const waterTiles: THREE.Vector3[] = [];
  const cliffTiles: THREE.Vector3[] = [];
  for (let y = 0; y < world.height; y++) {
    for (let x = 0; x < world.width; x++) {
      const t = world.terrain[y * world.width + x]!;
      if (t === 'water') waterTiles.push(new THREE.Vector3(x, 0, y));
      else if (t === 'cliff') cliffTiles.push(new THREE.Vector3(x, 0, y));
      else if ((x + y) % 2 === 0) darkTiles.push(new THREE.Vector3(x, 0, y));
    }
  }
  const addInstances = (tiles: THREE.Vector3[], color: number, height: number, yOffset: number) => {
    if (tiles.length === 0) return;
    const inst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, height, 1),
      new THREE.MeshLambertMaterial({ color }),
      tiles.length,
    );
    const m = new THREE.Matrix4();
    tiles.forEach((t, i) => {
      m.makeTranslation(t.x, yOffset, t.z);
      inst.setMatrixAt(i, m);
    });
    scene.add(inst);
  };
  addInstances(darkTiles, PALETTE.grassDark, 0.02, 0.01);
  addInstances(waterTiles, PALETTE.water, 0.3, -0.2);
  addInstances(cliffTiles, PALETTE.cliff, 1.2, 0.6);

  // Invisible pick plane spanning the map at ground level.
  const groundPickPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(world.width, world.height),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  groundPickPlane.rotation.x = -Math.PI / 2;
  groundPickPlane.position.set(world.width / 2 - 0.5, 0, world.height / 2 - 0.5);
  scene.add(groundPickPlane);

  // --- Landmarks ---------------------------------------------------------
  const bankMesh = buildBankChest();
  bankMesh.position.set(world.bankTile.x, 0, world.bankTile.y);
  bankMesh.userData = { bank: true };
  bankMesh.traverse((o) => (o.userData = { bank: true }));
  scene.add(bankMesh);

  const campfire = buildCampfire();
  campfire.position.set(world.campfireTile.x, 0, world.campfireTile.y);
  scene.add(campfire);

  const shrineMeshes = new Map<GodId, THREE.Object3D>();
  for (const shrine of world.shrines) {
    const mesh = buildShrine(shrine.god);
    mesh.position.set(shrine.tile.x, 0, shrine.tile.y);
    mesh.userData = { shrine: shrine.god };
    mesh.traverse((o) => (o.userData = { shrine: shrine.god }));
    shrineMeshes.set(shrine.god, mesh);
    scene.add(mesh);
  }

  // --- Nodes -------------------------------------------------------------
  const nodeGroups = new Map<number, THREE.Group>();
  for (const node of initial.nodes) {
    const group = new THREE.Group();
    const full = buildNodeMesh(node.kind);
    full.name = 'full';
    group.add(full);
    const depleted = buildDepletedMesh(node.kind);
    if (depleted) {
      depleted.name = 'depleted';
      depleted.visible = false;
      group.add(depleted);
    }
    group.position.set(node.tile.x, 0, node.tile.y);
    group.userData = { nodeId: node.id };
    group.traverse((o) => (o.userData = { nodeId: node.id }));
    nodeGroups.set(node.id, group);
    scene.add(group);
  }

  // --- Player ------------------------------------------------------------
  const playerMesh = buildPlayer();
  playerMesh.position.set(initial.player.tile.x, 0, initial.player.tile.y);
  scene.add(playerMesh);

  function syncNodes(state: GameState): void {
    for (const node of state.nodes) {
      const group = nodeGroups.get(node.id);
      if (!group) continue;
      group.position.set(node.tile.x, 0, node.tile.y);
      const depleted = state.tick < node.depletedUntilTick;
      const fullMesh = group.getObjectByName('full');
      const depletedMesh = group.getObjectByName('depleted');
      if (fullMesh) fullMesh.visible = !depleted;
      if (depletedMesh) depletedMesh.visible = depleted;
    }
  }

  const bobbers: THREE.Object3D[] = [];
  for (const group of nodeGroups.values()) {
    group.traverse((o) => {
      if (o.name === 'bob') bobbers.push(o);
    });
  }
  const crystals: THREE.Object3D[] = [];
  for (const mesh of shrineMeshes.values()) {
    mesh.traverse((o) => {
      if (o.name === 'crystal') crystals.push(o);
    });
  }
  function animate(elapsedMs: number): void {
    const s = 1 + 0.12 * Math.sin(elapsedMs / 300);
    for (const bob of bobbers) bob.scale.set(s, s, 1);
    for (const crystal of crystals) {
      crystal.rotation.y = elapsedMs / 900;
      crystal.position.y = 2.05 + 0.08 * Math.sin(elapsedMs / 500);
    }
  }

  return { scene, playerMesh, groundPickPlane, nodeGroups, bankMesh, shrineMeshes, syncNodes, animate };
}

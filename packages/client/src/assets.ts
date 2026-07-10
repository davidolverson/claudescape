import * as THREE from 'three';
import type { GodId, NodeKindId } from '@claudescape/core';

/**
 * Asset pipeline: every visual slot has a procedural primitive builder.
 * GLTF models can be wired into MODEL_MANIFEST later; getModel falls back
 * to the primitive whenever a model is missing or fails to load, so the
 * game never hard-fails on assets.
 */

// One consistent flat palette across the whole game.
export const PALETTE = {
  grass: 0x4c8a3f,
  grassDark: 0x417736,
  water: 0x2f6d9e,
  cliff: 0x5b5852,
  trunk: 0x6b4a2b,
  greenoak: 0x3f9142,
  silverpine: 0x8fb8a8,
  emberwillow: 0xd07a3a,
  copperstone: 0xb0703c,
  ironvein: 0x7d8896,
  deepslate: 0x3b3f4a,
  player: 0x3f6fd0,
  chest: 0xc9a13b,
  fire: 0xe86a2a,
  ring: 0xbfe3ff,
} as const;

function mat(color: number): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color });
}

function tree(foliageColor: number, height: number): THREE.Object3D {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, height * 0.45, 6), mat(PALETTE.trunk));
  trunk.position.y = height * 0.225;
  const foliage = new THREE.Mesh(new THREE.ConeGeometry(0.55, height * 0.75, 7), mat(foliageColor));
  foliage.position.y = height * 0.45 + height * 0.3;
  foliage.name = 'full-only';
  g.add(trunk, foliage);
  return g;
}

function stump(): THREE.Object3D {
  const g = new THREE.Group();
  const s = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.25, 6), mat(PALETTE.trunk));
  s.position.y = 0.125;
  g.add(s);
  return g;
}

function rock(color: number, scale: number): THREE.Object3D {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38 * scale, 0), mat(color));
  m.position.y = 0.28 * scale;
  m.rotation.y = 0.7;
  g.add(m);
  return g;
}

function dullRock(): THREE.Object3D {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), mat(0x4a4a4a));
  m.position.y = 0.2;
  g.add(m);
  return g;
}

function fishingRing(): THREE.Object3D {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.35, 0.05, 8, 20),
    new THREE.MeshBasicMaterial({ color: PALETTE.ring }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  ring.name = 'bob'; // animated in scene.update
  g.add(ring);
  return g;
}

export const GOD_COLORS: Record<GodId, number> = {
  vaelor: 0x58c470,
  drumgar: 0xc98a52,
  maris: 0x4fb8d8,
};

/** Shrine obelisk: stone plinth + pillar + god-colored floating crystal. */
export function buildShrine(god: GodId): THREE.Object3D {
  const g = new THREE.Group();
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.9), mat(0x6e6a62));
  plinth.position.y = 0.125;
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 1.5, 6), mat(0x8a857a));
  pillar.position.y = 1.0;
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.28, 0),
    new THREE.MeshBasicMaterial({ color: GOD_COLORS[god] }),
  );
  crystal.position.y = 2.05;
  crystal.name = 'crystal'; // animated in scene.update
  g.add(plinth, pillar, crystal);
  return g;
}

export function buildBankChest(): THREE.Object3D {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.5), mat(PALETTE.chest));
  body.position.y = 0.225;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.16, 0.54), mat(0xa5822c));
  lid.position.y = 0.5;
  g.add(body, lid);
  return g;
}

export function buildCampfire(): THREE.Object3D {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 5), mat(PALETTE.trunk));
    log.rotation.z = Math.PI / 2;
    log.rotation.y = (i * Math.PI) / 3;
    log.position.y = 0.08;
    g.add(log);
  }
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.45, 6),
    new THREE.MeshBasicMaterial({ color: PALETTE.fire }),
  );
  flame.position.y = 0.32;
  g.add(flame);
  return g;
}

export function buildPlayer(): THREE.Object3D {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.6, 4, 10), mat(PALETTE.player));
  body.position.y = 0.75;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), mat(0xe8c39e));
  head.position.y = 1.35;
  g.add(body, head);
  return g;
}

/** The "alive" look for each node kind. */
export function buildNodeMesh(kind: NodeKindId): THREE.Object3D {
  switch (kind) {
    case 'greenoak': return tree(PALETTE.greenoak, 1.7);
    case 'silverpine': return tree(PALETTE.silverpine, 2.2);
    case 'emberwillow': return tree(PALETTE.emberwillow, 2.0);
    case 'copperstone': return rock(PALETTE.copperstone, 1);
    case 'ironvein': return rock(PALETTE.ironvein, 1.15);
    case 'deepslate': return rock(PALETTE.deepslate, 1.3);
    case 'dace':
    case 'perch':
    case 'duskfin':
      return fishingRing();
  }
}

/** The depleted look (trees → stump, rocks → dull rubble, fishing spots never deplete). */
export function buildDepletedMesh(kind: NodeKindId): THREE.Object3D | null {
  switch (kind) {
    case 'greenoak':
    case 'silverpine':
    case 'emberwillow':
      return stump();
    case 'copperstone':
    case 'ironvein':
    case 'deepslate':
      return dullRock();
    default:
      return null;
  }
}

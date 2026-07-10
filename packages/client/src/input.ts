import * as THREE from 'three';
import type { Command, GodId } from '@claudescape/core';
import type { GameScene } from './scene';

/**
 * Click routing: resource node → interact, bank chest → openBank,
 * anywhere on the ground → moveTo that tile.
 */
export function attachInput(
  canvas: HTMLCanvasElement,
  camera: THREE.Camera,
  gameScene: GameScene,
  enqueue: (cmd: Command) => void,
): void {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);

    const pickables: THREE.Object3D[] = [gameScene.bankMesh, ...gameScene.shrineMeshes.values()];
    for (const group of gameScene.nodeGroups.values()) {
      if (group.visible) pickables.push(group);
    }
    const hits = raycaster.intersectObjects(pickables, true);
    const hit = hits.find((h) => h.object.visible);
    if (hit) {
      const data = hit.object.userData as { nodeId?: number; bank?: boolean; shrine?: GodId };
      if (data.bank) {
        enqueue({ type: 'openBank' });
        return;
      }
      if (data.shrine) {
        enqueue({ type: 'openShrine', god: data.shrine });
        return;
      }
      if (typeof data.nodeId === 'number') {
        enqueue({ type: 'interact', nodeId: data.nodeId });
        return;
      }
    }

    const ground = raycaster.intersectObject(gameScene.groundPickPlane, false)[0];
    if (ground) {
      enqueue({
        type: 'moveTo',
        tile: { x: Math.round(ground.point.x), y: Math.round(ground.point.z) },
      });
    }
  });
}

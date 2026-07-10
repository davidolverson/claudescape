import * as THREE from 'three';

const MIN_DIST = 8;
const MAX_DIST = 30;
const PITCH = Math.PI / 4; // 45°

export interface FollowCamera {
  camera: THREE.PerspectiveCamera;
  /** Call every frame with the player's interpolated world position. */
  follow(target: THREE.Vector3): void;
  handleResize(): void;
}

export function createFollowCamera(canvasTarget: HTMLElement): FollowCamera {
  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 200);
  let dist = 16;

  canvasTarget.addEventListener(
    'wheel',
    (e) => {
      dist = Math.min(MAX_DIST, Math.max(MIN_DIST, dist + Math.sign(e.deltaY) * 1.5));
      e.preventDefault();
    },
    { passive: false },
  );

  function follow(target: THREE.Vector3): void {
    camera.position.set(
      target.x,
      target.y + dist * Math.sin(PITCH),
      target.z + dist * Math.cos(PITCH),
    );
    camera.lookAt(target.x, target.y + 0.5, target.z);
  }

  function handleResize(): void {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }

  return { camera, follow, handleResize };
}

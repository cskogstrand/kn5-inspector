import { Euler, Quaternion, Vector3, type Camera } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/** Almost straight up or down. Past that the view would turn over. */
const STEEPEST = 1.55;

/** Turns the camera around `point`, which stays where it is on the screen. The horizon stays level. Angles in radians. */
export function turnAround(camera: Pick<Camera, 'position' | 'quaternion'>, point: Vector3, yaw: number, pitch: number): void {
  const { x, y } = new Euler().setFromQuaternion(camera.quaternion, 'YXZ');
  const next = new Quaternion().setFromEuler(new Euler(Math.max(-STEEPEST, Math.min(STEEPEST, x + pitch)), y + yaw, 0, 'YXZ'));
  const turn = next.clone().multiply(camera.quaternion.clone().invert());
  camera.position.sub(point).applyQuaternion(turn).add(point);
  camera.quaternion.copy(next);
}

/** Metres from the camera. Zooming stops there, so nothing is clipped, and what is under the cursor can still be recognised. */
export const NEAREST = 0.5;
/** Far enough to see the longest tracks. Farther out there is nothing to find the way back with. */
export const FARTHEST = 10_000;

/** They zoom and pan. They can only turn around the middle of the screen, so `turnAround` does that. */
export function createControls(camera: Camera, canvas: HTMLElement): OrbitControls {
  const controls = new OrbitControls(camera, canvas);
  controls.zoomToCursor = true;
  controls.enableRotate = false;
  controls.minDistance = NEAREST;
  controls.maxDistance = FARTHEST;
  return controls;
}

/**
 * Puts the target of the controls straight ahead, as deep in the picture as `point`. They zoom and pan by that distance, so what is
 * at the point stays under the cursor, and zooming slows down towards it. The camera does not move.
 */
export function aimAt(camera: Camera, target: Vector3, point: Vector3): void {
  const ahead = camera.getWorldDirection(new Vector3());
  const depth = point.clone().sub(camera.position).dot(ahead);
  target.copy(camera.position).addScaledVector(ahead, Math.max(NEAREST, Math.min(FARTHEST, depth)));
}

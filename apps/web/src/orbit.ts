import { Euler, Quaternion, type Camera, type Vector3 } from 'three';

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

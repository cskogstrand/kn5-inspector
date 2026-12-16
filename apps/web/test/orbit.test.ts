import { PerspectiveCamera, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { turnAround } from '../src/orbit.ts';

function camera() {
  const made = new PerspectiveCamera(55, 1.5, 0.1, 1000);
  made.position.set(30, 40, 50);
  made.lookAt(0, 0, 0);
  made.updateMatrixWorld();
  return made;
}

test('the point stays at the same place on the screen and at the same distance', () => {
  const eye = camera(), point = new Vector3(12, 3, -20);
  const before = point.clone().project(eye), distance = eye.position.distanceTo(point);
  for (let i = 0; i < 40; i++) turnAround(eye, point, 0.11, i % 2 === 0 ? -0.07 : 0.05);
  eye.updateMatrixWorld();
  const after = point.clone().project(eye);
  expect(after.distanceTo(before)).toBeLessThan(1e-6);
  expect(eye.position.distanceTo(point)).toBeCloseTo(distance, 6);
  // Level: the axis to the right has no height.
  expect(new Vector3(1, 0, 0).applyQuaternion(eye.quaternion).y).toBeCloseTo(0, 6);
});

test('it never turns over', () => {
  const eye = camera();
  turnAround(eye, new Vector3(), 0, -10);
  expect(eye.getWorldDirection(new Vector3()).y).toBeGreaterThan(-1);
  expect(new Vector3(0, 1, 0).applyQuaternion(eye.quaternion).y).toBeGreaterThan(0);
});

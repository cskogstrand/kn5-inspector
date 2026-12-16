import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { aimAt, createControls, NEAREST, turnAround } from '../src/orbit.ts';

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

describe('with the controls of three, over flat ground and the cursor off centre', () => {
  const [width, height] = [1000, 800];

  function setup() {
    const on: Record<string, (event: object) => void> = {};
    const listeners = { addEventListener: (type: string, run: (event: object) => void) => { on[type] = run; }, removeEventListener: () => undefined };
    const canvas = {
      ...listeners, style: {}, clientWidth: width, clientHeight: height, ownerDocument: listeners, getRootNode: () => listeners, setPointerCapture: () => undefined, getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    };
    const eye = new PerspectiveCamera(50, width / height, 0.1, 10000);
    eye.position.set(0, 600, 800);
    const controls = createControls(eye, canvas as unknown as HTMLElement);
    controls.update();
    eye.updateMatrixWorld();
    const ground = (x: number, y: number) => {
      const ray = new Vector3(x / width * 2 - 1, 1 - y / height * 2, 0.5).unproject(eye).sub(eye.position).normalize();
      return eye.position.clone().addScaledVector(ray, -eye.position.y / ray.y);
    };
    const screen = (point: Vector3) => {
      const { x, y } = point.clone().project(eye);
      return [(x + 1) / 2 * width, (1 - y) / 2 * height] as const;
    };
    const send = (type: string, event: object) => {
      on[type]?.({ pointerType: 'mouse', pointerId: 1, deltaMode: 0, preventDefault: () => undefined, ...event });
      eye.updateMatrixWorld();
    };
    return { eye, controls, ground, screen, send };
  }

  test.each([['nearer than the old target', 800, 700], ['farther than the old target', 200, 150]])('zooms close to ground %s, and not through it', (_, x, y) => {
    const { eye, controls, ground, screen, send } = setup();
    const point = ground(x, y), start = eye.position.distanceTo(point);
    for (let i = 0; i < 300; i++) {
      aimAt(eye, controls.target, point);
      send('wheel', { clientX: x, clientY: y, deltaY: -100 });
      expect(eye.position.y).toBeGreaterThan(0);
    }
    expect(eye.position.distanceTo(point)).toBeLessThan(NEAREST * 1.5);
    expect(screen(point)[0]).toBeCloseTo(x, 0);
    expect(screen(point)[1]).toBeCloseTo(y, 0);
    for (let i = 0; i < 300; i++) {
      aimAt(eye, controls.target, point);
      send('wheel', { clientX: x, clientY: y, deltaY: 100 });
    }
    expect(eye.position.distanceTo(point)).toBeGreaterThan(start);
  });

  test('what was grabbed follows the cursor', () => {
    const { eye, controls, ground, screen, send } = setup();
    const point = ground(200, 650);
    aimAt(eye, controls.target, point);
    send('pointerdown', { button: 2, clientX: 200, clientY: 650 });
    expect(screen(point)[0]).toBeCloseTo(200, 3);
    send('pointermove', { clientX: 520, clientY: 480, pageX: 520, pageY: 480 });
    expect(screen(point)[0]).toBeCloseTo(520, 0);
    expect(screen(point)[1]).toBeCloseTo(480, 0);
  });
});

test('aiming moves and turns nothing, also very close', () => {
  const eye = camera(), target = new Vector3();
  const before = [...eye.position, ...eye.quaternion];
  aimAt(eye, target, eye.position.clone().addScaledVector(eye.getWorldDirection(new Vector3()), 0.01));
  expect([...eye.position, ...eye.quaternion]).toEqual(before);
  expect(eye.position.distanceTo(target)).toBeCloseTo(NEAREST, 6);
});

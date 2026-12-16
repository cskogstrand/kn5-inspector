import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { scene } from '@kn5-inspector/test-fixtures';
import { at, quad } from '../../../packages/validator/test/helpers.ts';
import { twoLayouts, writeFolder } from './helpers.ts';

const SAMPLE = join(import.meta.dirname, '../../../fixtures/blender-sample.kn5');

async function openSample(page: Page) {
  await page.goto('/');
  await page.locator('.welcome input[accept=".kn5"]').setInputFiles(SAMPLE);
  await expect(page.locator('.stage')).toHaveAttribute('data-state', 'ready');
}
const row = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true });

test('loads the sample, and the tree and the 3D view select the same node', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await openSample(page);
  await expect(page.locator('.tree .name')).toHaveText(['blender-sample.kn5', '1ROAD_L', 'AC_START_0', 'holder']);
  await expect(row(page, '1ROAD_L')).toContainText('road4');
  await expect(page.locator('.labels span')).toHaveText(['AC_START_0']);

  // Tree to 3D: the camera turns to the mesh, so it is in the middle.
  await row(page, '1ROAD_L').click();
  await expect(page.locator('.details')).toContainText('6 vertices, 4 triangles');
  await expect(page.locator('.details')).toContainText('road (ksPerPixel)');
  await row(page, 'AC_START_0').click();
  await expect(page.locator('.labels .selected')).toHaveText('AC_START_0');

  // 3D to tree: the sign is inside closed branches. Find it by search, look at it, and select something else.
  const search = page.getByRole('searchbox');
  await search.fill('sign');
  await row(page, 'SIGN').last().click();
  await search.fill('');
  await row(page, 'holder').locator('.twist').waitFor();
  await page.locator('canvas').click();
  await expect(page.locator('.details')).toContainText('4 vertices, 2 triangles');
  await expect(row(page, 'SIGN')).toHaveCount(2);
  await expect(row(page, 'SIGN').last()).toHaveAttribute('aria-selected', 'true');

  // A click on nothing clears the selection.
  await page.locator('canvas').click({ position: { x: 5, y: 5 } });
  await expect(page.locator('.details')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a broken file says where it broke', async ({ page }) => {
  await page.goto('/');
  const buffer = readFileSync(SAMPLE).subarray(0, 1200);
  await page.locator('.welcome input[accept=".kn5"]').setInputFiles({ name: 'cut.kn5', mimeType: 'application/octet-stream', buffer });
  // In the middle of the empty view, and nowhere as a result of zero.
  await expect(page.locator('.problems.central')).toContainText('cut.kn5 is damaged or cut short. It is not shown and not checked. Export it again.');
  await expect(page.locator('.problems small')).toContainText(/at byte \d+ while reading node /);
  await page.getByRole('button', { name: 'Findings: not checked', exact: true }).click();
  await expect(page.locator('.findings')).toContainText('Not checked: no rule could run.');
  await expect(page.getByRole('button', { name: 'Copy report' })).toHaveCount(0);
});

test('a selected mesh too far away to see has a ring with its name', async ({ page }) => {
  await openSample(page);
  await page.getByRole('searchbox').fill('1ROAD_L');
  await row(page, '1ROAD_L').click();
  const spot = page.locator('.labels .spot');
  await expect(spot).toBeHidden();
  await page.locator('canvas').hover();
  await expect(async () => {
    await page.mouse.wheel(0, 500);
    await expect(spot.locator('b')).toBeVisible({ timeout: 50 });
  }).toPass();
  await expect(spot).toHaveText('1ROAD_L');
});

test('zooming and turning keep what is under the cursor', async ({ page }, info) => {
  await page.goto('/');
  await page.locator('.welcome input').first().setInputFiles(writeFolder(info, 'Two', twoLayouts()));
  await expect(page.locator('.stage')).toHaveAttribute('data-state', 'ready');
  const canvas = await page.locator('canvas').boundingBox();
  if (!canvas) throw new Error('No 3D view');
  // A label is at the projected place of its object.
  const name = await page.locator('.labels span:visible').last().innerText();
  const label = page.locator('.labels span', { hasText: new RegExp(`^${name}$`) });
  const place = async () => {
    const [, x, y] = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(await label.evaluate((span) => span.style.transform)) ?? [];
    return { x: canvas.x + Number(x), y: canvas.y + Number(y) };
  };
  const start = await place();
  const drift = async () => {
    const now = await place();
    return Math.hypot(now.x - start.x, now.y - start.y);
  };
  await page.mouse.move(start.x, start.y);
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -120);
  await page.waitForTimeout(300);
  await expect(label).toBeVisible();
  // The surface under the cursor stays, and the object is a little above it.
  expect(await drift()).toBeLessThan(25);

  // Turning keeps the object that was pressed, however far it goes, and the press itself moves nothing.
  const pressed = await place();
  // With its focus ring from the start.
  await page.locator('canvas').focus();
  const before = await page.locator('canvas').screenshot();
  await page.mouse.move(pressed.x, pressed.y);
  await page.mouse.down();
  await page.waitForTimeout(100);
  expect((await page.locator('canvas').screenshot()).equals(before)).toBe(true);
  await expect(page.locator('.pivot')).toBeHidden();
  for (const [x, y] of [[90, -20], [-200, 60], [150, 90]] as const) {
    await page.mouse.move(pressed.x + x, pressed.y + y, { steps: 10 });
    await page.waitForTimeout(100);
    await expect(page.locator('.pivot')).toBeVisible();
    const now = await place();
    expect(Math.hypot(now.x - pressed.x, now.y - pressed.y)).toBeLessThan(1);
  }
  expect((await page.locator('canvas').screenshot()).equals(before)).toBe(false);
  await page.mouse.up();
  await expect(page.locator('.pivot')).toBeHidden();
  // A drag selects nothing.
  await expect(page.locator('.details')).toHaveCount(0);
});

// One pixel each.
const CLEAR = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mOIqrBhAAADTQEPQYGBewAAAABJRU5ErkJggg==';
const SOLID = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mOIqrD5DwAETAIOrM86LgAAAABJRU5ErkJggg==';

for (const [what, image, isHidden, passes] of [
  ['goes through the gaps of a fence', CLEAR, false, true], ['stops at what is in the way', SOLID, false, false], ['goes through what is hidden', SOLID, true, true],
] as const) {
  // Playwright divides by the pixel ratio when it plays a phone.
  test(`zooming ${what}`, async ({ page, isMobile }) => {
    // Two spawns 0.6 m apart, under a sheet 20 m up.
    const buffer = Buffer.from(scene().texture('sheet.png', Buffer.from(image, 'base64')).material('road')
      .material('sheet', { alphaTested: true, samplers: [{ name: 'txDiffuse', slot: 0, texture: 'sheet.png' }] })
      .mesh('1ROAD_main', quad(0)).mesh('sheet', { ...quad(20, 60), materialId: 1 })
      .base('AC_PIT_0', at(-0.3, 0, 0)).base('AC_PIT_1', at(0.3, 0, 0)).write());
    await page.goto('/');
    await page.locator('.welcome input[accept=".kn5"]').setInputFiles({ name: 'fence.kn5', mimeType: 'application/octet-stream', buffer });
    await expect(page.locator('.stage')).toHaveAttribute('data-state', 'ready');
    if (isHidden) await row(page, 'sheet').getByRole('button', { name: /^Hide/ }).click();
    const labels = page.locator('.labels span:visible');
    // From far away they are at the same place, and one label covers the other.
    await expect(labels).toHaveCount(1);
    const canvas = await page.locator('canvas').boundingBox();
    const [, x, y] = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(await labels.evaluate((span) => span.style.transform)) ?? [];
    await page.mouse.move((canvas?.x ?? 0) + Number(x), (canvas?.y ?? 0) + Number(y));
    // The texture has to be there to have gaps.
    await page.waitForTimeout(500);
    let most = 0;
    for (let round = 0; round < 75; round++) {
      for (let i = 0; i < 2; i++) await page.mouse.wheel(0, isMobile ? -320 : -120);
      await page.waitForTimeout(50);
      most = Math.max(most, await labels.count());
    }
    // Both fit when the camera is a few metres away.
    expect(most).toBe(passes ? 2 : 1);
  });
}

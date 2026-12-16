import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { twoLayouts, writeFolder } from './helpers.ts';

const SAMPLE = join(import.meta.dirname, '../../../fixtures/blender-sample.kn5');
const PAPER = { light: 'rgb(242, 245, 244)', dark: 'rgb(23, 29, 27)' };
const SKY = { light: [195, 206, 211], dark: [32, 40, 44] };

const paper = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
/** A pixel in the corner of the 3D view, as it is on the screen. */
async function corner(page: Page): Promise<number[]> {
  const box = await page.locator('.stage').boundingBox();
  if (!box) throw new Error('no stage');
  const shot = await page.screenshot({ clip: { x: box.x + 3, y: box.y + 3, width: 1, height: 1 }, scale: 'css' });
  return page.evaluate(async (url) => {
    const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    const context = new OffscreenCanvas(1, 1).getContext('2d');
    context?.drawImage(bitmap, 0, 0);
    return [...context?.getImageData(0, 0, 1, 1).data ?? []].slice(0, 3);
  }, `data:image/png;base64,${shot.toString('base64')}`);
}
async function chooseTheme(page: Page, theme: string) {
  // Not on the empty start, where the theme is all there is.
  const menu = page.getByRole('button', { name: /^(View|More)$/ });
  const isMenu = await menu.isVisible();
  if (isMenu) await menu.click();
  await page.getByLabel('Theme').selectOption(theme);
  if (isMenu) await page.keyboard.press('Escape');
}

for (const theme of ['light', 'dark'] as const) {
  const other = theme === 'light' ? 'dark' : 'light';
  test(`${theme} theme: follows the system, switches live and is remembered`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');
    expect(await paper(page)).toBe(PAPER[theme]);
    await page.locator('.stage canvas').waitFor({ state: 'attached' });
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.locator('.welcome .button').first()).toHaveCSS('outline-style', 'solid');
    await page.locator('.welcome input[accept=".kn5"]').setInputFiles(SAMPLE);
    await expect(page.locator('.stage')).toHaveAttribute('data-state', 'ready');
    await expect.poll(() => corner(page)).toEqual(SKY[theme]);

    // The system changes while the app is open.
    await page.emulateMedia({ colorScheme: other });
    await expect.poll(() => corner(page)).toEqual(SKY[other]);

    // A choice by hand wins over the system, and the track stays open with its selection.
    await page.getByRole('treeitem', { name: '1ROAD_L', exact: true }).click();
    await chooseTheme(page, theme);
    await expect.poll(() => corner(page)).toEqual(SKY[theme]);
    expect(await paper(page)).toBe(PAPER[theme]);
    await expect(page.locator('.details h2')).toHaveText('1ROAD_L');

    // Right after a reload too: without any script of the app, the first paint already has the chosen theme.
    await page.route('**/assets/*.js', (route) => route.abort());
    await page.reload();
    expect(await paper(page)).toBe(PAPER[theme]);
    await page.unroute('**/assets/*.js');
    await page.reload();
    await expect(page.getByLabel('Theme')).toHaveValue(theme);
    await chooseTheme(page, 'system');
    await expect.poll(() => paper(page)).toBe(PAPER[other]);
    expect(errors).toEqual([]);
  });
}

test('the focus ring shows on a checked box, which has the same colour inside', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await page.goto('/');
  await page.locator('.welcome input[accept=".kn5"]').setInputFiles(SAMPLE);
  await page.getByRole('button', { name: /^Whole track/ }).focus();
  await page.keyboard.press('Tab');
  const box = page.getByRole('checkbox', { name: 'Physical' });
  await expect(box).toBeFocused();
  await expect(box).toBeChecked();
  await expect(box).toHaveCSS('outline-style', 'solid');
  await expect(box).toHaveCSS('outline-offset', '2px');
});

test('the toolbar is one row at 1440, and More has the rest', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.locator('.welcome input[accept=".kn5"]').setInputFiles(SAMPLE);
  await expect(page.locator('.stage')).toHaveAttribute('data-state', 'ready');
  expect((await page.locator('.bar').boundingBox())?.height).toBeLessThanOrEqual(45);
  await expect(page.getByLabel('Theme')).toBeHidden();
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await expect(page.getByLabel('Theme')).toBeVisible();
  // It closes when another track is opened from it.
  await page.locator('#more input[accept=".kn5"]').setInputFiles(SAMPLE);
  await expect(page.getByLabel('Theme')).toBeHidden();
});

test('phone: every control fits and is large enough to touch', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  for (const width of [412, 360]) {
    await page.setViewportSize({ width, height: 780 });
    await page.goto('/');
    await page.locator('.welcome input[accept=".kn5"]').setInputFiles(SAMPLE);
    await expect(page.locator('.stage')).toHaveAttribute('data-state', 'ready');
    const header = await page.locator('main').boundingBox();
    expect(header?.y).toBeLessThanOrEqual(110);
    const checkSizes = async (scope: string) => {
      for (const control of await page.locator(`${scope} :is(button, select, label, summary):visible`).all()) {
        const box = await control.boundingBox();
        const name = await control.innerText();
        expect(box && box.height >= 44 && box.x >= 0 && box.x + box.width <= width, `${name} ${JSON.stringify(box)}`).toBe(true);
      }
    };
    await checkSizes('.app');
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect(page.getByLabel('LOD as in game')).toBeVisible();
    await checkSizes('#view');
    await page.keyboard.press('Escape');
    await expect(page.getByLabel('LOD as in game')).toBeHidden();
  }
});

test('the list of findings keeps most of the panel on a phone and at 200% zoom', async ({ page }, info) => {
  await page.setViewportSize({ width: 720, height: 450 });
  await page.goto('/');
  await page.locator('.welcome input').first().setInputFiles(writeFolder(info, 'Two', twoLayouts()));
  await page.getByRole('button', { name: /^Findings \(/ }).click();
  for (const [width, height, least] of [[720, 450, 270], [844, 390, 200], [390, 844, 240]] as const) {
    await page.setViewportSize({ width, height });
    await page.keyboard.press('Escape');
    await page.keyboard.press('n');
    await expect(page.locator('.details h2')).toBeVisible();
    await expect(page.locator('.details dl')).toBeHidden();
    await expect.poll(async () => (await page.locator('.findings').boundingBox())?.height).toBeGreaterThan(least);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Details', exact: true }).click();
    await expect(page.locator('.details dl')).toBeVisible();
    await page.getByRole('button', { name: 'Details', exact: true }).click();
  }
});

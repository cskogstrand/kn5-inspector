import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { scene } from '@kn5-inspector/test-fixtures';
import { ground, objects, quad } from '../../../packages/validator/test/helpers.ts';
import { twoLayouts, writeFolder } from './helpers.ts';

/** A real drop of something on disk, which a page cannot make itself. */
async function drop(page: Page, path: string) {
  const client = await page.context().newCDPSession(page);
  const at = { x: 200, y: 400, data: { items: [], files: [path], dragOperationsMask: 1 } };
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await client.send('Input.dispatchDragEvent', { type, ...at });
}
const ready = (page: Page) => expect(page.locator('.stage')).toHaveAttribute('data-state', 'ready');
const item = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true });
const reload = (page: Page) => page.getByRole('button', { name: 'Reload' }).click();
/** Where a spawn is on the screen. It says whether the camera moved. */
const spawnAt = async (page: Page) => {
  const label = page.locator('.labels span', { hasText: /^AC_PIT_0$/ });
  await expect(label).toBeVisible();
  return label.evaluate((element) => element.style.transform);
};

/** Opens the layout `pit` with a view unlike the one a track starts with. */
async function arrange(page: Page) {
  await ready(page);
  await page.getByLabel('Layout').selectOption('pit');
  await ready(page);
  await page.getByRole('button', { name: 'Surfaces', exact: true }).click();
  const search = page.getByLabel('Search nodes by name');
  await search.fill('1ROAD_main');
  await item(page, '1ROAD_main').getByRole('button', { name: /^Hide/ }).click({ force: true });
  await search.fill('AC_PIT_0');
  await item(page, 'AC_PIT_0').click();
  await search.fill('');
  await page.locator('canvas').focus();
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(150);
  await page.keyboard.up('KeyD');
  await page.waitForTimeout(100);
  return spawnAt(page);
}
async function expectKept(page: Page, camera: string) {
  await ready(page);
  await expect(page.getByLabel('Layout')).toHaveValue('pit');
  await expect(page.locator('.details h2')).toHaveText('AC_PIT_0');
  await expect(page.locator('.labels .selected')).toHaveText('AC_PIT_0');
  await expect(page.getByRole('button', { name: 'Surfaces', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(await spawnAt(page)).toBe(camera);
  await page.getByLabel('Search nodes by name').fill('1ROAD_main');
  await expect(item(page, '1ROAD_main')).toHaveClass('off');
  await page.getByLabel('Search nodes by name').fill('');
}
/** The same objects with others before them, so every number in the file is another one. */
const exported = () => ({
  'road.kn5': ground(scene().base('new_first')).mesh('GRASS_look', quad(0.02, 60)).mesh('ADDED', quad(1)).write(),
  'roof.kn5': objects(scene().base('new_first')).write(),
});

test('a dropped folder is read again after an export, with the view kept', async ({ page }, info) => {
  await page.goto('/');
  const folder = writeFolder(info, 'Two', twoLayouts());
  await drop(page, folder);
  const camera = await arrange(page);
  await page.getByRole('button', { name: /^Findings \(/ }).waitFor();
  writeFolder(info, 'Two', exported());
  await reload(page);
  await expectKept(page, camera);
  await page.getByLabel('Search nodes by name').fill('ADDED');
  await expect(item(page, 'ADDED')).toBeVisible();
  // The check ran on the new files: the roof is gone.
  await page.getByRole('button', { name: /^Findings \(/ }).click();
  await expect(page.locator('.findings')).not.toContainText('1WALL_roof');
  await page.screenshot({ path: info.outputPath('reloaded.png') });
});

test('an export that is not done gives a message and no half track, and the view is back when it is', async ({ page }, info) => {
  await page.goto('/');
  const folder = writeFolder(info, 'Two', twoLayouts());
  await drop(page, folder);
  const camera = await arrange(page);
  const whole = exported()['roof.kn5'];
  writeFileSync(join(folder, 'roof.kn5'), whole.subarray(0, 200));
  await reload(page);
  await expect(page.locator('.problems')).toContainText('roof.kn5 could be read before and cannot be read now. The export is probably still writing it.');
  await expect(page.locator('.stage')).toHaveAttribute('data-state', 'empty');
  await page.screenshot({ path: info.outputPath('unfinished.png') });

  rmSync(join(folder, 'roof.kn5'));
  await reload(page);
  await expect(page.locator('.problems')).toContainText('It is missing.');
  writeFileSync(join(folder, 'roof.kn5'), whole);
  await reload(page);
  await expectKept(page, camera);
  await expect(page.locator('.problems')).not.toContainText('could be read before');

  // Nobody is writing a file that stays the same, so the rest is shown.
  writeFileSync(join(folder, 'roof.kn5'), whole.subarray(0, 300));
  await reload(page);
  await expect(page.locator('.stage')).toHaveAttribute('data-state', 'empty');
  await reload(page);
  await ready(page);
  await expect(page.locator('.problems')).toContainText('roof.kn5 is damaged or cut short.');

  rmSync(folder, { recursive: true });
  await reload(page);
  await expect(page.locator('.problems')).toContainText('Two could not be opened again, so this is still the old version.');
  await ready(page);
});

test('files from an input must be chosen again, and the view is kept', async ({ page }, info) => {
  await page.goto('/');
  const folder = writeFolder(info, 'Two', twoLayouts());
  await page.locator('.welcome input').first().setInputFiles(folder);
  const camera = await arrange(page);
  writeFolder(info, 'Two', exported());
  await reload(page);
  await expect(page.getByRole('alert')).toContainText('Choose Two once more');
  await page.screenshot({ path: info.outputPath('choose-again.png') });
  await page.locator('.again input').setInputFiles(folder);
  await expectKept(page, camera);
  await expect(page.getByRole('alert')).toHaveCount(0);
  // Another track starts afresh.
  await page.locator('.view .pickers input').first().setInputFiles(writeFolder(info, 'Other', twoLayouts()));
  await ready(page);
  await expect(page.getByLabel('Layout')).toHaveValue('');
  await expect(page.locator('.details')).toHaveCount(0);
});

test('a file that changed after it was chosen says so', async ({ page }, info) => {
  await page.goto('/');
  const folder = writeFolder(info, 'Two', twoLayouts());
  const input = page.locator('.welcome input').first();
  // Holds the files back until one of them has changed.
  await page.evaluate(() => { document.addEventListener('change', (event) => { event.stopImmediatePropagation(); }, { capture: true, once: true }); });
  await input.setInputFiles(folder);
  writeFolder(info, 'Two', exported());
  await input.dispatchEvent('change');
  await ready(page);
  await expect(page.locator('.problems')).toContainText('road.kn5: It could not be read from disk. It has probably changed since it was opened');
});

test('a folder from the picker of the browser can be read again', async ({ page }) => {
  // The dialog cannot be driven from a test. This is a folder in the storage of the page, with the same interface.
  await page.addInitScript(() => {
    Object.assign(window, { showDirectoryPicker: async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Two', { create: true }) });
  });
  await page.goto('/');
  const write = (files: Record<string, string | Uint8Array>) => page.evaluate(async (contents) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Two', { create: true });
    for (const [path, bytes] of contents) {
      const names = path.split('/');
      const name = names.pop() ?? '';
      let folder = root;
      for (const part of names) folder = await folder.getDirectoryHandle(part, { create: true });
      const stream = await (await folder.getFileHandle(name, { create: true })).createWritable();
      await stream.write(Uint8Array.from(bytes));
      await stream.close();
    }
  }, Object.entries(files).map(([path, content]) => [path, [...Buffer.from(content)]] as const));
  await write(twoLayouts());
  await page.locator('.welcome .button').first().click();
  const camera = await arrange(page);
  await write(exported());
  await reload(page);
  await expectKept(page, camera);
});

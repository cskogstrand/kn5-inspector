import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { scene } from '@kn5-inspector/test-fixtures';
import { FILES, ground, objects, quad } from '../../../packages/validator/test/helpers.ts';

const CLI = join(import.meta.dirname, '../../cli/src/main.ts');
const hidden = { flags: { castShadows: true, visible: false, transparent: false } };

function writeFolder(info: TestInfo, name: string, files: Record<string, string | Uint8Array>): string {
  const folder = info.outputPath(name);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
  return folder;
}
/** A healthy main layout, and a layout `pit` with a roof over its spawns that the game does not draw. */
const twoLayouts = () => ({
  ...FILES, 'ui/pit/ui_track.json': '{"pitboxes":"2"}', 'pit/data/surfaces.ini': FILES['data/surfaces.ini'],
  'models.ini': '[MODEL_0]\nFILE=road.kn5\n[MODEL_1]\nFILE=spawns.kn5', 'models_pit.ini': '[MODEL_0]\nFILE=road.kn5\n[MODEL_1]\nFILE=roof.kn5',
  'road.kn5': ground(scene()).mesh('GRASS_look', quad(0.02, 60)).write(),
  'spawns.kn5': objects(scene()).write(),
  'roof.kn5': objects(scene()).material('roof').mesh('1WALL_roof', { ...quad(5, 1), ...hidden }).write(),
});
async function open(page: Page, path: string) {
  await page.goto('/');
  await page.locator(path.endsWith('.kn5') ? '.welcome input[accept=".kn5"]' : '.welcome input').first().setInputFiles(path);
  await page.getByRole('button', { name: /^Findings/ }).click();
  await expect(page.locator('.export')).toBeVisible();
}
const summary = (page: Page) => page.locator('.findings [role=status]');

test('shows and exports what the command line finds, and jumps to another layout', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  const folder = writeFolder(info, 'Two', twoLayouts());
  await open(page, folder);

  for (const [button, option] of [['Export JSON', ['--json']], ['Export Markdown', []]] as const) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
    expect(readFileSync(await download.path(), 'utf8')).toBe(execFileSync(process.execPath, [CLI, folder, ...option], { encoding: 'utf8' }));
  }

  // A finding without a node is text only.
  const folderName = page.locator('.rule', { hasText: 'R21' });
  await expect(folderName.locator('li').first()).toBeVisible();
  await expect(folderName.getByRole('button')).toHaveCount(0);

  await page.getByRole('button', { name: /1WALL_roof is .* above AC_PIT_0/ }).click();
  await expect(page.getByLabel('Layout')).toHaveValue('pit');
  await expect(page.locator('.details h2')).toHaveText('AC_PIT_0');
  await expect(page.locator('.labels .selected')).toHaveText('AC_PIT_0');
  await expect(page.locator('[aria-current=true]')).toContainText('AC_PIT_0');
  // The roof is not drawn in the game, and is shown for this finding only.
  await page.getByRole('button', { name: 'Tree', exact: true }).click();
  await expect(page.getByRole('treeitem', { name: 'AC_PIT_0', exact: true })).toHaveAttribute('aria-selected', 'true');
  const roof = page.getByRole('treeitem', { name: '1WALL_roof', exact: true });
  await expect(roof).not.toHaveClass('off');
  await page.getByRole('treeitem', { name: 'AC_PIT_1', exact: true }).click();
  await expect(roof).toHaveClass('off');

  // Physics is shown in the surface mode whether the game draws it or not.
  await page.getByRole('button', { name: 'Surfaces', exact: true }).click();
  await expect(roof).not.toHaveClass('off');
  await expect(page.locator('.legend')).toContainText('Pit lane: PITLANE');
  await page.screenshot({ path: info.outputPath('surfaces.png') });

  // One surface alone, in every mode, until it is reset.
  const note = page.locator('.off-note');
  // Closed at first on a phone.
  const openLegend = async () => { if (await page.getByRole('button', { name: 'Only ROAD' }).isHidden()) await page.locator('.legend summary').click(); };
  await openLegend();
  await page.getByRole('button', { name: 'Only ROAD' }).click();
  await expect(note).toContainText('Only ROAD is shown');
  await expect(roof).toHaveClass('off');
  await page.getByRole('button', { name: 'Textured', exact: true }).click();
  await expect(note).toBeVisible();
  // A finding shows its object all the same.
  await page.getByRole('button', { name: /^Findings/ }).click();
  await page.getByRole('button', { name: /1WALL_roof is .* above AC_PIT_0/ }).click();
  await page.getByRole('button', { name: 'Tree', exact: true }).click();
  await expect(roof).not.toHaveClass('off');
  await note.getByRole('button', { name: 'Show all' }).click();
  await expect(note).toHaveCount(0);
  await page.getByRole('button', { name: 'Surfaces', exact: true }).click();
  await openLegend();
  await page.getByRole('checkbox', { name: /^WALL/ }).press('Space');
  await expect(note).toContainText('Hidden: WALL');
  await expect(roof).toHaveClass('off');
  expect(errors).toEqual([]);
});

test('says which rules could not run when a file is broken, and checks the rest', async ({ page }, info) => {
  await open(page, writeFolder(info, 'broken', { ...twoLayouts(), 'roof.kn5': 'sc6969' }));
  await expect(page.locator('.stage')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('.skipped')).toContainText(/roof\.kn5 could not be read: .* at byte 6/);
  await expect(page.locator('.skipped')).toContainText('Layout pit needs roof.kn5');
  await expect(summary(page)).not.toContainText('Every rule ran');
});

test('tells no findings from rules that were skipped', async ({ page }, info) => {
  const clean = { ...FILES, 'clean.kn5': ground(objects(scene())).write() };
  const folder = writeFolder(info, 'clean', clean);
  await open(page, folder);
  await expect(summary(page)).toHaveText('No findings. Every rule ran.');
  await open(page, join(folder, 'clean.kn5'));
  await expect(summary(page)).toHaveText('No findings from the rules that ran.');
  await expect(page.locator('.skipped')).toContainText('Some rules did not run');
});

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { scene } from '@kn5-inspector/test-fixtures';
import { FILES, ground, objects } from '../../../packages/validator/test/helpers.ts';
import { twoLayouts, writeFolder } from './helpers.ts';

const CLI = join(import.meta.dirname, '../../cli/src/main.ts');

async function open(page: Page, path: string) {
  await page.goto('/');
  await page.locator(path.endsWith('.kn5') ? '.welcome input[accept=".kn5"]' : '.welcome input').first().setInputFiles(path);
  await page.getByRole('button', { name: /^Findings/ }).click();
  await expect(page.locator('.export')).toBeVisible();
}
const summary = (page: Page) => page.locator('.findings > [role=status]');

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

test('one note says everything that is hidden, and the legend agrees with the switches', async ({ page, isMobile }, info) => {
  await open(page, writeFolder(info, 'Two', twoLayouts()));
  const show = async (name: string) => {
    if (isMobile) await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.getByRole('checkbox', { name, exact: true }).click();
    if (isMobile) await page.keyboard.press('Escape');
  };
  const note = page.locator('.off-note');
  await page.getByRole('button', { name: 'Tree', exact: true }).click();
  await page.getByLabel('Search nodes by name').fill('GRASS_look');
  await page.getByRole('treeitem', { name: 'GRASS_look' }).getByRole('button', { name: /^Hide/ }).click({ force: true });
  await expect(note).toContainText('Hidden: 1 object');
  await show('AC objects');
  await show('Physical');
  await expect(note).toContainText('Hidden: Physical, AC objects, 1 object');
  await page.getByRole('button', { name: 'Surfaces', exact: true }).click();
  if (isMobile) await page.locator('.legend summary').click();
  const road = page.locator('.legend').getByRole('checkbox', { name: /^ROAD/ });
  await expect(road).not.toBeChecked();
  await road.click();
  await expect(page.getByRole('checkbox', { name: 'Physical', exact: true, includeHidden: true })).toHaveJSProperty('indeterminate', true);
  await page.screenshot({ path: info.outputPath('hidden.png') });
  await note.getByRole('button', { name: 'Show all' }).click();
  await expect(note).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Physical', exact: true, includeHidden: true })).toBeChecked();
  await expect(page.getByRole('treeitem', { name: 'GRASS_look' })).not.toHaveClass('off');
});

test('the agent report is the one from the command line, and can leave out info', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const folder = writeFolder(info, 'Two', twoLayouts());
  await open(page, folder);
  const timeless = (text: string) => text.replace(/- Time: .* UTC/, '- Time:');
  const copied = () => page.evaluate(() => navigator.clipboard.readText());
  const status = page.locator('.agent [role=status]');
  await page.getByRole('button', { name: 'Copy report' }).click();
  await expect(status).toHaveText('Copied.');
  const fromCommandLine = execFileSync(process.execPath, [CLI, folder, '--agent'], { encoding: 'utf8' });
  expect(timeless(await copied())).toBe(timeless(fromCommandLine));
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download report' }).click()]);
  expect(download.suggestedFilename()).toBe('Two-agent-report.md');
  expect(readFileSync(await download.path(), 'utf8')).toBe(await copied());

  await page.getByRole('checkbox', { name: /^Include info/ }).uncheck();
  await expect(status).toHaveText('');
  await page.getByRole('button', { name: 'Copy report' }).click();
  await expect(status).toHaveText('Copied.');
  expect(await copied()).toContain('info findings were left out');
  expect(await copied()).not.toContain('## Info');

  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('no')); });
  await page.getByRole('button', { name: 'Copy report' }).click();
  await expect(status).toContainText('did not allow copying');
});

test('says which rules could not run when a file is broken, and checks the rest', async ({ page }, info) => {
  await open(page, writeFolder(info, 'broken', { ...twoLayouts(), 'roof.kn5': 'sc6969' }));
  await expect(page.locator('.stage')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('.skipped')).toContainText(/roof\.kn5 could not be read: .* at byte 6/);
  await expect(page.locator('.skipped')).toContainText('Layout pit needs roof.kn5');
  await expect(summary(page)).toContainText('The check is incomplete.');
  await expect(page.getByRole('button', { name: /^Findings \(\d+\), incomplete$/ })).toBeVisible();
});

test('tells no findings from rules that were skipped', async ({ page }, info) => {
  const clean = { ...FILES, 'clean.kn5': ground(objects(scene())).write() };
  const folder = writeFolder(info, 'clean', clean);
  await open(page, folder);
  await expect(summary(page)).toHaveText('No findings. Every rule ran.');
  await open(page, join(folder, 'clean.kn5'));
  await expect(summary(page)).toHaveText('No findings from the rules that ran. The check is incomplete.');
  await expect(page.getByRole('button', { name: 'Findings (0), incomplete', exact: true })).toBeVisible();
  await expect(page.locator('.skipped')).toContainText('Some rules did not run');
});

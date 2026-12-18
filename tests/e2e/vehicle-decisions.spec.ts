import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
const g80 = 'genesis-ca-2027-1046-g8cs4k2dga00',
  bmw = 'bmw-ca-2027-2750-53fj-s02te',
  benz = 'mercedes-ca-2027-e350w4';
const group = '/?compare=' + [g80, bmw, benz].join(',');
const mini = 'mini-ca-2027-27yd-305-38-';
test('equipment, evidence and eligibility are available without setup', async ({
  page,
  isMobile,
}) => {
  await page.goto(group);
  await expect(page).toHaveURL(/\/compare\?compare=/);
  const region = page.getByRole('region', { name: 'Equipment by configuration' });
  await expect(region).toContainText('Automatic transmission');
  if (isMobile) {
    await page.getByRole('combobox', { name: 'Vehicle 2', exact: true }).selectOption(benz);
    await expect(region).toContainText('E 350');
    await expect(region).not.toContainText('530i');
    await expect(page.getByRole('columnheader').nth(2)).toContainText('E 350');
  }
  const query = page.getByLabel('Find a feature');
  await query.fill('ventilated');
  await region.getByText('Standard', { exact: true }).first().click();
  await expect(region.getByRole('link').first()).toHaveAttribute(
    'href',
    /^https:\/\/www.genesis.com/,
  );
  await page
    .getByLabel('Priority for Ventilated front seats', { exact: true })
    .selectOption('Must have');
  await expect(page.locator('.verdict')).toContainText('Only eligible choice');
  await page.getByLabel('Budget (CAD)', { exact: true }).fill('60000');
  await expect(page.locator('.choice-grid article').first()).toContainText('Stretch option');
  await page.getByLabel('Mandatory budget').check();
  await expect(page.locator('.verdict')).toContainText('No confirmed match');
  await page.getByLabel('Personal price (CAD)').first().fill('59000');
  await expect(page.locator('.verdict')).toContainText('Only eligible choice');
  expect(page.url()).not.toContain('59000');
  expect(await page.locator('dialog').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
});
test('preview factory packages, apply and undo', async ({ page }) => {
  await page.goto('/compare?compare=' + mini + 'standard,' + bmw);
  const item = page.locator('.choice-grid article').first();
  await page.getByLabel('Priority for Interior Protection Package').selectOption('Must have');
  await expect(item).toContainText('Does not qualify');
  await item.getByText(/Compare trims & packages/).click();
  await item.getByLabel('Preview configuration').selectOption(mini + 'zyu-zz0');
  await expect(item).toContainText('$2,350 more');
  await expect(item).toContainText('Incompatible with 5AT');
  await item.getByRole('button', { name: 'Apply configuration' }).click();
  await expect(page).toHaveURL(/38-zyu-zz0/);
  await expect(item).toContainText('Confirmed match');
  await page.getByRole('button', { name: 'Undo configuration change' }).click();
  await expect(page).toHaveURL(/38-standard/);
});
test('private backup restores prices and priorities, links omit them', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('blocked')) },
    }),
  );
  await page.goto(group);
  await page.getByLabel('Personal price (CAD)').first().fill('45678');
  await page.getByLabel('Budget (CAD)', { exact: true }).fill('54321');
  await page.getByText('Save on this device', { exact: true }).click();
  await page.getByLabel('Comparison name').fill('Sedans');
  await page.getByRole('button', { name: 'Save comparison', exact: true }).click();
  await expect(page.getByText('Saved Sedans on this device.')).toBeVisible();
  await page.getByRole('button', { name: 'Copy comparison link' }).click();
  const link = await page.getByLabel('Comparison link', { exact: true }).inputValue();
  expect(link).not.toMatch(/45678|54321|Sedans/);
  await page.getByRole('button', { name: 'Close comparison' }).click();
  await page.getByText('Saved comparisons (1)').click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export comparisons' }).click();
  const file = await readFile(await (await download).path());
  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
  await page.getByText('Saved comparisons (0)').click();
  await page
    .getByLabel('Import comparisons')
    .setInputFiles({ name: 'saved.json', mimeType: 'application/json', buffer: file });
  await page.getByRole('button', { name: 'Open Sedans' }).click();
  await expect(page.getByLabel('Personal price (CAD)').first()).toHaveValue('45678');
  await expect(page.getByLabel('Budget (CAD)', { exact: true })).toHaveValue('54321');
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
test('saved records flag unavailable and changed configurations without overwriting them', async ({
  page,
}) => {
  await page.goto(group);
  await page.getByText('Save on this device', { exact: true }).click();
  await page.getByLabel('Comparison name').fill('Earlier catalog');
  await page.getByRole('button', { name: 'Save comparison', exact: true }).click();
  await page.evaluate((id) => {
    const records = JSON.parse(localStorage.getItem('oss-comparisons-v1')!);
    records[0].ids[2] = 'no-longer-listed';
    records[0].names['no-longer-listed'] = 'Retired trim';
    records[0].snapshot[id] = 'old';
    localStorage.setItem('oss-comparisons-v1', JSON.stringify(records));
  }, g80);
  await page.goto('/');
  await page.getByText('Saved comparisons (1)').click();
  await page.getByRole('button', { name: 'Open Earlier catalog' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Unavailable: Retired trim');
  await expect(dialog).toContainText('Check updated details for 2027 Genesis');
  await expect(dialog.getByRole('columnheader')).toHaveCount(3);
});
test('mandatory exclusions use explicit transmission evidence and preserve a close call', async ({
  page,
}) => {
  const base = 'gm-ca-cadillac-2026-471097-lt4-';
  await page.goto('/compare?compare=' + base + 'mhx-hrd-none-none,' + base + 'mjk-gt4-none-none');
  await page.getByLabel('Budget (CAD)', { exact: true }).fill('500000');
  await expect(page.locator('.verdict')).toContainText('Close call');
  await page.getByLabel('Priority for Automatic transmission').selectOption('Must exclude');
  await expect(page.locator('.choice-grid article').first()).toContainText('Does not qualify');
  await expect(page.locator('.choice-grid article').last()).toContainText('Confirmed match');
});
test('cross-year comparison preserves evidence and energy responds to duration', async ({
  page,
}) => {
  await page.goto('/?compare=' + g80 + ',genesis-ca-2026-1026-g8cs4k2dga00');
  await expect(page.locator('.feature-head')).toContainText('2026 Genesis');
  await expect(page.locator('.feature-head')).toContainText('2027 Genesis');
  await page.goto('/?compare=honda-cr-v-2026-lx-fwd,honda-cr-v-2026-sport-hybrid-awd');
  const cost = page
    .locator('.choice-grid article')
    .first()
    .getByText(/Energy over/);
  await expect(cost).toContainText('5 years · $');
  await page.getByLabel('Years of ownership').fill('3');
  await expect(cost).toContainText('3 years · $');
  const start = await cost.textContent();
  await page.getByRole('dialog').getByLabel('Annual kilometres', { exact: true }).fill('30000');
  await expect(cost).not.toHaveText(start!);
});

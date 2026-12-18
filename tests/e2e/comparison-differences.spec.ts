import { test, expect } from '@playwright/test';

test('key differences quantify trade-offs and update when the reference or driving inputs change', async ({
  page,
}) => {
  await page.goto('/?compare=honda-cr-v-2026-lx-fwd,honda-cr-v-2026-sport-hybrid-awd');
  const dialog = page.getByRole('dialog');
  const summary = dialog.getByRole('region', { name: 'Key differences', exact: true });
  await expect(summary).toBeVisible();
  await expect(summary).toContainText('$336/year less');
  await expect(summary).toContainText('Same published figure (5 seats)');
  await expect(dialog.getByRole('row', { name: /^Base MSRP / })).toBeVisible();
  await dialog.getByRole('spinbutton', { name: 'Annual kilometres', exact: true }).fill('30000');
  await expect(summary).toContainText('$672/year less');
  await summary
    .getByLabel('Reference vehicle', { exact: true })
    .selectOption('honda-cr-v-2026-sport-hybrid-awd');
  await expect(summary).toContainText('$672/year more');
  await expect(page).toHaveURL(/reference=honda-cr-v-2026-sport-hybrid-awd/);
  await page.reload();
  await expect(summary.getByLabel('Reference vehicle', { exact: true })).toHaveValue(
    'honda-cr-v-2026-sport-hybrid-awd',
  );
  await expect(summary).toContainText('$672/year more');
  await dialog.getByRole('spinbutton', { name: 'Annual kilometres', exact: true }).fill('');
  await expect(summary).toContainText('Not available for either vehicle at these inputs');
  await expect(summary).not.toContainText('$0/year');
});

test('rating comparisons identify exact variants and keep missing prices unknown', async ({
  page,
}) => {
  await page.goto('/?compare=nrcan-29063,nrcan-29292');
  const dialog = page.getByRole('dialog');
  const summary = dialog.getByRole('region', { name: 'Key differences', exact: true });
  await expect(summary).toBeVisible();
  await expect(summary).toContainText('Not verified for either vehicle');
  await expect(dialog.getByRole('columnheader').nth(1)).toContainText('NRCan 29063');
  await expect(dialog.getByRole('columnheader').nth(2)).toContainText('NRCan 29292');
  await expect(dialog.getByRole('row', { name: /^Base MSRP / })).toContainText('Not verified');
});

test('comparison limits start from search and survive reload independently', async ({ page }) => {
  await page.goto(
    '/?compare=honda-cr-v-2026-lx-fwd,honda-cr-v-2026-sport-hybrid-awd&budget=40000&seats=5',
  );
  const summary = page.getByRole('region', { name: 'Key differences' });
  const [lx, hybrid] = [summary.getByRole('article').first(), summary.getByRole('article').last()];
  const price = summary.getByLabel('Max base MSRP for comparison');
  await expect(price).toHaveValue('40000');
  await expect(lx).toContainText('$37,075');
  await expect(hybrid).toContainText('Over budget');
  await price.selectOption('46000');
  await summary.getByLabel('Min horsepower for comparison').selectOption('200');
  await summary.getByLabel('Minimum seats for comparison').selectOption('');
  await expect(page).toHaveURL(/compare-minSeats=any/);
  await page.reload();
  await expect(price).toHaveValue('46000');
  await expect(lx).toContainText('Below minimum');
  await expect(hybrid.getByText('Meets limit')).toHaveCount(2);
  await expect(summary.getByLabel('Minimum seats for comparison')).toHaveValue('');
  expect(new URL(page.url()).searchParams.get('budget')).toBe('40000');
  expect(new URL(page.url()).searchParams.get('seats')).toBe('5');
  await summary.getByRole('button', { name: 'Reset to catalog' }).click();
  await expect(price).toHaveValue('40000');
  await expect(summary.getByLabel('Minimum seats for comparison')).toHaveValue('5');
  await expect(summary).not.toContainText('Below minimum');
});

test('unverified prices never pass a budget check', async ({ page }) => {
  await page.goto('/?compare=nrcan-29063,nrcan-29292&budget=50000');
  const summary = page.getByRole('region', { name: 'Key differences' });
  await expect(summary.getByText('Check limit')).toHaveCount(2);
  await expect(summary).not.toContainText('Meets limit');
});

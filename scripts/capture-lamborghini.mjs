// Opens the public Canadian Lamborghini configurator in a browser and records the Canadian
// build context that the page itself loads. No request is made outside the page's own loading.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';

const folder = 'data/raw/lamborghini',
  origin = 'https://configurator.lamborghini.com',
  intro = `${origin}/configurator/intro?loungeMode=false&lang=eng&country=ca`,
  contextPath = '/rest/1/LIVE/lcc/default/ca/buildcountrycontext',
  // Recorded without the run-time query parameters the page adds.
  recordedUrl = `${origin}${contextPath}?languageKey=eng`;
await mkdir(folder, { recursive: true });

const browser = await chromium.launch({ headless: true });
try {
  const page = await (await browser.newContext({ locale: 'en-CA' })).newPage();
  const main = await page.goto(intro, { waitUntil: 'domcontentloaded', timeout: 60000 });
  if (main && (main.status() === 403 || main.status() === 429))
    throw new Error(
      `Lamborghini refused the page (HTTP ${main.status()}); not retrying around it.`,
    );
  const response = await page.waitForResponse(
    (r) => {
      const u = new URL(r.url());
      return (
        u.origin === origin &&
        u.pathname === contextPath &&
        u.searchParams.get('languageKey') === 'eng' &&
        r.request().method() === 'GET'
      );
    },
    { timeout: 60000 },
  );
  if (response.status() !== 200)
    throw new Error(`Lamborghini Canadian build context HTTP ${response.status()}; review it.`);
  const bytes = Buffer.from(await response.body());
  const source = {
    url: recordedUrl,
    method: 'GET',
    status: 200,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    capturedAt: new Date().toISOString(),
  };
  await writeFile(`${folder}/${source.sha256}`, bytes);
  await writeFile(
    `${folder}/review-capture-manifest.json.tmp`,
    JSON.stringify({ buildContext: source }, null, 2) + '\n',
  );
  await rename(
    `${folder}/review-capture-manifest.json.tmp`,
    `${folder}/review-capture-manifest.json`,
  );
  console.log(`Captured Lamborghini Canadian build context ${source.sha256}.`);
} finally {
  await browser.close();
}

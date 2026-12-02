import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { format, resolveConfig } from 'prettier';
import { z } from 'zod';
import {
  lotusFromPrice,
  lotusNoRegression,
  lotusPriceNote,
  lotusPriceNotePageUrl,
  lotusPricingUrl,
  lotusProductsUrl,
  lotusProfiles,
  lotusReceiptSchema,
  lotusReconcileLineup,
  lotusVersions,
  validateLotusSnapshot,
} from '../packages/car-catalog/src/lotus-import.ts';
import type { LotusReceipt, LotusSnapshot } from '../packages/car-catalog/src/lotus-import.ts';
import { addLotusOffers } from '../packages/car-catalog/src/lotus.ts';

const folder = 'data/raw/lotus',
  target = 'packages/car-catalog/data/manufacturers/lotus.json',
  userAgent = 'OSS Canadian vehicle catalog research (local development)';
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const offline = process.argv.includes('--offline'),
  arg = process.argv.indexOf('--from-captures'),
  captured = offline || arg >= 0;
if (arg >= 0 && !process.argv[arg + 1]) throw new Error('--from-captures needs a manifest path.');
const manifest = captured
  ? z
      .object({ sources: z.array(lotusReceiptSchema) })
      .parse(
        JSON.parse(
          await readFile(
            arg >= 0 ? process.argv[arg + 1]! : `${folder}/capture-manifest.json`,
            'utf8',
          ),
        ),
      )
  : { sources: [] as LotusReceipt[] };
await mkdir(folder, { recursive: true });

/** Captures one public GET. Pricing responses may legitimately be non-200 (no published price). */
async function capture(url: string, required: boolean) {
  let source: LotusReceipt, bytes: Buffer;
  if (captured) {
    const r = manifest.sources.findLast((s) => s.url === url);
    if (!r) throw new Error(`Missing Lotus public source: GET ${url}`);
    source = r;
    bytes = await readFile(`${folder}/${source.sha256}`);
    if (hash(bytes) !== source.sha256) throw new Error('Lotus source checksum mismatch.');
  } else {
    const response = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
      headers: { 'User-Agent': userAgent },
    });
    bytes = Buffer.from(await response.arrayBuffer());
    source = lotusReceiptSchema.parse({
      url,
      method: 'GET',
      status: response.status,
      sha256: hash(bytes),
      capturedAt: new Date().toISOString(),
    });
    await writeFile(`${folder}/${source.sha256}`, bytes);
    manifest.sources.push(source);
    await writeFile(
      `${folder}/review-capture-manifest.json`,
      JSON.stringify(manifest, null, 2) + '\n',
    );
  }
  if (required && source.status !== 200)
    throw new Error(`Lotus required source HTTP ${source.status}: GET ${url}`);
  if (source.status === 403 || source.status === 429)
    throw new Error(`Lotus refused the request (HTTP ${source.status}); not retrying around it.`);
  return { source, text: bytes.toString('utf8') };
}

const feed = await capture(lotusProductsUrl, true);
const { versions: listed, unlisted } = lotusVersions(feed.text);
const versions: LotusSnapshot['versions'] = [];
for (const v of listed) {
  const pricing = await capture(lotusPricingUrl(v.productId, v.versionCode), false);
  versions.push({
    ...v,
    pricing: pricing.source,
    fromPriceCad: lotusFromPrice(pricing.source.status, pricing.text),
  });
}
const lineup = await capture(lotusPriceNotePageUrl, true);
const note = lotusPriceNote(lineup.text);
lotusReconcileLineup(note.prices, { versions });
const all = [feed.source, lineup.source, ...versions.map((v) => v.pricing)];
const retrievedAt = all
  .map((s) => s.capturedAt)
  .sort()
  .at(-1)!;
const snapshot = validateLotusSnapshot({
  schemaVersion: 1,
  market: 'CA',
  currency: 'CAD',
  retrievedAt,
  productsFeed: feed.source,
  priceNotePage: lineup.source,
  priceFootnote: note.footnote,
  versions,
  unlistedProducts: unlisted,
});
let previous: LotusSnapshot | undefined;
try {
  previous = validateLotusSnapshot(JSON.parse(await readFile(target, 'utf8')));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}
if (previous && !offline) lotusNoRegression(previous, snapshot);
addLotusOffers(
  {
    schemaVersion: 1,
    reviewedAt: retrievedAt.slice(0, 10),
    scope: 'Lotus current Canadian configurator validation',
    pricingNote: 'Bare MSRP before destination, fees and taxes; unverified bases stay explicit.',
    cars: [],
    sources: [],
  },
  snapshot,
);
const serialized = await format(JSON.stringify(snapshot), {
  ...(await resolveConfig(target)),
  filepath: target,
});
if (offline) {
  if (serialized !== (await readFile(target, 'utf8')))
    throw new Error('Lotus offline reconstruction differs from reviewed snapshot.');
  console.log('Lotus source checksums and exact offline reconstruction match.');
} else {
  await writeFile(`${target}.tmp`, serialized);
  await rename(`${target}.tmp`, target);
  await writeFile(
    `${folder}/capture-manifest.json`,
    JSON.stringify({ retrievedAt, sources: all }, null, 2) + '\n',
  );
}
console.log(
  JSON.stringify({
    versions: lotusProfiles(snapshot).map(
      (p) =>
        `${p.model} ${p.trim} ${p.fromPriceCad === null ? '(no price)' : `from $${p.fromPriceCad}`}`,
    ),
    unlisted,
    fullMarketCoverageVerified: false,
  }),
);

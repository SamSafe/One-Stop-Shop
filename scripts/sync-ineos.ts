import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { format, resolveConfig } from 'prettier';
import { z } from 'zod';
import {
  ineosConfiguratorPageUrl,
  ineosDictionaryQuery,
  ineosDictionaryUrl,
  ineosModelDescription,
  ineosModelName,
  ineosMsrpBasis,
  ineosNoRegression,
  ineosProducts,
  ineosProductsUrl,
  ineosProfiles,
  ineosReceiptSchema,
  ineosTrimName,
  validateIneosSnapshot,
} from '../packages/car-catalog/src/ineos-import.ts';
import type { IneosReceipt, IneosSnapshot } from '../packages/car-catalog/src/ineos-import.ts';
import { addIneosOffers } from '../packages/car-catalog/src/ineos.ts';

const folder = 'data/raw/ineos',
  target = 'packages/car-catalog/data/manufacturers/ineos.json',
  userAgent = 'OSS Canadian vehicle catalog research (local development)';
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const offline = process.argv.includes('--offline'),
  arg = process.argv.indexOf('--from-captures'),
  captured = offline || arg >= 0;
if (arg >= 0 && !process.argv[arg + 1]) throw new Error('--from-captures needs a manifest path.');
const manifest = captured
  ? z
      .object({ sources: z.array(ineosReceiptSchema) })
      .parse(
        JSON.parse(
          await readFile(
            arg >= 0 ? process.argv[arg + 1]! : `${folder}/capture-manifest.json`,
            'utf8',
          ),
        ),
      )
  : { sources: [] as IneosReceipt[] };
await mkdir(folder, { recursive: true });

async function capture(url: string, method: IneosReceipt['method'], body?: string) {
  let source: IneosReceipt, bytes: Buffer;
  if (captured) {
    const r = manifest.sources.findLast((s) => s.url === url && s.method === method);
    if (!r) throw new Error(`Missing INEOS public source: ${method} ${url}`);
    source = r;
    bytes = await readFile(`${folder}/${source.sha256}`);
    if (hash(bytes) !== source.sha256) throw new Error('INEOS source checksum mismatch.');
  } else {
    const response = await fetch(url, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
      headers: {
        'User-Agent': userAgent,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body } : {}),
    });
    bytes = Buffer.from(await response.arrayBuffer());
    source = ineosReceiptSchema.parse({
      url,
      method,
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
  if (source.status !== 200)
    throw new Error(`INEOS required source HTTP ${source.status}: ${method} ${url}`);
  return { source, text: bytes.toString('utf8') };
}

const page = await capture(ineosConfiguratorPageUrl, 'GET'),
  feed = await capture(ineosProductsUrl, 'GET'),
  dictionary = await capture(ineosDictionaryUrl, 'POST', JSON.stringify(ineosDictionaryQuery));
const models: IneosSnapshot['models'] = ineosProducts(feed.text).map((p) => ({
  productId: p.productId,
  modelCode: p.modelCode,
  name: ineosModelName(page.text, p.productId),
  description: ineosModelDescription(page.text, p.productId),
  modelYearCode: p.modelYearCode,
  trims: p.alternatives.map((a) => ({
    alternativeId: a.alternativeId,
    trimCode: a.trimCode,
    name: ineosTrimName(page.text, p.productId, a.trimCode),
    msrpCad: a.msrpCad,
  })),
}));
const retrievedAt = [page, feed, dictionary]
  .map((c) => c.source.capturedAt)
  .sort()
  .at(-1)!;
const snapshot = validateIneosSnapshot({
  schemaVersion: 1,
  market: 'CA',
  currency: 'CAD',
  retrievedAt,
  configuratorPage: page.source,
  productsFeed: feed.source,
  dictionary: dictionary.source,
  msrpBasis: ineosMsrpBasis(dictionary.text),
  models,
});
let previous: IneosSnapshot | undefined;
try {
  previous = validateIneosSnapshot(JSON.parse(await readFile(target, 'utf8')));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}
if (previous && !offline) ineosNoRegression(previous, snapshot);
addIneosOffers(
  {
    schemaVersion: 1,
    reviewedAt: retrievedAt.slice(0, 10),
    scope: 'INEOS current Canadian configurator validation',
    pricingNote:
      'Bare MSRP before destination, fees and taxes; unverified model years stay explicit.',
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
    throw new Error('INEOS offline reconstruction differs from reviewed snapshot.');
  console.log('INEOS source checksums and exact offline reconstruction match.');
} else {
  await writeFile(`${target}.tmp`, serialized);
  await rename(`${target}.tmp`, target);
  await writeFile(
    `${folder}/capture-manifest.json`,
    JSON.stringify(
      { retrievedAt, sources: [page.source, feed.source, dictionary.source] },
      null,
      2,
    ) + '\n',
  );
}
console.log(
  JSON.stringify({
    products: snapshot.models.map((m) => `${m.productId} ${m.name}`),
    versions: ineosProfiles(snapshot).map((p) => `${p.model} ${p.trim} $${p.msrpCad}`),
    fullMarketCoverageVerified: false,
  }),
);

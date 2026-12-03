import { createHash } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { format, resolveConfig } from 'prettier';
import { z } from 'zod';
import {
  lamborghiniCarlines,
  lamborghiniNoRegression,
  lamborghiniProfiles,
  lamborghiniReceiptSchema,
  validateLamborghiniSnapshot,
} from '../packages/car-catalog/src/lamborghini-import.ts';
import type { LamborghiniSnapshot } from '../packages/car-catalog/src/lamborghini-import.ts';
import { addLamborghiniRetail } from '../packages/car-catalog/src/lamborghini.ts';

// Live runs read the manifest scripts/capture-lamborghini.mjs just wrote.
const folder = 'data/raw/lamborghini',
  target = 'packages/car-catalog/data/manufacturers/lamborghini.json';
const offline = process.argv.includes('--offline'),
  at = process.argv.indexOf('--from-captures');
if (at >= 0 && !process.argv[at + 1]) throw new Error('--from-captures needs a manifest path.');
const manifest = z
  .object({ buildContext: lamborghiniReceiptSchema })
  .parse(
    JSON.parse(
      await readFile(
        at >= 0
          ? process.argv[at + 1]!
          : `${folder}/${offline ? 'capture-manifest' : 'review-capture-manifest'}.json`,
        'utf8',
      ),
    ),
  );
const bytes = await readFile(`${folder}/${manifest.buildContext.sha256}`);
if (createHash('sha256').update(bytes).digest('hex') !== manifest.buildContext.sha256)
  throw new Error('Lamborghini source checksum mismatch.');
const parsed = lamborghiniCarlines(bytes.toString('utf8'));
const snapshot = validateLamborghiniSnapshot({
  schemaVersion: 1,
  market: 'CA',
  retrievedAt: manifest.buildContext.capturedAt,
  buildContext: manifest.buildContext,
  dataModifiedAt: parsed.dataModifiedAt,
  priceList: 'Canada-CAD-retail',
  carlines: parsed.carlines,
  consumptionOnlyCarlines: parsed.consumptionOnlyCarlines,
});
let previous: LamborghiniSnapshot | undefined;
try {
  previous = validateLamborghiniSnapshot(JSON.parse(await readFile(target, 'utf8')));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}
if (previous && !offline) lamborghiniNoRegression(previous, snapshot);
addLamborghiniRetail(
  {
    schemaVersion: 1,
    reviewedAt: snapshot.retrievedAt.slice(0, 10),
    scope: 'Lamborghini current Canadian configurator validation',
    pricingNote: 'Base prices unverified; the public Canadian configurator shows none.',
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
    throw new Error('Lamborghini offline reconstruction differs from the reviewed snapshot.');
  console.log('Lamborghini source checksum and exact offline reconstruction match.');
} else {
  await writeFile(`${target}.tmp`, serialized);
  await rename(`${target}.tmp`, target);
  await writeFile(`${folder}/capture-manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
}
console.log(
  JSON.stringify({
    carlines: lamborghiniProfiles(snapshot).map(
      (p) => `${p.modelYear} ${p.model} ${p.trim}${p.notYetOffered ? ' (not yet offered)' : ''}`,
    ),
    consumptionOnlyCarlines: snapshot.consumptionOnlyCarlines,
    fullMarketCoverageVerified: false,
  }),
);

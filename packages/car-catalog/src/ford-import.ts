import { z } from 'zod';
import { reactFlight } from './react-flight';

export const fordBrandSchema = z.enum(['Ford', 'Lincoln']);
export type FordBrand = z.infer<typeof fordBrandSchema>;
export function fordShop(brand: FordBrand) {
  return brand === 'Ford' ? 'https://shop.ford.ca' : 'https://shop.lincolncanada.com';
}
export function fordOrigin(brand: FordBrand) {
  return brand === 'Ford' ? 'https://www.ford.ca' : 'https://www.lincolncanada.com';
}
export function fordSelectionUrl(brand: FordBrand, key: string, year: number) {
  return `${fordOrigin(brand)}/build-price/${encodeURIComponent(key)}/${year}/choose-model`;
}

export const fordFlight = (input: string) => reactFlight(input, 'Ford');
const officialUrl = z.url().refine((value) => {
  const url = new URL(value);
  return (
    url.protocol === 'https:' &&
    ['www.ford.ca', 'shop.ford.ca', 'www.lincolncanada.com', 'shop.lincolncanada.com'].includes(
      url.hostname,
    ) &&
    !url.username &&
    !url.password
  );
});
const receipt = z.strictObject({ url: officialUrl, sha256: z.string().regex(/^[a-f0-9]{64}$/) });
const nameplate = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  country: z.literal('CAN'),
  year: z.string().optional(),
  segment: z.string().optional(),
  urlKey: z.string().optional(),
  urlKeyAliases: z.array(z.string()).default([]),
  vehicleStatus: z.string().optional(),
  detailsLink: z.string().optional(),
  filters: z.array(z.object({ filterId: z.string(), values: z.array(z.string()) })).default([]),
});
// Saved record IDs use the build keys from before the showroom renamed them.
const buildKeys: Record<string, string> = {
  'bronco-sport': 'broncosport',
  'transit-van-wagon': 'transitvanwagon',
  'corsair-hybrid': 'corsair',
};
// Cards the showroom files under future vehicles although their model pages offer Build & Price.
const buildableFuture = ['corsair-hybrid/2027', 'nautilus/2027'];
export function fordShowroom(html: string, brand: FordBrand) {
  const cards = z.array(nameplate).min(1).parse(fordFlight(html).property('nameplates'));
  const models = new Map<
    string,
    {
      brand: FordBrand;
      key: string;
      year: number;
      name: string;
      showroomId: string;
      segment: string;
    }
  >();
  const excluded: { id: string; market: string[]; reason: string }[] = [];
  for (const card of cards) {
    const exclude = (reason: string) =>
      excluded.push({
        id: card.id,
        market: card.filters.find((filter) => filter.filterId === 'market')?.values ?? [],
        reason,
      });
    let { urlKey, year, segment } = card;
    if (!urlKey) {
      const page = /^https:\/\/[^/]+\/([^/]+)\/([^/]+)\/(\d{4})\/$/.exec(card.detailsLink ?? '');
      if (!page || !buildableFuture.includes(`${page[2]}/${page[3]}`)) {
        exclude('Future-only showroom entry; current offering is not established.');
        continue;
      }
      [, segment, urlKey, year] = page;
    } else if (segment === 'commercial-truck') {
      exclude('Commercial-only showroom entry outside the passenger-vehicle scope.');
      continue;
    } else if (card.vehicleStatus === 'eol') {
      exclude('End-of-life showroom entry; the manufacturer no longer offers a factory build.');
      continue;
    }
    const name = /^(\d{4}) (.+)$/.exec(card.name);
    if (!year || !segment || name?.[1] !== year)
      throw new Error('Ford showroom model/year mismatch.');
    const key = buildKeys[urlKey!] ?? urlKey!,
      id = `${key}/${year}`,
      previous = models.get(id);
    // Performance versions have their own card; the plain nameplate has the shortest name.
    if (previous && previous.name.length === name[2]!.length)
      throw new Error('Duplicate Ford retail model years.');
    if (!previous || name[2]!.length < previous.name.length)
      models.set(id, {
        brand,
        key,
        year: Number(year),
        name: name[2]!,
        showroomId: card.id,
        segment,
      });
  }
  return { models: [...models.values()], excluded };
}
const modelMetadata = z.object({
  id: z.string(),
  country: z.literal('CAN'),
  make: fordBrandSchema,
  model: z.string(),
  year: z.string(),
  catalogId: z.string(),
  urlKey: z.string(),
  urlKeyAliases: z.array(z.string()).default([]),
  segment: z.string(),
  electric: z.boolean(),
  active: z.literal(true),
});
const tag = z.object({ name: z.string(), key: z.string() });
const rawVariant = z.object({
  trimId: z.string(),
  variantName: z.string(),
  trimVariantWersCodes: z.array(z.string()).default([]),
  configTokenHash: z.string(),
  seriesWersCode: z.string(),
  tags: z.record(z.string(), tag).optional(),
});
const trimResponse = z.object({
  holderType: z.literal('TRIM_RESP'),
  configModelId: z.string(),
  year: z.string(),
  brand: fordBrandSchema,
  trimModels: z
    .array(
      z.object({
        name: z.string(),
        wersCodes: z.array(z.string()),
        configId: z.string(),
        catalogId: z.string(),
        year: z.string(),
        trimVariants: z.array(rawVariant).min(1),
      }),
    )
    .min(1),
});
const variant = z.strictObject({
  key: z.string(),
  configId: z.string(),
  catalogId: z.string(),
  trimId: z.string(),
  trimName: z.string(),
  variantName: z.string(),
  configHash: z.string(),
  seriesCodes: z.array(z.string()),
  variantCodes: z.array(z.string()),
  tags: z.record(z.string(), tag),
  excludedReason: z.string().nullable(),
});
export type FordVariant = z.infer<typeof variant>;
export const fordVariantKey = (configId: string, trimId: string, hash: string) =>
  `${configId}/${trimId}/${hash}`;
export function fordSelection(
  html: string,
  expected: { brand: FordBrand; key: string; year: number },
) {
  const data = fordFlight(html),
    metadata = modelMetadata.parse(data.property('configModel')),
    trims = trimResponse.parse(data.property('trimConfig'));
  if (
    metadata.make !== expected.brand ||
    Number(metadata.year) !== expected.year ||
    ![metadata.urlKey, ...metadata.urlKeyAliases].includes(expected.key) ||
    trims.brand !== expected.brand ||
    Number(trims.year) !== expected.year ||
    trims.configModelId !== metadata.id
  )
    throw new Error('Ford model-selection identity mismatch.');
  const variants = trims.trimModels.flatMap((trim) => {
    if (Number(trim.year) !== expected.year) throw new Error('Ford trim year mismatch.');
    return trim.trimVariants.map((entry) => ({
      key: fordVariantKey(trim.configId, entry.trimId, entry.configTokenHash),
      configId: trim.configId,
      catalogId: trim.catalogId,
      trimId: entry.trimId,
      trimName: trim.name,
      variantName: entry.variantName,
      configHash: entry.configTokenHash,
      seriesCodes: trim.wersCodes,
      variantCodes: entry.trimVariantWersCodes,
      tags: entry.tags ?? {},
      excludedReason: /^(?:E-Transit )?Cargo Van$/i.test(trim.name)
        ? 'Cargo-only van configuration; passenger vans are imported separately.'
        : null,
    }));
  });
  if (new Set(variants.map((variant) => variant.key)).size !== variants.length)
    throw new Error('Duplicate Ford selection variants.');
  return { metadata, variants };
}
export function fordBuildUrl(brand: FordBrand, key: string, year: number, variant: FordVariant) {
  return `${fordSelectionUrl(brand, key, year)}/build?${new URLSearchParams({ configId: variant.configId, config: variant.configHash, trimConfig: variant.configHash, complex: 'true', vehicleTrim: variant.trimId })}`;
}
const feature = z.object({
  featureCategory: z.string(),
  werscode: z.string(),
  description: z.string().optional(),
});
const rawBuild = z.object({
  configModelId: z.string(),
  catalogId: z.string(),
  year: z.string(),
  brand: fordBrandSchema,
  model: z.string(),
  trimId: z.string(),
  configHash: z.string(),
  keyFeatureMap: z.record(z.string(), feature),
  selectedWersCodes: z.array(z.string()),
  priceSummaryMap: z.object({ MSRP: z.record(z.string(), z.number()) }),
  modelBuildGroups: z.array(
    z.object({
      groupName: z.string(),
      modelBuildSubGroups: z.array(
        z.object({
          wersId: z.string(),
          name: z.string(),
          category: z.string().optional(),
          bpClass: z.string().optional(),
          featureStatus: z.string(),
          price: z.number().optional(),
        }),
      ),
    }),
  ),
});
const build = z.strictObject({
  configId: z.string(),
  catalogId: z.string(),
  brand: fordBrandSchema,
  year: z.number().int(),
  model: z.string(),
  trimId: z.string(),
  configHash: z.string(),
  features: z.record(z.string(), feature),
  selectedCodes: z.array(z.string()),
  prices: z.record(z.string(), z.number()),
  pricingAdjustments: z.array(
    z.strictObject({ code: z.string(), category: z.string(), price: z.number().nullable() }),
  ),
  powertrainOptions: z.array(
    z.strictObject({
      code: z.string(),
      name: z.string(),
      category: z.string(),
      status: z.string(),
      price: z.number().nullable(),
    }),
  ),
});
export type FordBuild = z.infer<typeof build>;
export function fordConfigurationCodes(selected: string[], features: FordBuild['features']) {
  return new Set(
    [...selected, ...Object.values(features).map((feature) => feature.werscode)].flatMap((code) => [
      code,
      ...code.split('_'),
    ]),
  );
}
export function fordBuild(
  html: string,
  expected: { brand: FordBrand; year: number },
  variant: FordVariant,
): FordBuild {
  const parsed = rawBuild.parse(fordFlight(html).property('initialConfig'));
  if (
    parsed.brand !== expected.brand ||
    Number(parsed.year) !== expected.year ||
    parsed.configModelId !== variant.configId ||
    parsed.catalogId !== variant.catalogId ||
    parsed.trimId !== variant.trimId ||
    parsed.configHash !== variant.configHash
  )
    throw new Error('Ford build identity mismatch.');
  const codes = fordConfigurationCodes(parsed.selectedWersCodes, parsed.keyFeatureMap);
  const missingCodes = [...variant.seriesCodes, ...variant.variantCodes].filter(
    (code) => !codes.has(code),
  );
  if (missingCodes.length)
    throw new Error(
      `Ford build changed the requested variant ${variant.key}: ${missingCodes.join(', ')}.`,
    );
  return {
    configId: parsed.configModelId,
    catalogId: parsed.catalogId,
    brand: parsed.brand,
    year: Number(parsed.year),
    model: parsed.model,
    trimId: parsed.trimId,
    configHash: parsed.configHash,
    features: parsed.keyFeatureMap,
    selectedCodes: parsed.selectedWersCodes,
    prices: parsed.priceSummaryMap.MSRP,
    pricingAdjustments: parsed.modelBuildGroups
      .flatMap((group) => group.modelBuildSubGroups)
      .filter(
        (option) =>
          ['DISCOUNT_PACK', 'COLOR', 'SECONDARY_COLOR', 'SEATING_COLOR'].includes(
            option.bpClass ?? '',
          ) && ['DEFAULT', 'SELECTED', 'INCLUDED', 'STANDARD'].includes(option.featureStatus),
      )
      .map((option) => ({
        code: option.wersId,
        category: option.bpClass!,
        price: option.price ?? null,
      })),
    powertrainOptions: parsed.modelBuildGroups
      .filter((group) => /powertrain/i.test(group.groupName))
      .flatMap((group) =>
        group.modelBuildSubGroups.map((option) => ({
          code: option.wersId,
          name: option.name,
          category: option.bpClass ?? option.category ?? '',
          status: option.featureStatus,
          price: option.price ?? null,
        })),
      ),
  };
}
const model = z.strictObject({
  brand: fordBrandSchema,
  key: z.string(),
  year: z.number().int().min(2020).max(2100),
  name: z.string(),
  showroomId: z.string(),
  segment: z.string(),
  electric: z.boolean(),
  selectionSource: receipt,
  variants: z.array(variant).min(1),
});
const record = z.strictObject({
  brand: fordBrandSchema,
  key: z.string(),
  year: z.number().int(),
  variantKey: z.string(),
  source: receipt,
  build,
});
export const fordSnapshotSchema = z.strictObject({
  schemaVersion: z.literal(1),
  retrievedAt: z.iso.datetime(),
  brands: z
    .array(
      z.strictObject({
        brand: fordBrandSchema,
        source: receipt,
        expectedModelKeys: z.array(z.string()).min(1),
        excludedShowroomEntries: z.array(
          z.strictObject({ id: z.string(), market: z.array(z.string()), reason: z.string() }),
        ),
      }),
    )
    .length(2),
  models: z.array(model).min(1),
  records: z.array(record).min(1),
});
export type FordSnapshot = z.infer<typeof fordSnapshotSchema>;
function reconcile(expected: string[], found: string[], label: string) {
  if (
    new Set(expected).size !== expected.length ||
    new Set(found).size !== found.length ||
    JSON.stringify([...expected].sort()) !== JSON.stringify([...found].sort())
  )
    throw new Error(`Incomplete or duplicate Ford/Lincoln ${label}.`);
}
export function validateFordSnapshot(input: unknown): FordSnapshot {
  const snapshot = fordSnapshotSchema.parse(input);
  reconcile(
    ['Ford', 'Lincoln'],
    snapshot.brands.map((brand) => brand.brand),
    'brands',
  );
  for (const brand of snapshot.brands) {
    if (brand.source.url !== `${fordShop(brand.brand)}/showroom/`)
      throw new Error('Ford showroom source mismatch.');
    reconcile(
      brand.expectedModelKeys,
      snapshot.models
        .filter((model) => model.brand === brand.brand)
        .map((model) => `${model.key}/${model.year}`),
      'model years',
    );
  }
  for (const model of snapshot.models) {
    if (model.selectionSource.url !== fordSelectionUrl(model.brand, model.key, model.year))
      throw new Error('Ford selection source mismatch.');
    const found = snapshot.records.filter(
      (record) =>
        record.brand === model.brand && record.key === model.key && record.year === model.year,
    );
    reconcile(
      model.variants
        .filter((variant) => variant.excludedReason === null)
        .map((variant) => variant.key),
      found.map((record) => record.variantKey),
      'configurations',
    );
    for (const variant of model.variants)
      if (variant.key !== fordVariantKey(variant.configId, variant.trimId, variant.configHash))
        throw new Error('Ford variant identity mismatch.');
  }
  for (const record of snapshot.records) {
    const model = snapshot.models.find(
        (model) =>
          model.brand === record.brand && model.key === record.key && model.year === record.year,
      ),
      variant = model?.variants.find((variant) => variant.key === record.variantKey);
    if (
      !variant ||
      variant.excludedReason !== null ||
      record.source.url !== fordBuildUrl(record.brand, record.key, record.year, variant)
    )
      throw new Error('Unreferenced Ford build.');
    if (
      record.build.brand !== record.brand ||
      record.build.year !== record.year ||
      record.build.configId !== variant.configId ||
      record.build.catalogId !== variant.catalogId ||
      record.build.trimId !== variant.trimId ||
      record.build.configHash !== variant.configHash
    )
      throw new Error('Ford snapshot build identity mismatch.');
    const codes = fordConfigurationCodes(record.build.selectedCodes, record.build.features);
    if ([...variant.seriesCodes, ...variant.variantCodes].some((code) => !codes.has(code)))
      throw new Error('Ford snapshot variant codes mismatch.');
  }
  return snapshot;
}

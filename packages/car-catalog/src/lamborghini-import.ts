import { z } from 'zod';

export const lamborghiniOrigin = 'https://configurator.lamborghini.com';
// The public Canadian configurator start page. Opening it in a browser makes the page request
// the Canadian build context below; the importer records that response rather than calling it.
export const lamborghiniIntroUrl = `${lamborghiniOrigin}/configurator/intro?loungeMode=false&lang=eng&country=ca`;
export const lamborghiniContextPath = '/rest/1/LIVE/lcc/default/ca/buildcountrycontext';
// Recorded without the query parameters the page adds at run time.
export const lamborghiniContextUrl = `${lamborghiniOrigin}${lamborghiniContextPath}?languageKey=eng`;
export const lamborghiniModelUrl = (groupKey: string, carlineKey: string) =>
  `${lamborghiniOrigin}/configurator/model/${groupKey}/${carlineKey}?loungeMode=false&lang=eng&country=ca`;
export const lamborghiniCanadaPartKey = 'GZCAZCA';
export const lamborghiniNotForSale =
  'The vehicle is not yet offered for sale and is therefore not subject to Directive 1999/94/EC.';

/** Reviewed model families. A family the Canadian context adds must be reviewed here first. */
export const lamborghiniReviewedGroups = {
  '32005-20111': { model: 'Urus', bodyStyle: 'SUV', fuel: 'Plug-in hybrid', nrcanModel: 'Urus SE' },
  '32006-20111': {
    model: 'Revuelto',
    bodyStyle: 'Not verified',
    fuel: 'Plug-in hybrid',
    nrcanModel: 'Revuelto',
  },
  '32007-20111': {
    model: 'Temerario',
    bodyStyle: 'Not verified',
    fuel: 'Plug-in hybrid',
    nrcanModel: 'Temerario',
  },
} as const;
type ReviewedGroup = keyof typeof lamborghiniReviewedGroups;
const reviewed = (key: string): key is ReviewedGroup =>
  Object.hasOwn(lamborghiniReviewedGroups, key);

const text = z.string().min(1).max(300);
export const lamborghiniReceiptSchema = z.strictObject({
  url: z.literal(lamborghiniContextUrl),
  method: z.literal('GET'),
  status: z.literal(200),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  capturedAt: z.iso.datetime(),
});
export type LamborghiniReceipt = z.infer<typeof lamborghiniReceiptSchema>;

const carlineSchema = z.strictObject({
  groupKey: z.string().regex(/^\d{5}-\d{5}$/),
  carlineKey: z.string().regex(/^MBV-\d{5}-20\d\d$/),
  name: text,
  trim: text,
  modelId: z.string().regex(/^\d{5}-[A-Z0-9_]{4,40}-20\d\d$/),
  modelCode: z.string().regex(/^[A-Z0-9]{4,10}$/),
  modelVersion: z.string().regex(/^\d{1,3}$/),
  modelExtensions: z.array(z.string().regex(/^[A-Z0-9]{3,12}$/)).max(10),
  modelYear: z.number().int().min(2020).max(2100),
  consumptionNote: z.string().max(1000).nullable(),
  notYetOffered: z.boolean(),
});
const snapshotSchema = z.strictObject({
  schemaVersion: z.literal(1),
  market: z.literal('CA'),
  retrievedAt: z.iso.datetime(),
  buildContext: lamborghiniReceiptSchema,
  dataModifiedAt: z.string().min(1).max(40),
  priceList: z.literal('Canada-CAD-retail'),
  carlines: z.array(carlineSchema).min(1).max(40),
  consumptionOnlyCarlines: z.array(z.string().regex(/^MBV-\d{5}-20\d\d$/)).max(40),
});
export type LamborghiniSnapshot = z.infer<typeof snapshotSchema>;

const node = z.looseObject({
  key: z.string(),
  type: z.string(),
  texts: z.record(z.string(), z.string()).optional(),
  properties: z.record(z.string(), z.unknown()).optional(),
  children: z.array(z.unknown()).optional(),
});
const contextSchema = z.looseObject({
  countryKey: z.literal('ca'),
  partKey: z.literal(lamborghiniCanadaPartKey),
  lastModifiedDate: z.string().min(1).max(40),
  carlineEmissions: z.record(z.string(), z.looseObject({ text: z.string() })),
  context: z.looseObject({
    priceSettings: z.array(z.looseObject({ key: z.string() })),
    modelHierarchy: z.array(node).min(1),
    globalDynamicFields: z.looseObject({
      complexValues: z.looseObject({
        buildCountries: z.array(
          z.looseObject({
            strings: z.looseObject({
              isoCodes: z.string(),
              partKey: z.string(),
              prices: z.string(),
            }),
          }),
        ),
      }),
    }),
  }),
});
const carlineProps = z.looseObject({
  modelId: z.string(),
  modelCode: z.string(),
  modelVersion: z.string(),
  modelYear: z.string().regex(/^20\d\d$/),
  modelExtensions: z.array(z.string()),
  modelShowOnlyInDealerMode: z.boolean(),
});

/**
 * Canadian carlines from the public build context. Each carline names its model year in an
 * explicit modelYear property, which must agree with its carline key and model id.
 */
export function lamborghiniCarlines(json: string) {
  if (json.length > 5_000_000) throw new Error('Lamborghini context exceeds reviewed size bound.');
  const d = contextSchema.parse(JSON.parse(json));
  const canada = d.context.globalDynamicFields.complexValues.buildCountries.filter(
    (b) => b.strings.isoCodes === 'ca',
  );
  if (
    canada.length !== 1 ||
    canada[0]!.strings.partKey !== lamborghiniCanadaPartKey ||
    canada[0]!.strings.prices !== 'Canada-CAD-retail' ||
    !d.context.priceSettings.some((p) => p.key === 'Canada-CAD-retail')
  )
    throw new Error('Lamborghini Canadian build country or price list changed; review it.');
  const carlines: Array<z.infer<typeof carlineSchema>> = [];
  const dealerOnly: string[] = [];
  for (const group of d.context.modelHierarchy) {
    if (group.type !== 'CARLINE_GROUP') throw new Error('Lamborghini model hierarchy changed.');
    if (!reviewed(group.key))
      throw new Error(
        `Lamborghini family ${group.key} (${group.texts?.name ?? 'unnamed'}) is new in the Canadian context; review it first.`,
      );
    const model = lamborghiniReviewedGroups[group.key].model;
    if (group.texts?.name !== model)
      throw new Error(`Lamborghini family ${group.key} is no longer named ${model}.`);
    for (const raw of group.children ?? []) {
      const c = node.parse(raw);
      if (c.type !== 'CARLINE') throw new Error('Lamborghini carline hierarchy changed.');
      const p = carlineProps.parse(c.properties);
      if (p.modelShowOnlyInDealerMode) {
        dealerOnly.push(c.key);
        continue;
      }
      if (!c.key.endsWith(`-${p.modelYear}`) || !p.modelId.endsWith(`-${p.modelYear}`))
        throw new Error(`Lamborghini ${c.key} model year does not agree with its identifiers.`);
      const name = text.parse((c.texts?.name ?? '').trim());
      if (!name.toUpperCase().startsWith(model.toUpperCase()))
        throw new Error(`Lamborghini carline name "${name}" does not name its model.`);
      const rest = name.slice(model.length).trim();
      const consumption = d.carlineEmissions[c.key]?.text.trim() ?? null;
      carlines.push({
        groupKey: group.key,
        carlineKey: c.key,
        name,
        trim: rest || model,
        modelId: p.modelId,
        modelCode: p.modelCode,
        modelVersion: p.modelVersion,
        modelExtensions: p.modelExtensions,
        modelYear: Number(p.modelYear),
        consumptionNote: consumption,
        notYetOffered: !!consumption?.includes(lamborghiniNotForSale),
      });
    }
  }
  if (dealerOnly.length)
    throw new Error(
      `Lamborghini dealer-only carlines appeared (${dealerOnly.join(', ')}); review.`,
    );
  if (new Set(carlines.map((c) => c.modelId)).size !== carlines.length)
    throw new Error('Lamborghini Canadian context repeats a model id.');
  const listed = new Set(carlines.map((c) => c.carlineKey));
  return {
    dataModifiedAt: d.lastModifiedDate,
    carlines,
    consumptionOnlyCarlines: Object.keys(d.carlineEmissions)
      .filter((k) => k.startsWith('MBV-') && !listed.has(k))
      .sort(),
  };
}

export function validateLamborghiniSnapshot(input: unknown) {
  const s = snapshotSchema.parse(input);
  for (const c of s.carlines) {
    if (!reviewed(c.groupKey)) throw new Error(`Lamborghini family ${c.groupKey} is not reviewed.`);
    if (!c.carlineKey.endsWith(`-${c.modelYear}`) || !c.modelId.endsWith(`-${c.modelYear}`))
      throw new Error(`Lamborghini ${c.carlineKey} model year does not reconcile.`);
    if (c.notYetOffered !== !!c.consumptionNote?.includes(lamborghiniNotForSale))
      throw new Error(`Lamborghini ${c.carlineKey} sale status does not reconcile.`);
  }
  if (new Set(s.carlines.map((c) => c.modelId)).size !== s.carlines.length)
    throw new Error('Lamborghini carline is duplicated.');
  if (s.retrievedAt !== s.buildContext.capturedAt)
    throw new Error('Lamborghini review date does not match its capture.');
  return s;
}

export function lamborghiniProfiles(s: LamborghiniSnapshot) {
  return s.carlines.map((c) => ({
    ...c,
    ...lamborghiniReviewedGroups[c.groupKey as ReviewedGroup],
  }));
}

export function lamborghiniNoRegression(previous: LamborghiniSnapshot, next: LamborghiniSnapshot) {
  if (Date.parse(next.retrievedAt) < Date.parse(previous.retrievedAt))
    throw new Error('Lamborghini refresh would replace newer evidence with older captures.');
  for (const p of previous.carlines) {
    if (next.carlines.some((n) => n.modelId === p.modelId)) continue;
    // A newer model year of the same carline replacing an older one is expected.
    if (
      next.carlines.some(
        (n) => n.carlineKey.slice(0, 9) === p.carlineKey.slice(0, 9) && n.modelYear > p.modelYear,
      )
    )
      continue;
    throw new Error(
      `Lamborghini refresh would lose carline ${p.carlineKey} (${p.name}); review before replacing.`,
    );
  }
}

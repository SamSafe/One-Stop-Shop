import { z } from 'zod';

export const ineosOrigin = 'https://ineosgrenadier.com';
export const ineosConfiguratorPageUrl = `${ineosOrigin}/en/ca/the-vehicle/vehicle-configurator`;
export const ineosProductsUrl = 'https://configurator.ineosgrenadier.net/products/products/CA';
export const ineosDictionaryUrl = `${ineosOrigin}/api/graphql/v1`;
// The public site's own anonymous HTML-dictionary query (no key, account or session).
export const ineosDictionaryQuery = {
  operationName: 'GetHtmlDictionary',
  variables: { language: 'en-CA' },
  query:
    'query GetHtmlDictionary($language: String!) {\n  search(\n    first: 50\n    where: {AND: [{name: "_templates", value: "7e2805a11d9a47249d0f240a99401e0c", operator: CONTAINS}, {name: "_path", value: "{CEB5C3E8-B9C4-45A6-AC5F-CDF4C2ECAB9B}", operator: EQ}, {name: "_language", value: $language, operator: EQ}]}\n  ) {\n    results {\n      ...HtmlDictionaryEntry\n      __typename\n    }\n    __typename\n  }\n}\n\nfragment HtmlDictionaryEntry on HtmlDictionaryEntry {\n  key {\n    value\n    __typename\n  }\n  content {\n    value\n    __typename\n  }\n  __typename\n}\n',
} as const;
export const ineosDisclaimerKey = 'Grenadier.Checkout.CarConfigurator.Landing.Disclaimer';

const text = z.string().min(1).max(500),
  code = z.string().regex(/^[A-Z0-9_]{1,10}$/),
  money = z.number().int().min(10000).max(10000000);

export const ineosReceiptSchema = z.strictObject({
  url: z.url().refine((value) => {
    const u = new URL(value);
    return (
      [ineosOrigin, 'https://configurator.ineosgrenadier.net'].includes(u.origin) &&
      !u.username &&
      !u.password
    );
  }),
  method: z.enum(['GET', 'POST']),
  status: z.number().int().min(100).max(599),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  capturedAt: z.iso.datetime(),
});
export type IneosReceipt = z.infer<typeof ineosReceiptSchema>;

const trimSchema = z.strictObject({
  alternativeId: code,
  trimCode: code,
  name: text,
  msrpCad: money,
});
const modelSchema = z.strictObject({
  productId: z.string().regex(/^G\d{2}[A-Z]$/),
  modelCode: z.string().regex(/^[A-Z]{1,3}-\d{2}$/),
  name: text,
  description: z.string().min(1).max(2000),
  modelYearCode: code,
  trims: z.array(trimSchema).min(1).max(20),
});
const snapshotSchema = z.strictObject({
  schemaVersion: z.literal(1),
  market: z.literal('CA'),
  currency: z.literal('CAD'),
  retrievedAt: z.iso.datetime(),
  configuratorPage: ineosReceiptSchema,
  productsFeed: ineosReceiptSchema,
  dictionary: ineosReceiptSchema,
  msrpBasis: z.string().min(1).max(1000),
  models: z.array(modelSchema).min(1).max(20),
});
export type IneosSnapshot = z.infer<typeof snapshotSchema>;

function only<T>(values: T[], name: string) {
  if (values.length !== 1) throw new Error(`INEOS ${name} is missing or ambiguous.`);
  return values[0]!;
}

const productSchema = z.looseObject({
  id: z.string(),
  modelCode: z.string(),
  isAuthorizedOnly: z.boolean(),
  pricing: z.strictObject({ currency: z.string(), wholeSalePrice: z.number() }),
  productAlternatives: z.array(
    z.looseObject({
      id: z.string(),
      config: z.array(z.string()),
      pricing: z.strictObject({ currency: z.string(), wholeSalePrice: z.number() }),
    }),
  ),
});

/** Canadian products and their price alternatives from the public configurator feed. */
export function ineosProducts(json: string) {
  if (json.length > 2_000_000) throw new Error('INEOS products feed exceeds reviewed size bound.');
  const products = z.array(productSchema).min(1).parse(JSON.parse(json));
  return products.map((p) => {
    if (p.isAuthorizedOnly) throw new Error(`INEOS product ${p.id} requires authorization.`);
    const prices = [p.pricing, ...p.productAlternatives.map((a) => a.pricing)];
    if (prices.some((price) => price.currency !== 'CAD'))
      throw new Error('INEOS Canadian feed price is not in CAD.');
    const option = (config: string[], name: string) =>
      only(
        config.filter((c) => c.startsWith(`${name}>`)),
        `${p.id} ${name}`,
      ).slice(name.length + 1);
    const alternatives = p.productAlternatives.map((a) => ({
      alternativeId: code.parse(a.id),
      trimCode: code.parse(option(a.config, 'Z_TRIM_LEVELS')),
      modelYearCode: code.parse(option(a.config, 'Z_MODEL_YEAR')),
      msrpCad: money.parse(a.pricing.wholeSalePrice),
    }));
    if (!alternatives.length) throw new Error(`INEOS product ${p.id} lists no versions.`);
    if (new Set(alternatives.map((a) => a.alternativeId)).size !== alternatives.length)
      throw new Error(`INEOS product ${p.id} repeats a version.`);
    if (new Set(alternatives.map((a) => a.modelYearCode)).size !== 1)
      throw new Error(`INEOS product ${p.id} mixes model-year codes.`);
    if (Math.min(...alternatives.map((a) => a.msrpCad)) !== p.pricing.wholeSalePrice)
      throw new Error(`INEOS product ${p.id} starting price does not reconcile with its versions.`);
    return {
      productId: p.id,
      modelCode: p.modelCode,
      modelYearCode: alternatives[0]!.modelYearCode,
      alternatives,
    };
  });
}

/** Names the configurator page publishes for a product and its trim-level codes. */
export function ineosDictionaryValue(html: string, key: string) {
  if (html.length > 5_000_000) throw new Error('INEOS page exceeds reviewed size bound.');
  const pattern = new RegExp(`"${key.replaceAll('.', '\\.')}":("(?:[^"\\\\]|\\\\.)*")`, 'g');
  const values = [...new Set([...html.matchAll(pattern)].map((m) => JSON.parse(m[1]!) as string))];
  return text.parse(only(values, key).trim());
}
export const ineosModelName = (html: string, productId: string) =>
  ineosDictionaryValue(html, `Grenadier.Checkout.CarConfigurator.Model.Name.${productId}`);
export const ineosModelDescription = (html: string, productId: string) =>
  ineosDictionaryValue(html, `Grenadier.Checkout.CarConfigurator.Model.Description.${productId}`);
export const ineosTrimName = (html: string, productId: string, trimCode: string) =>
  ineosDictionaryValue(
    html,
    `Grenadier.Checkout.CarConfigurator.Option.Name.${productId}.Z_TRIM_LEVELS.${trimCode}`,
  );

export function ineosText(input: string) {
  const entities: Record<string, string> = {
    amp: '&',
    nbsp: ' ',
    quot: '"',
    apos: "'",
    rsquo: '’',
    lsquo: '‘',
    dagger: '†',
    sect: '§',
    lt: '<',
    gt: '>',
  };
  return input
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, key: string) => {
      if (!key.startsWith('#')) return entities[key.toLowerCase()] ?? entity;
      const n = key[1]?.toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : entity;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/** The configurator's own statement of what its † prices are. */
export function ineosMsrpBasis(json: string) {
  const entries = z
    .strictObject({
      data: z.strictObject({
        search: z.looseObject({
          results: z.array(
            z.looseObject({
              key: z.looseObject({ value: z.string() }),
              content: z.looseObject({ value: z.string() }),
            }),
          ),
        }),
      }),
    })
    .parse(JSON.parse(json)).data.search.results;
  const content = ineosText(
    only(
      entries.filter((e) => e.key.value === ineosDisclaimerKey),
      ineosDisclaimerKey,
    ).content.value,
  );
  const match =
    /† The price shown is the Manufacturer’s Suggested Retail Price \(MSRP\)\.[^†§]*?install\./.exec(
      content,
    );
  if (!match || !/MSRP listed excludes destination fee/.test(match[0]))
    throw new Error('INEOS MSRP basis changed; review whether feed prices are still base MSRP.');
  return match[0];
}

export function validateIneosSnapshot(input: unknown) {
  const s = snapshotSchema.parse(input);
  const expect = (r: IneosReceipt, url: string, method: IneosReceipt['method']) => {
    if (r.status !== 200 || r.url !== url || r.method !== method)
      throw new Error('INEOS required source HTTP/URL/method changed.');
  };
  expect(s.configuratorPage, ineosConfiguratorPageUrl, 'GET');
  expect(s.productsFeed, ineosProductsUrl, 'GET');
  expect(s.dictionary, ineosDictionaryUrl, 'POST');
  if (!/MSRP listed excludes destination fee/.test(s.msrpBasis))
    throw new Error('INEOS MSRP basis no longer excludes destination.');
  if (new Set(s.models.map((m) => m.productId)).size !== s.models.length)
    throw new Error('INEOS product is duplicated.');
  for (const m of s.models)
    if (new Set(m.trims.map((t) => t.alternativeId)).size !== m.trims.length)
      throw new Error(`INEOS ${m.productId} version is duplicated.`);
  const times = [s.configuratorPage, s.productsFeed, s.dictionary].map((r) => r.capturedAt).sort();
  if (
    s.retrievedAt !== times.at(-1) ||
    Date.parse(times.at(-1)!) - Date.parse(times[0]!) > 86400000
  )
    throw new Error('INEOS source capture window/review date does not reconcile.');
  return s;
}

export function ineosProfiles(s: IneosSnapshot) {
  return s.models.flatMap((m) =>
    m.trims.map((t) => ({
      productId: m.productId,
      modelCode: m.modelCode,
      model: m.name,
      description: m.description,
      modelYearCode: m.modelYearCode,
      alternativeId: t.alternativeId,
      trimCode: t.trimCode,
      trim: t.name,
      msrpCad: t.msrpCad,
    })),
  );
}

export function ineosNoRegression(previous: IneosSnapshot, next: IneosSnapshot) {
  if (Date.parse(next.retrievedAt) < Date.parse(previous.retrievedAt))
    throw new Error('INEOS refresh would replace newer evidence with older captures.');
  const now = ineosProfiles(next);
  if (
    ineosProfiles(previous).some(
      (p) => !now.some((n) => n.productId === p.productId && n.alternativeId === p.alternativeId),
    )
  )
    throw new Error(
      'INEOS refresh would lose a listed version; reconcile remaining new offerings before replacement.',
    );
}

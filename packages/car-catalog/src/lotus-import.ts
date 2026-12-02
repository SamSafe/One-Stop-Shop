import { z } from 'zod';

export const lotusSiteOrigin = 'https://www.lotuscars.com';
export const lotusConfiguratorOrigin = 'https://configurator.prd.configurator.eu.lotuscars.com';
export const lotusProductsUrl = `${lotusConfiguratorOrigin}/products/products/CA`;
export const lotusPricingUrl = (productId: string, versionCode: string) =>
  `${lotusConfiguratorOrigin}/ruler/pricing/${productId}/CA/${versionCode}`;
// The Canadian Eletre lineup page repeats the configurator's "From … CAD" prices under footnote (1).
export const lotusPriceNotePageUrl = `${lotusSiteOrigin}/en-CA/eletre/models`;
export const lotusMarketCode = 'MHP_CA_MARKET';

/** Reviewed per-product facts. A product the Canadian feed adds must be reviewed here first. */
export const lotusReviewedProducts = {
  ELETRE: { model: 'Eletre', bodyStyle: 'SUV', fuel: 'Electric' },
  EMEYA: { model: 'Emeya', bodyStyle: 'Not verified', fuel: 'Electric' },
  EMIRA: { model: 'Emira', bodyStyle: 'Not verified', fuel: 'Gasoline' },
} as const;
type ReviewedProduct = keyof typeof lotusReviewedProducts;
const reviewed = (id: string): id is ReviewedProduct => Object.hasOwn(lotusReviewedProducts, id);

const text = z.string().min(1).max(200),
  product = z.string().regex(/^[A-Z]{3,12}$/),
  versionCode = z.string().regex(/^MHP_[A-Z0-9_]{3,40}$/),
  money = z.number().int().min(10000).max(10000000);

export const lotusReceiptSchema = z.strictObject({
  url: z.url().refine((value) => {
    const u = new URL(value);
    return (
      [lotusSiteOrigin, lotusConfiguratorOrigin].includes(u.origin) && !u.username && !u.password
    );
  }),
  method: z.literal('GET'),
  status: z.number().int().min(100).max(599),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  capturedAt: z.iso.datetime(),
});
export type LotusReceipt = z.infer<typeof lotusReceiptSchema>;

const versionSchema = z.strictObject({
  productId: product,
  versionCode,
  filterId: z.string().regex(/^\d{1,6}$/),
  listedName: text,
  trim: text,
  pricing: lotusReceiptSchema,
  fromPriceCad: money.nullable(),
});
const snapshotSchema = z.strictObject({
  schemaVersion: z.literal(1),
  market: z.literal('CA'),
  currency: z.literal('CAD'),
  retrievedAt: z.iso.datetime(),
  productsFeed: lotusReceiptSchema,
  priceNotePage: lotusReceiptSchema,
  priceFootnote: z.string().min(1).max(1000),
  versions: z.array(versionSchema).min(1).max(60),
  unlistedProducts: z.array(product).max(20),
});
export type LotusSnapshot = z.infer<typeof snapshotSchema>;

const feedSchema = z
  .array(
    z.looseObject({
      id: product,
      modelCode: z.string(),
      productAlternatives: z.array(
        z.looseObject({
          id: z.string(),
          config: z.array(z.string()),
          meta: z.looseObject({ filterName: z.string(), filterId: z.string() }).optional(),
        }),
      ),
    }),
  )
  .min(1);

/**
 * Canadian configurator versions. A version is a product alternative tagged for the Canadian market
 * with one MHP version code and a published name; products with none are reported as unlisted.
 */
export function lotusVersions(json: string) {
  if (json.length > 2_000_000) throw new Error('Lotus products feed exceeds reviewed size bound.');
  const products = feedSchema.parse(JSON.parse(json));
  const versions: Array<{
    productId: ReviewedProduct;
    versionCode: string;
    filterId: string;
    listedName: string;
    trim: string;
  }> = [];
  const unlisted: string[] = [];
  for (const p of products) {
    if (p.modelCode !== p.id) throw new Error(`Lotus product ${p.id} model code changed.`);
    const listed = p.productAlternatives.filter((a) => a.meta?.filterName);
    if (!listed.length) {
      if (p.productAlternatives.some((a) => a.config.includes(lotusMarketCode)))
        throw new Error(`Lotus product ${p.id} is Canadian-tagged but unnamed; review it.`);
      unlisted.push(p.id);
      continue;
    }
    if (!reviewed(p.id))
      throw new Error(`Lotus product ${p.id} is new in the Canadian feed; review it first.`);
    const model = lotusReviewedProducts[p.id].model;
    for (const a of listed) {
      if (a.id !== p.id) throw new Error(`Lotus ${p.id} alternative id changed.`);
      if (!a.config.includes(lotusMarketCode))
        throw new Error(`Lotus ${p.id} version is not tagged for the Canadian market.`);
      const codes = a.config.filter((c) => c.startsWith('MHP_') && c !== lotusMarketCode);
      if (codes.length !== 1)
        throw new Error(`Lotus ${p.id} version code is missing or ambiguous.`);
      const listedName = text.parse(a.meta!.filterName.trim());
      if (!listedName.toUpperCase().startsWith(model.toUpperCase()))
        throw new Error(`Lotus ${p.id} version name "${listedName}" does not name its model.`);
      const rest = listedName.slice(model.length).trim();
      versions.push({
        productId: p.id,
        versionCode: versionCode.parse(codes[0]),
        filterId: a.meta!.filterId,
        listedName,
        trim: rest || model,
      });
    }
  }
  if (new Set(versions.map((v) => v.versionCode)).size !== versions.length)
    throw new Error('Lotus Canadian feed repeats a version code.');
  return { versions, unlisted };
}

/** The configurator's "From" price for one version, or null when the endpoint publishes none. */
export function lotusFromPrice(status: number, body: string) {
  if (status !== 200 || !body.trim()) return null;
  const p = z
    .strictObject({
      currency: z.string(),
      wholeSalePrice: z.number(),
      retailPrice: z.number(),
      transferPrice: z.number(),
    })
    .parse(JSON.parse(body));
  if (p.currency !== 'CAD') throw new Error('Lotus Canadian price is not in CAD.');
  if (p.wholeSalePrice !== p.retailPrice || p.transferPrice !== p.retailPrice)
    throw new Error('Lotus price fields diverge; review which one the configurator shows.');
  return money.parse(p.retailPrice);
}

function plain(input: string) {
  return input
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Footnote (1) of the Canadian Eletre lineup page and the "From … CAD" prices it qualifies. */
export function lotusPriceNote(html: string) {
  if (html.length > 5_000_000) throw new Error('Lotus page exceeds reviewed size bound.');
  const strings = [...html.matchAll(/"value":("(?:[^"\\]|\\.)*")/g)].map(
    (m) => JSON.parse(m[1]!) as string,
  );
  const notes = [
    ...new Set(
      strings
        .map(plain)
        .map(
          (s) =>
            /\(1\) (Lotus Cars reserves the right to revise prices.*?)(?= \(\d\) |$)/.exec(s)?.[1],
        )
        .filter((s): s is string => !!s)
        .map((s) => s.trim()),
    ),
  ];
  if (notes.length !== 1) throw new Error('Lotus price footnote (1) is missing or ambiguous.');
  const footnote = notes[0]!;
  if (/MSRP|suggested retail|destination|freight|PDI|pre-delivery|delivery charge/i.test(footnote))
    throw new Error(
      'Lotus price footnote now describes the price basis; review whether "From" prices are base MSRP.',
    );
  const prices = strings
    .map(plain)
    .map((s) => /^From ([\d,]+) CAD ?\(1\)$/.exec(s)?.[1])
    .filter((s): s is string => !!s)
    .map((s) => Number(s.replaceAll(',', '')));
  if (!prices.length) throw new Error('Lotus lineup page no longer shows a "From … CAD" price.');
  return { footnote, prices: [...new Set(prices)].sort((a, b) => a - b) };
}

export function validateLotusSnapshot(input: unknown) {
  const s = snapshotSchema.parse(input);
  const expect = (r: LotusReceipt, url: string) => {
    if (r.status !== 200 || r.url !== url)
      throw new Error('Lotus required source HTTP/URL changed.');
  };
  expect(s.productsFeed, lotusProductsUrl);
  expect(s.priceNotePage, lotusPriceNotePageUrl);
  for (const v of s.versions) {
    if (!reviewed(v.productId)) throw new Error(`Lotus product ${v.productId} is not reviewed.`);
    if (v.pricing.url !== lotusPricingUrl(v.productId, v.versionCode))
      throw new Error(`Lotus ${v.versionCode} pricing URL does not match its version.`);
    if ((v.fromPriceCad !== null) !== (v.pricing.status === 200))
      throw new Error(`Lotus ${v.versionCode} price does not reconcile with its response.`);
  }
  if (new Set(s.versions.map((v) => v.versionCode)).size !== s.versions.length)
    throw new Error('Lotus version is duplicated.');
  if (/MSRP|destination|freight/i.test(s.priceFootnote))
    throw new Error('Lotus price footnote changed; review the price basis.');
  const times = [s.productsFeed, s.priceNotePage, ...s.versions.map((v) => v.pricing)]
    .map((r) => r.capturedAt)
    .sort();
  if (
    s.retrievedAt !== times.at(-1) ||
    Date.parse(times.at(-1)!) - Date.parse(times[0]!) > 86400000
  )
    throw new Error('Lotus source capture window/review date does not reconcile.');
  return s;
}

export function lotusProfiles(s: LotusSnapshot) {
  return s.versions.map((v) => ({
    ...v,
    ...lotusReviewedProducts[v.productId as ReviewedProduct],
  }));
}

/** The Eletre lineup page and the configurator must show the same Eletre "From" prices. */
export function lotusReconcileLineup(lineupPrices: number[], s: Pick<LotusSnapshot, 'versions'>) {
  const eletre = [
    ...new Set(s.versions.filter((v) => v.productId === 'ELETRE').map((v) => v.fromPriceCad)),
  ];
  if (eletre.includes(null) || eletre.sort().join() !== [...lineupPrices].sort().join())
    throw new Error('Lotus Eletre lineup and configurator prices do not reconcile.');
}

export function lotusNoRegression(previous: LotusSnapshot, next: LotusSnapshot) {
  if (Date.parse(next.retrievedAt) < Date.parse(previous.retrievedAt))
    throw new Error('Lotus refresh would replace newer evidence with older captures.');
  for (const p of previous.versions) {
    const n = next.versions.find((v) => v.versionCode === p.versionCode);
    if (!n)
      throw new Error(
        'Lotus refresh would lose a listed version; reconcile remaining new offerings before replacement.',
      );
    if (p.fromPriceCad !== null && n.fromPriceCad === null)
      throw new Error(`Lotus refresh would lose the ${p.versionCode} price; retry or review.`);
  }
}

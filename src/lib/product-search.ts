import { formatPackageSize } from './calc';
import type { Product, RoastGroup } from './types';

/**
 * Product search used by every product picker.
 *
 * Every word in the query has to match, in any order:
 * - a number ("10", "12.5") matches the bag size as the roaster sees it
 *   ("10 oz", "5 lb", "340 g") or a number in the product name
 * - a number with a unit ("10oz", "10 oz", "340g") matches that size only
 * - a word matches the start of any word in the product name, its roast
 *   group or its packaging, so "dan" finds "Danche"
 * Accents and case are ignored. "Danche 10" finds Danche in the 10 oz size
 * and nothing else.
 */

const UNITS: Record<string, 'oz' | 'lb' | 'g' | 'kg'> = {
  oz: 'oz', ounce: 'oz', ounces: 'oz',
  lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
  g: 'g', gram: 'g', grams: 'g',
  kg: 'kg', kilo: 'kg', kilos: 'kg'
};

const GRAMS = { oz: 28.349523125, lb: 453.59237, g: 1, kg: 1000 };

type Token = { kind: 'number'; value: number; unit?: keyof typeof GRAMS } | { kind: 'word'; value: string };

function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Words of a text, with numbers split from letters: "10oz" → ["10", "oz"]. */
function words(text: string): string[] {
  return fold(text).match(/\d+(?:\.\d+)?|[a-z]+/g) ?? [];
}

export function parseQuery(query: string): Token[] {
  const parts = words(query);
  const tokens: Token[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (/^\d/.test(part)) {
      const unit = UNITS[parts[i + 1] ?? ''];
      if (unit) i++;
      tokens.push({ kind: 'number', value: Number(part), unit });
    } else {
      tokens.push({ kind: 'word', value: part });
    }
  }
  return tokens;
}

function close(a: number, b: number, tolerance: number): boolean {
  return Math.abs(a - b) <= tolerance;
}

function sizeMatches(lbs: number, token: Extract<Token, { kind: 'number' }>, shown: number[]): boolean {
  if (token.unit) {
    const inUnit = (lbs * GRAMS.lb) / GRAMS[token.unit];
    const tolerance = token.unit === 'g' ? 1 : token.unit === 'oz' ? 0.06 : 0.01;
    return close(inUnit, token.value, tolerance);
  }
  // "340" finds a bag shown as "340.2 g"; "10" never finds "10.9 oz".
  return shown.some((n) => close(n, token.value, 0.001) || (Number.isInteger(token.value) && Math.round(n) === token.value));
}

export interface SearchableProduct {
  product: Product;
  /** Name words, then group and packaging words. */
  words: string[];
  nameNumbers: number[];
  /** Numbers in the size label the roaster sees, e.g. [10] for "10 oz". */
  shownSize: number[];
}

export function indexProducts(products: Product[], groups: RoastGroup[], units: 'lbs' | 'kg'): SearchableProduct[] {
  const groupLabel = new Map(groups.map((g) => [g.id, g.label]));
  return products.map((product) => {
    const nameWords = words(product.name);
    const extra = words(`${groupLabel.get(product.group_id) ?? ''} ${product.packaging_label ?? ''}`);
    return {
      product,
      words: [...nameWords, ...extra].filter((w) => !/^\d/.test(w)),
      nameNumbers: nameWords.filter((w) => /^\d/.test(w)).map(Number),
      shownSize: words(formatPackageSize(product.lbs, units)).filter((w) => /^\d/.test(w)).map(Number)
    };
  });
}

export function matches(entry: SearchableProduct, tokens: Token[]): boolean {
  return tokens.every((token) => {
    if (token.kind === 'number') {
      if (sizeMatches(entry.product.lbs, token, entry.shownSize)) return true;
      // A bare number can also be part of the name ("Blend 47").
      return !token.unit && entry.nameNumbers.includes(token.value);
    }
    // A lone unit word ("oz") matches products shown in that unit.
    const unit = UNITS[token.value];
    if (unit && entry.shownSize.length) {
      const shownUnit = words(formatPackageSize(entry.product.lbs, 'lbs')).concat(words(formatPackageSize(entry.product.lbs, 'kg')));
      if (shownUnit.includes(unit)) return true;
    }
    return entry.words.some((w) => w.startsWith(token.value));
  });
}

/** Products matching the query, sorted by name then size. */
export function searchProducts(
  products: Product[],
  groups: RoastGroup[],
  query: string,
  units: 'lbs' | 'kg'
): Product[] {
  const tokens = parseQuery(query);
  return indexProducts(products, groups, units)
    .filter((entry) => tokens.length === 0 || matches(entry, tokens))
    .map((entry) => entry.product)
    .sort((a, b) => a.name.localeCompare(b.name) || a.lbs - b.lbs);
}

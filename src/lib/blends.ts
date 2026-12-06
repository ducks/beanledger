import { MAX_BLEND_COMPONENTS, type BlendMethod, type Component, type RoastGroup } from './types';

const COMPONENT_ID = /^[A-Za-z0-9_.:-]{1,64}$/;

/** The blend method that actually applies. Single origins and older rows
 *  without the column behave as pre-roast. */
export function blendMethodOf(group: Pick<RoastGroup, 'type' | 'blend_method'>): BlendMethod {
  return group.type === 'blend' && group.blend_method === 'post' ? 'post' : 'pre';
}

export function isPostRoast(group: Pick<RoastGroup, 'type' | 'blend_method'>): boolean {
  return blendMethodOf(group) === 'post';
}

/** Sum of component percentages, rounded so 33.3 + 33.3 + 33.4 reads as 100. */
export function componentTotal(components: Pick<Component, 'pct'>[]): number {
  return Math.round(components.reduce((sum, c) => sum + (Number(c.pct) || 0), 0) * 1000) / 1000;
}

export class BlendError extends Error {}

/**
 * Check and clean a blend's component list. Throws BlendError with a message
 * the roaster can act on. `newId` supplies ids for components that arrive
 * without a usable one, so leftovers keep pointing at the same component
 * across edits.
 */
export function normalizeComponents(
  input: unknown,
  method: BlendMethod,
  newId: () => string
): Component[] {
  if (input === undefined || input === null) input = [];
  if (!Array.isArray(input)) throw new BlendError('components must be a list');
  if (input.length > MAX_BLEND_COMPONENTS) {
    throw new BlendError(`A blend can have at most ${MAX_BLEND_COMPONENTS} components`);
  }
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const out: Component[] = input.map((raw, index) => {
    const row = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const label = `Component ${index + 1}`;
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    if (!name) throw new BlendError(`${label} needs a coffee name`);
    if (name.length > 120) throw new BlendError(`${label} name must be at most 120 characters`);
    const key = name.toLowerCase();
    if (seenNames.has(key)) throw new BlendError(`${name} is listed twice`);
    seenNames.add(key);

    const pct = toNumber(row.pct);
    if (pct === null || pct <= 0 || pct > 100) throw new BlendError(`${name} needs a blend % above 0 and up to 100`);

    let loss: number | null = null;
    if (method === 'post') {
      loss = toNumber(row.loss_pct);
      if (loss !== null && (loss < 0 || loss > 50)) throw new BlendError(`${name} roast loss must be between 0 and 50%`);
    }

    let id = typeof row.id === 'string' && COMPONENT_ID.test(row.id) ? row.id : newId();
    if (seenIds.has(id)) id = newId();
    seenIds.add(id);

    return method === 'post' ? { id, name, pct, loss_pct: loss } : { id, name, pct };
  });

  if (method === 'post' && out.length === 0) {
    throw new BlendError('A post-roast blend needs at least one component');
  }
  if (out.length > 0) {
    const total = componentTotal(out);
    if (Math.abs(total - 100) > 0.01) {
      throw new BlendError(`Blend percentages must add up to 100% (now ${total}%)`);
    }
  }
  return out;
}

function toNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

/** Stored ids never contain control characters (see storedId), so this
 *  separator can't collide with a real group id. */
const KEY_SEP = '\u001f';

/**
 * Leftovers travel as a flat map. A group's own leftover (for a post-roast
 * blend: blended, ready to bag) is keyed by the group id. A post-roast
 * component's roasted leftover is keyed by group id and component id joined
 * with a control character, so the key splits back cleanly.
 */
export function leftoverKey(groupId: string, componentId?: string | null): string {
  return componentId ? `${groupId}${KEY_SEP}${componentId}` : groupId;
}

export function splitLeftoverKey(key: string): { group_id: string; component_id: string } {
  const at = key.indexOf(KEY_SEP);
  return at < 0
    ? { group_id: key, component_id: '' }
    : { group_id: key.slice(0, at), component_id: key.slice(at + 1) };
}

/** The component leftovers for one group, keyed by component id. */
export function componentLeftovers(groupId: string, leftovers: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  const prefix = `${groupId}${KEY_SEP}`;
  for (const [key, lbs] of Object.entries(leftovers)) {
    if (key.startsWith(prefix)) out[key.slice(prefix.length)] = lbs;
  }
  return out;
}

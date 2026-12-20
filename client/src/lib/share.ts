import type { ShareLinkPayload } from './types';

/**
 * Where a decoded share payload should take the user.
 *
 * A payload is either a catalogue view (filters plus the page you were on) or a
 * generated-world request (seed and grid size for the generator).
 */
export function shareTarget(payload: ShareLinkPayload): string {
  if (payload.world) {
    const params = new URLSearchParams({ seed: payload.world.seed });
    if (payload.world.width !== undefined) params.set('width', String(payload.world.width));
    if (payload.world.height !== undefined) params.set('height', String(payload.world.height));
    return `/generator?${params.toString()}`;
  }

  const next = new URLSearchParams();
  if (payload.entityId) next.set('entity', payload.entityId);
  if (payload.category) next.set('category', payload.category);
  if (payload.q) next.set('q', payload.q);
  if (payload.page !== undefined && payload.page > 1) next.set('page', String(payload.page));
  const query = next.toString();
  return query ? `/catalog?${query}` : '/catalog';
}

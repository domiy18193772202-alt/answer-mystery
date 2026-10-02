import type { WorldDraft } from './contracts';

// Gate14A inherits these six frozen worlds. Draft status alone does not unlock them.
const FROZEN_WORLD_SLUGS = new Set([
  'three-kingdoms',
  'shanhai',
  'journey-west',
  'greek-myth',
  'honor-of-kings',
  'afterlight',
]);
export function isEditableStudioWorld(world: Pick<WorldDraft, 'id' | 'slug' | 'status'>): boolean {
  return (
    world.status === 'draft' &&
    !FROZEN_WORLD_SLUGS.has(world.slug) &&
    !FROZEN_WORLD_SLUGS.has(world.id.replace(/^world[.:]/, ''))
  );
}

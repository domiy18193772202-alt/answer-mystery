import type { RuntimeWorld } from './published-client';

/** Hero worlds are a direct bounded projection of the current published catalog. */
export function selectHeroWorlds(worlds: readonly RuntimeWorld[]): readonly RuntimeWorld[] {
  return worlds.filter((world) => world.available).slice(0, 4);
}

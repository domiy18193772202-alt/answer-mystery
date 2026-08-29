import type { CharacterProfile, GenderPreference } from '@answer-mystery/domain';
import type { CharacterMatch } from './types';

/** Ranking is already complete. This selector never computes or changes a score. */
export function selectPreferredCharacter(
  ranking: readonly CharacterMatch[],
  profiles: readonly Pick<
    CharacterProfile,
    'characterId' | 'genderPresentation' | 'genderPreferenceEligibility'
  >[],
  preference: GenderPreference = 'unrestricted',
  mode: 'enabled' | 'notApplicable' = 'enabled',
  minimumCandidates = 6,
) {
  if (!ranking.length) throw new Error('EMPTY_RAW_RANKING');
  if (!['unrestricted', 'preferMale', 'preferFemale'].includes(preference))
    throw new Error('INVALID_GENDER_PREFERENCE');
  const diagnostics: string[] = [];
  let selected = ranking[0];
  if (preference !== 'unrestricted' && mode === 'notApplicable')
    diagnostics.push('GENDER_PREFERENCE_NOT_APPLICABLE');
  if (preference !== 'unrestricted' && mode === 'enabled') {
    const expected = preference === 'preferMale' ? 'male' : 'female';
    const eligibleIds = new Set(
      profiles
        .filter(
          (p) =>
            p.genderPresentation === expected && p.genderPreferenceEligibility.includes(preference),
        )
        .map((p) => p.characterId),
    );
    const candidates = ranking.filter((match) => eligibleIds.has(match.characterId));
    if (candidates.length < minimumCandidates)
      diagnostics.push('PREFERRED_GENDER_POOL_BELOW_MINIMUM');
    if (candidates.length) selected = candidates[0];
    else diagnostics.push('PREFERRED_GENDER_UNAVAILABLE_FALLBACK_TO_RAW_TOP');
  }
  return {
    preference,
    selected,
    selectedRawRank: ranking.indexOf(selected) + 1,
    rawRanking: ranking,
    diagnostics,
  };
}

import type { GenderPreference, WorldExperienceSpec } from './world-experience';

export type CharacterSourceLens =
  | 'historical'
  | 'romance-literature'
  | 'mythological'
  | 'religious-literary'
  | 'official-game-lore'
  | 'original-fiction'
  | 'mixed-with-notes';
export interface AssetSourceMetadata {
  readonly sourceUrl: string | null;
  readonly sourceReference: string;
  readonly sourceOwner: string;
  readonly assetName: string;
  readonly usageScope: string;
  readonly retrievedAt: string;
  readonly versionOrDate: string;
  readonly notes: string;
  readonly assetMode:
    'original-generated' | 'public-domain-reference' | 'official-fan-creation-guideline';
  readonly reviewStatus: 'pending-human-review' | 'source-verified' | 'draft-art-slot';
  readonly commercialUseApproved: boolean;
}

export interface CharacterArtDirection {
  readonly version: 1;
  readonly pose: string;
  readonly silhouette: string;
  readonly bodyShape: string;
  readonly costumeMass: string;
  readonly signatureProps: readonly string[];
  readonly backgroundSymbols: readonly string[];
  readonly lighting: string;
  readonly cameraAngle: string;
  readonly composition: string;
  readonly negativeSpace: string;
  readonly mobileCrop: string;
  readonly shareCardCrop: string;
  readonly revealMotion: string;
  readonly forbiddenSimilarityTo: readonly string[];
  readonly status: 'DRAFT_ART_SLOT' | 'ART_READY_FOR_REVIEW';
}

export interface CharacterProfile {
  readonly schemaVersion: 1;
  readonly characterId: string;
  readonly worldId: string;
  readonly displayName: string;
  readonly aliases: readonly string[];
  readonly resultTitle: string;
  readonly identityLine: string;
  readonly faction: string;
  readonly speciesOrType: string;
  readonly genderPresentation: 'male' | 'female' | 'neutral' | 'notApplicable' | 'unknown';
  readonly genderPreferenceEligibility: readonly ('preferMale' | 'preferFemale')[];
  readonly sourceLens: CharacterSourceLens;
  readonly sourceNotes: readonly {
    readonly reference: string;
    readonly url: string | null;
    readonly note: string;
  }[];
  readonly biographySummary: string;
  readonly representativeEvents: readonly {
    readonly title: string;
    readonly description: string;
    readonly sourceReference: string;
  }[];
  readonly traits: readonly string[];
  readonly strengths: readonly string[];
  readonly blindSpots: readonly string[];
  readonly values: readonly string[];
  readonly relationships: readonly string[];
  readonly keywords: readonly string[];
  readonly traitDimensions: Readonly<Record<string, readonly string[]>>;
  readonly freeResultSummary: string;
  readonly premiumHooks: readonly string[];
  readonly visualDirection: CharacterArtDirection;
  readonly assetRefs: readonly string[];
  readonly vectorVersion: string;
}

export interface ResultEvidence {
  readonly dimensionId: string;
  readonly label: string;
  readonly userValue: number;
  readonly characterValue: number;
  readonly difference: number;
  readonly trait: string;
  readonly questionId: string;
  readonly questionPrompt: string;
  readonly answerLabel: string;
  readonly explanation: string;
}

export interface ResultExperienceSnapshot {
  readonly schemaVersion: 1;
  readonly characterProfile: CharacterProfile;
  readonly worldExperience: WorldExperienceSpec;
  readonly preference: GenderPreference;
  readonly selectedPrimaryCharacterId: string;
  readonly selectedRawRank: number;
  readonly preferenceDiagnostics: readonly string[];
  readonly rawTopMatches: readonly {
    readonly characterId: string;
    readonly distance: number;
    readonly similarity: number;
  }[];
  readonly matchEvidence: readonly ResultEvidence[];
  readonly contrastEvidence: readonly ResultEvidence[];
  readonly vectorComparison: readonly {
    readonly dimensionId: string;
    readonly label: string;
    readonly userValue: number;
    readonly characterValue: number;
  }[];
  readonly relatedCharacters: readonly {
    readonly characterId: string;
    readonly displayName: string;
    readonly identityLine: string;
    readonly similarity: number;
    readonly portraitAsset: string | null;
    readonly keywords: readonly string[];
  }[];
}

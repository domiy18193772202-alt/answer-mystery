import type { LocalReviewFixture } from '../contracts';

// Release builds retain the adapter shape for one shared client factory, but must
// not package local-review content or its unapproved character-asset references.
export const LOCAL_REVIEW_FIXTURES = [] as const satisfies readonly LocalReviewFixture[];

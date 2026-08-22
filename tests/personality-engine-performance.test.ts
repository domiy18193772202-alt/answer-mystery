import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { simulateModel } from '../packages/personality-engine/src/index';
import { THREE_KINGDOMS_ENGINE_TEST_FIXTURE } from '../packages/personality-engine/fixtures/three-kingdoms';

describe('Personality Engine performance observation', () => {
  it('records a deterministic 10K-sample simulator run without setting a benchmark gate', () => {
    const startedAt = performance.now();
    const result = simulateModel({
      model: THREE_KINGDOMS_ENGINE_TEST_FIXTURE,
      sampleCount: 10_000,
      seed: 20260822,
      strategy: 'balanced-random',
    });
    const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;

    console.info(`SIMULATION_10K_DURATION_MS=${durationMs}`);
    expect(result.sampleCount).toBe(10_000);
    expect(Object.values(result.characterHitCounts).reduce((sum, count) => sum + count, 0)).toBe(
      10_000,
    );
  });
});

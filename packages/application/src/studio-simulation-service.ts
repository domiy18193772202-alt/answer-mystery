import type { StudioPersistence } from '@answer-mystery/domain/studio-authoring';
import {
  simulateModel,
  type SimulationInput,
  type SimulationResult,
} from '@answer-mystery/personality-engine';
import { StudioApplicationError } from './studio-errors';
import { engineModelFromGraph, testGraphFromSnapshot } from './studio-graph';
import { simulateWorldExperience, type WorldSimulationResult } from './world-experience-simulator';

export interface StudioSimulationResult extends SimulationResult {
  readonly testId: string;
  readonly worldExperience?: WorldSimulationResult;
  readonly durationMs: number;
  readonly realBehaviorDataStatus: '暂无真实行为数据';
}

export class StudioSimulationService {
  constructor(private readonly persistence: StudioPersistence) {}

  async simulate(
    testId: string,
    input: Pick<SimulationInput, 'sampleCount' | 'seed' | 'strategy'>,
  ): Promise<StudioSimulationResult> {
    const graph = testGraphFromSnapshot(await this.persistence.readSnapshot(), testId);
    if (!graph) throw new StudioApplicationError('NOT_FOUND', '找不到这个测试。');
    const startedAt = performance.now();
    const worldExperience = graph.test.experience
      ? simulateWorldExperience(graph, input)
      : undefined;
    const result =
      worldExperience ?? simulateModel({ model: engineModelFromGraph(graph), ...input });
    return {
      ...result,
      testId,
      ...(worldExperience ? { worldExperience } : {}),
      durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
      realBehaviorDataStatus: '暂无真实行为数据',
    };
  }
}

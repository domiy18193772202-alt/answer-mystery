import { commandPermission, isEditableStudioWorld } from '@answer-mystery/domain/studio-authoring';
import { authorizeStudio } from './studio-permission';
import {
  sanitizeAuditText,
  sanitizeAuditValue,
  StudioRepositoryError,
  type AuditAction,
  type AuditLogRecord,
  type StudioActor,
  type StudioAuthoringSnapshot,
  type StudioPersistence,
} from '@answer-mystery/domain/studio-authoring';
import type { StudioCommandInput } from '@answer-mystery/schemas';
import { isSafeAssetUrl } from './asset-url-security';
import { StudioApplicationError } from './studio-errors';
import { testGraphFromSnapshot } from './studio-graph';

export interface StudioAuthoringDependencies {
  readonly persistence: StudioPersistence;
  readonly now?: () => string;
  readonly createId?: () => string;
}

function publicId(prefix: string, createId: () => string): string {
  return `${prefix}:${createId().replaceAll('-', '')}`;
}

function conflict(entity: string): never {
  throw new StudioApplicationError(
    'EDIT_CONFLICT',
    `${entity}已被其他编辑更新。你的输入仍保留，请刷新版本后重试。`,
  );
}

function notFound(entity: string): never {
  throw new StudioApplicationError('NOT_FOUND', `找不到${entity}。`);
}

export class StudioAuthoringService {
  private readonly now: () => string;
  private readonly createId: () => string;

  constructor(private readonly dependencies: StudioAuthoringDependencies) {
    this.now = dependencies.now ?? (() => new Date().toISOString());
    this.createId = dependencies.createId ?? (() => crypto.randomUUID());
  }

  async snapshot(): Promise<StudioAuthoringSnapshot> {
    return this.dependencies.persistence.readSnapshot();
  }

  async execute(actor: StudioActor, command: StudioCommandInput): Promise<unknown> {
    try {
      return await this.dependencies.persistence.unitOfWork.run(async (repositories) => {
        await authorizeStudio(repositories, actor, commandPermission(command.action));
        const snapshot = await repositories.readSnapshot();
        const now = this.now();
        const appendAudit = async (
          action: AuditAction,
          entityType: string,
          entityId: string,
          before: unknown,
          after: unknown,
          reason: string,
        ) =>
          repositories.appendAudit({
            id: this.createId(),
            actorId: actor.id,
            roleSnapshot: actor.role,
            requestId: actor.requestId ?? crypto.randomUUID(),
            action,
            entityType,
            entityId,
            before: sanitizeAuditValue(before),
            after: sanitizeAuditValue(after),
            reason: sanitizeAuditText(reason),
            createdAt: now,
          } satisfies AuditLogRecord);
        const touch = async (testId: string) => repositories.touchTest(testId, now);

        switch (command.action) {
          case 'createWorld': {
            const value = {
              id: publicId('world', this.createId),
              ...command.value,
              createdAt: now,
              updatedAt: now,
              revision: 1,
            } as const;
            const created = await repositories.createWorld(value);
            await appendAudit(
              'CREATE_WORLD',
              'World',
              created.id,
              null,
              created,
              'Create Studio world.',
            );
            return created;
          }
          case 'updateWorld': {
            const before =
              snapshot.worlds.find((world) => world.id === command.id) ?? notFound('世界');
            if (
              !isEditableStudioWorld(before) ||
              !isEditableStudioWorld({ ...before, ...command.value })
            )
              throw new StudioApplicationError('VALIDATION_FAILED', '仅可编辑非冻结的草稿世界。');
            const updated = await repositories.updateWorld(
              {
                ...before,
                ...command.value,
                updatedAt: now,
                revision: command.expectedRevision + 1,
              },
              command.expectedRevision,
            );
            if (!updated) return conflict('世界');
            await repositories.touchTestsForWorld(updated.id, now);
            await appendAudit(
              'UPDATE_WORLD',
              'World',
              updated.id,
              before,
              updated,
              'Update Studio world.',
            );
            return updated;
          }
          case 'createTest': {
            if (!snapshot.worlds.some((world) => world.id === command.value.worldId))
              notFound('所属世界');
            const value = {
              id: publicId('test', this.createId),
              ...command.value,
              status: 'draft' as const,
              createdAt: now,
              updatedAt: now,
              revision: 1,
            } as const;
            const created = await repositories.createTest(value);
            await repositories.upsertTestDimensionWeights(
              snapshot.globalDimensions.map((dimension) => ({
                testId: created.id,
                dimensionId: dimension.id,
                weight: 1,
                createdAt: now,
                updatedAt: now,
              })),
            );
            await appendAudit(
              'CREATE_TEST',
              'Test',
              created.id,
              null,
              created,
              'Create Studio test.',
            );
            return created;
          }
          case 'updateTest': {
            const before =
              snapshot.tests.find((test) => test.id === command.id) ?? notFound('测试');
            const updated = await repositories.updateTest(
              {
                ...before,
                ...command.value,
                worldId: before.worldId,
                status: before.status,
                updatedAt: now,
                revision: command.expectedRevision + 1,
              },
              command.expectedRevision,
            );
            if (!updated) return conflict('测试');
            const configuredDimensionIds = new Set(
              snapshot.testDimensionWeights
                .filter((weight) => weight.testId === updated.id)
                .map((weight) => weight.dimensionId),
            );
            const missingDimensionWeights = [
              ...snapshot.globalDimensions.map((dimension) => ({
                dimensionId: dimension.id,
                weight: 1,
              })),
              ...snapshot.localDimensions
                .filter((dimension) => dimension.testId === updated.id)
                .map((dimension) => ({
                  dimensionId: dimension.id,
                  weight: dimension.modelWeight,
                })),
            ]
              .filter((dimension) => !configuredDimensionIds.has(dimension.dimensionId))
              .map((dimension) => ({
                testId: updated.id,
                ...dimension,
                createdAt: now,
                updatedAt: now,
              }));
            await repositories.upsertTestDimensionWeights(missingDimensionWeights);
            await appendAudit(
              'UPDATE_TEST',
              'Test',
              updated.id,
              before,
              updated,
              'Update Studio test.',
            );
            return updated;
          }
          case 'duplicateTest': {
            const graph = testGraphFromSnapshot(snapshot, command.id) ?? notFound('测试');
            if (graph.test.revision !== command.expectedRevision) conflict('测试');
            const newTestId = publicId('test', this.createId);
            const created = await repositories.createTest({
              ...graph.test,
              id: newTestId,
              slug: command.newSlug,
              name: command.newName,
              status: 'draft',
              createdAt: now,
              updatedAt: now,
              revision: 1,
            });
            const localIdMap = new Map<string, string>();
            for (const local of graph.localDimensions) {
              const id = publicId('dimension', this.createId);
              localIdMap.set(local.id, id);
              await repositories.createLocalDimension({
                ...local,
                id,
                testId: newTestId,
                stableKey: `${local.stableKey}-copy-${id.slice(-6)}`,
                createdAt: now,
                updatedAt: now,
                revision: 1,
              });
            }
            const optionIdMap = new Map<string, string>();
            for (const question of graph.questions) {
              const questionId = publicId('question', this.createId);
              await repositories.createQuestion({
                ...question,
                id: questionId,
                testId: newTestId,
                stableKey: `${question.stableKey}-copy-${questionId.slice(-6)}`,
                createdAt: now,
                updatedAt: now,
                revision: 1,
              });
              for (const option of question.options) {
                const optionId = publicId('option', this.createId);
                optionIdMap.set(option.id, optionId);
                await repositories.createOption({
                  ...option,
                  id: optionId,
                  questionId,
                  stableKey: `${option.stableKey}-copy-${optionId.slice(-6)}`,
                  createdAt: now,
                  updatedAt: now,
                  revision: 1,
                });
              }
            }
            for (const [oldOptionId, newOptionId] of optionIdMap) {
              const weights = graph.optionWeights
                .filter((weight) => weight.optionId === oldOptionId)
                .map((weight) => ({
                  optionId: newOptionId,
                  dimensionId: localIdMap.get(weight.dimensionId) ?? weight.dimensionId,
                  weight: weight.weight,
                  createdAt: now,
                  updatedAt: now,
                }));
              await repositories.replaceOptionWeights(newOptionId, 1, weights, now);
            }
            await repositories.upsertTestDimensionWeights(
              graph.dimensionWeights.map((dimension) => ({
                ...dimension,
                testId: newTestId,
                dimensionId: localIdMap.get(dimension.dimensionId) ?? dimension.dimensionId,
                createdAt: now,
                updatedAt: now,
              })),
            );
            for (const character of graph.characters) {
              await repositories.linkCharacterToTest({
                testId: newTestId,
                characterId: character.id,
                sortOrder: character.sortOrder,
              });
              await repositories.replaceCharacterVectors(
                character.id,
                newTestId,
                character.revision,
                character.vectors.map((vector) => ({ ...vector, updatedAt: now })),
                character.localVectors.map((vector) => ({
                  ...vector,
                  testId: newTestId,
                  dimensionId: localIdMap.get(vector.dimensionId) ?? vector.dimensionId,
                  updatedAt: now,
                })),
                now,
              );
            }
            if (graph.commercial) {
              await repositories.upsertCommercialConfig(
                {
                  ...graph.commercial,
                  testId: newTestId,
                  createdAt: now,
                  updatedAt: now,
                  revision: 1,
                },
                0,
              );
            }
            await appendAudit(
              'DUPLICATE_TEST',
              'Test',
              newTestId,
              graph.test,
              created,
              'Duplicate draft test without published versions.',
            );
            return created;
          }
          case 'createQuestion': {
            if (!snapshot.tests.some((test) => test.id === command.testId)) notFound('测试');
            const created = await repositories.createQuestion({
              id: publicId('question', this.createId),
              testId: command.testId,
              ...command.value,
              createdAt: now,
              updatedAt: now,
              revision: 1,
            });
            await touch(command.testId);
            await appendAudit(
              'CREATE_QUESTION',
              'Question',
              created.id,
              null,
              created,
              'Create Studio question.',
            );
            return created;
          }
          case 'updateQuestion': {
            const before =
              snapshot.questions.find((question) => question.id === command.id) ?? notFound('题目');
            const updated = await repositories.updateQuestion(
              {
                ...before,
                ...command.value,
                updatedAt: now,
                revision: command.expectedRevision + 1,
              },
              command.expectedRevision,
            );
            if (!updated) return conflict('题目');
            await touch(before.testId);
            await appendAudit(
              'UPDATE_QUESTION',
              'Question',
              updated.id,
              before,
              updated,
              'Update Studio question.',
            );
            return updated;
          }
          case 'duplicateQuestion': {
            const before =
              snapshot.questions.find((question) => question.id === command.id) ?? notFound('题目');
            if (before.revision !== command.expectedRevision) conflict('题目');
            const options = snapshot.options.filter((option) => option.questionId === before.id);
            const id = publicId('question', this.createId);
            const created = await repositories.createQuestion({
              ...before,
              id,
              stableKey: `${before.stableKey}-copy-${id.slice(-6)}`,
              sortOrder:
                Math.max(
                  -1,
                  ...snapshot.questions
                    .filter((q) => q.testId === before.testId)
                    .map((q) => q.sortOrder),
                ) + 1,
              createdAt: now,
              updatedAt: now,
              revision: 1,
            });
            for (const option of options) {
              const optionId = publicId('option', this.createId);
              await repositories.createOption({
                ...option,
                id: optionId,
                questionId: id,
                stableKey: `${option.stableKey}-copy-${optionId.slice(-6)}`,
                createdAt: now,
                updatedAt: now,
                revision: 1,
              });
              await repositories.replaceOptionWeights(
                optionId,
                1,
                snapshot.optionWeights
                  .filter((weight) => weight.optionId === option.id)
                  .map((weight) => ({ ...weight, optionId, createdAt: now, updatedAt: now })),
                now,
              );
            }
            await touch(before.testId);
            await appendAudit(
              'DUPLICATE_QUESTION',
              'Question',
              id,
              before,
              created,
              'Duplicate draft question with fresh stable IDs.',
            );
            return created;
          }
          case 'deleteQuestion': {
            const before =
              snapshot.questions.find((question) => question.id === command.id) ?? notFound('题目');
            const deleted = await repositories.deleteQuestion(command.id, command.expectedRevision);
            if (!deleted) return conflict('题目');
            await touch(before.testId);
            await appendAudit(
              'DELETE_QUESTION',
              'Question',
              command.id,
              before,
              null,
              command.reason,
            );
            return deleted;
          }
          case 'reorderQuestions': {
            const current = snapshot.questions.filter(
              (question) => question.testId === command.testId,
            );
            if (
              current.length !== command.orderedQuestionIds.length ||
              command.orderedQuestionIds.some(
                (id) => !current.some((question) => question.id === id),
              )
            ) {
              throw new StudioApplicationError(
                'VALIDATION_FAILED',
                '题目顺序必须包含当前测试的全部题目。',
              );
            }
            for (const [index, question] of current.entries()) {
              const temporary = await repositories.updateQuestion(
                {
                  ...question,
                  sortOrder: 100_000 - index,
                  updatedAt: now,
                  revision: question.revision + 1,
                },
                question.revision,
              );
              if (!temporary) conflict('题目顺序');
            }
            for (const [sortOrder, id] of command.orderedQuestionIds.entries()) {
              const before = current.find((question) => question.id === id) ?? notFound('题目');
              const updated = await repositories.updateQuestion(
                { ...before, sortOrder, updatedAt: now, revision: before.revision + 2 },
                before.revision + 1,
              );
              if (!updated) conflict('题目顺序');
            }
            await touch(command.testId);
            await appendAudit(
              'REORDER_QUESTIONS',
              'Test',
              command.testId,
              current.map((question) => question.id),
              command.orderedQuestionIds,
              'Reorder Studio questions.',
            );
            return command.orderedQuestionIds;
          }
          case 'createOption': {
            const question =
              snapshot.questions.find((candidate) => candidate.id === command.questionId) ??
              notFound('题目');
            const created = await repositories.createOption({
              id: publicId('option', this.createId),
              questionId: command.questionId,
              ...command.value,
              createdAt: now,
              updatedAt: now,
              revision: 1,
            });
            await touch(question.testId);
            await appendAudit(
              'CREATE_OPTION',
              'Option',
              created.id,
              null,
              created,
              'Create Studio option.',
            );
            return created;
          }
          case 'updateOption': {
            const before =
              snapshot.options.find((option) => option.id === command.id) ?? notFound('选项');
            const question =
              snapshot.questions.find((candidate) => candidate.id === before.questionId) ??
              notFound('题目');
            const updated = await repositories.updateOption(
              {
                ...before,
                ...command.value,
                updatedAt: now,
                revision: command.expectedRevision + 1,
              },
              command.expectedRevision,
            );
            if (!updated) return conflict('选项');
            await touch(question.testId);
            await appendAudit(
              'UPDATE_OPTION',
              'Option',
              updated.id,
              before,
              updated,
              'Update Studio option.',
            );
            return updated;
          }
          case 'deleteOption': {
            const before =
              snapshot.options.find((option) => option.id === command.id) ?? notFound('选项');
            const question =
              snapshot.questions.find((candidate) => candidate.id === before.questionId) ??
              notFound('题目');
            const deleted = await repositories.deleteOption(command.id, command.expectedRevision);
            if (!deleted) return conflict('选项');
            await touch(question.testId);
            await appendAudit('DELETE_OPTION', 'Option', command.id, before, null, command.reason);
            return deleted;
          }
          case 'replaceOptionWeights': {
            const before =
              snapshot.options.find((option) => option.id === command.optionId) ?? notFound('选项');
            const question =
              snapshot.questions.find((candidate) => candidate.id === before.questionId) ??
              notFound('题目');
            const localDimensions = snapshot.localDimensions.filter(
              (dimension) => dimension.testId === question.testId,
            );
            const dimensionId = (value: string) =>
              localDimensions.find((dimension) => dimension.stableKey === value)?.id ?? value;
            const ids = command.weights.map((weight) => dimensionId(weight.dimensionId));
            if (new Set(ids).size !== ids.length) {
              throw new StudioApplicationError(
                'VALIDATION_FAILED',
                '同一选项不能重复配置同一维度。',
              );
            }
            const updated = await repositories.replaceOptionWeights(
              command.optionId,
              command.expectedRevision,
              command.weights.map((weight) => ({
                optionId: command.optionId,
                dimensionId: dimensionId(weight.dimensionId),
                weight: weight.weight,
                createdAt: now,
                updatedAt: now,
              })),
              now,
            );
            if (!updated) return conflict('选项权重');
            await touch(question.testId);
            await appendAudit(
              'UPDATE_OPTION_WEIGHT',
              'Option',
              command.optionId,
              snapshot.optionWeights.filter((weight) => weight.optionId === command.optionId),
              command.weights,
              'Replace option dimension weights.',
            );
            return updated;
          }
          case 'createLocalDimension': {
            const created = await repositories.createLocalDimension({
              id: publicId('dimension', this.createId),
              testId: command.testId,
              ...command.value,
              createdAt: now,
              updatedAt: now,
              revision: 1,
            });
            await repositories.upsertTestDimensionWeights([
              {
                testId: command.testId,
                dimensionId: created.id,
                weight: created.modelWeight,
                createdAt: now,
                updatedAt: now,
              },
            ]);
            await touch(command.testId);
            return created;
          }
          case 'createCharacter': {
            const test =
              snapshot.tests.find((candidate) => candidate.id === command.testId) ??
              notFound('测试');
            if (command.value.worldId !== test.worldId) {
              throw new StudioApplicationError('VALIDATION_FAILED', '角色与测试必须属于同一世界。');
            }
            const character = await repositories.createCharacter({
              id: publicId('character', this.createId),
              ...command.value,
              createdAt: now,
              updatedAt: now,
              revision: 1,
            });
            const sortOrder = snapshot.testCharacters.filter(
              (link) => link.testId === command.testId,
            ).length;
            await repositories.linkCharacterToTest({
              testId: command.testId,
              characterId: character.id,
              sortOrder,
            });
            await touch(command.testId);
            await appendAudit(
              'CREATE_CHARACTER',
              'Character',
              character.id,
              null,
              character,
              'Create Studio character.',
            );
            return character;
          }
          case 'updateCharacter': {
            const before =
              snapshot.characters.find((character) => character.id === command.id) ??
              notFound('角色');
            const updated = await repositories.updateCharacter(
              {
                ...before,
                ...command.value,
                worldId: before.worldId,
                updatedAt: now,
                revision: command.expectedRevision + 1,
              },
              command.expectedRevision,
            );
            if (!updated) return conflict('角色');
            await repositories.touchTestsForCharacter(before.id, now);
            await appendAudit(
              'UPDATE_CHARACTER',
              'Character',
              updated.id,
              before,
              updated,
              'Update Studio character.',
            );
            return updated;
          }
          case 'replaceCharacterVectors': {
            const character =
              snapshot.characters.find((candidate) => candidate.id === command.characterId) ??
              notFound('角色');
            const test =
              snapshot.tests.find((candidate) => candidate.id === command.testId) ??
              notFound('测试');
            if (
              character.worldId !== test.worldId ||
              !snapshot.testCharacters.some(
                (link) =>
                  link.testId === command.testId && link.characterId === command.characterId,
              )
            ) {
              throw new StudioApplicationError(
                'VALIDATION_FAILED',
                '角色必须与测试同属一个世界并已关联，才能写入向量。',
              );
            }
            const localDimensions = snapshot.localDimensions.filter(
              (dimension) => dimension.testId === command.testId,
            );
            const resolveLocal = (value: string) => {
              const dimension = localDimensions.find(
                (candidate) => candidate.stableKey === value || candidate.id === value,
              );
              if (!dimension) {
                throw new StudioApplicationError(
                  'VALIDATION_FAILED',
                  `局部维度 ${value} 不属于当前测试。`,
                );
              }
              return dimension.id;
            };
            const updated = await repositories.replaceCharacterVectors(
              command.characterId,
              command.testId,
              command.expectedRevision,
              command.globalVectors.map((vector) => ({
                characterId: command.characterId,
                dimensionId: vector.dimensionId as (typeof snapshot.globalDimensions)[number]['id'],
                value: vector.value,
                updatedAt: now,
              })),
              command.localVectors.map((vector) => ({
                characterId: command.characterId,
                testId: command.testId,
                dimensionId: resolveLocal(vector.dimensionId),
                value: vector.value,
                updatedAt: now,
              })),
              now,
            );
            if (!updated) return conflict('角色向量');
            await repositories.touchTestsForCharacter(command.characterId, now);
            await appendAudit(
              'UPDATE_CHARACTER_VECTOR',
              'Character',
              command.characterId,
              {
                global: snapshot.characterVectors.filter(
                  (vector) => vector.characterId === character.id,
                ),
                local: snapshot.localCharacterVectors.filter(
                  (vector) =>
                    vector.characterId === character.id && vector.testId === command.testId,
                ),
              },
              { global: command.globalVectors, local: command.localVectors },
              'Replace character vectors.',
            );
            return updated;
          }
          case 'upsertResultTemplate': {
            const before = snapshot.resultTemplates.find(
              (template) =>
                template.characterId === command.characterId && template.locale === command.locale,
            );
            if (before && before.revision !== command.expectedRevision) conflict('结果模板');
            if (!before && command.expectedRevision !== 0) conflict('结果模板');
            const value = {
              id: before?.id ?? publicId('result-template', this.createId),
              characterId: command.characterId,
              locale: command.locale,
              ...command.value,
              createdAt: before?.createdAt ?? now,
              updatedAt: now,
              revision: command.expectedRevision + 1,
            } as const;
            const updated = await repositories.upsertResultTemplate(
              value,
              command.expectedRevision,
            );
            if (!updated) return conflict('结果模板');
            await repositories.touchTestsForCharacter(command.characterId, now);
            await appendAudit(
              'UPDATE_RESULT_TEMPLATE',
              'ResultTemplate',
              updated.id,
              before ?? null,
              updated,
              'Update structured result template.',
            );
            return updated;
          }
          case 'upsertCommercialConfig': {
            const before = snapshot.commercialConfigs.find(
              (config) => config.testId === command.testId,
            );
            if (before && before.revision !== command.expectedRevision) conflict('商业展示配置');
            if (!before && command.expectedRevision !== 0) conflict('商业展示配置');
            const value = {
              testId: command.testId,
              ...command.value,
              createdAt: before?.createdAt ?? now,
              updatedAt: now,
              revision: command.expectedRevision + 1,
            } as const;
            const updated = await repositories.upsertCommercialConfig(
              value,
              command.expectedRevision,
            );
            if (!updated) return conflict('商业展示配置');
            await touch(command.testId);
            await appendAudit(
              'UPDATE_COMMERCIAL_CONFIG',
              'Test',
              command.testId,
              before ?? null,
              updated,
              'Update commercial display configuration only; no payment state.',
            );
            return updated;
          }
          case 'createAsset': {
            if (!isSafeAssetUrl(command.value.url)) {
              throw new StudioApplicationError(
                'VALIDATION_FAILED',
                '素材 URL 仅允许 /assets/、http 或 https。',
              );
            }
            const created = await repositories.createAsset({
              id: publicId('asset', this.createId),
              ...command.value,
              createdAt: now,
              updatedAt: now,
              revision: 1,
            });
            await appendAudit(
              'CREATE_ASSET',
              'Asset',
              created.id,
              null,
              created,
              'Create asset metadata without remote fetch.',
            );
            return created;
          }
          default:
            throw new StudioApplicationError(
              'VALIDATION_FAILED',
              `命令 ${command.action} 必须由专用服务处理。`,
            );
        }
      });
    } catch (error) {
      if (error instanceof StudioApplicationError) throw error;
      if (error instanceof StudioRepositoryError) {
        throw new StudioApplicationError(
          error.code === 'CONFLICT'
            ? 'EDIT_CONFLICT'
            : error.code === 'NOT_FOUND'
              ? 'NOT_FOUND'
              : 'PERSISTENCE_UNAVAILABLE',
          error.code === 'CONFLICT'
            ? '保存与其他编辑冲突，你的输入仍保留。'
            : '保存服务暂时不可用。',
        );
      }
      throw error;
    }
  }
}

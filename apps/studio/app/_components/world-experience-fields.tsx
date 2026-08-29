'use client';

import { useState } from 'react';
import type { CharacterDraft, TestDraft } from '@answer-mystery/domain';
import { characterProfileSchema, worldExperienceSchema } from '@answer-mystery/schemas';
import { FormField } from './studio-ui';
import { useStudioLive } from './studio-live-context';

export function WorldExperienceEditor({ test }: { test: TestDraft }) {
  const { command } = useStudioLive();
  const [source, setSource] = useState(
    JSON.stringify(
      test.experience ?? {
        schemaVersion: 1,
        worldId: test.worldId,
        thesis: '',
        acts: [],
        questionCount: 18,
        questionTypeMix: { 'single-choice': 10, binary: 3, ranking: 3, allocation: 2 },
        localDimensions: [],
        scenarioGrammar: [],
        shareCardLanguage: '',
        genderPreferenceMode: 'enabled',
        minPreferredGenderCandidates: 6,
        initialBranchState: {},
        reveal: {
          version: 1,
          id: 'new-reveal',
          motif: 'scroll',
          opening: '',
          phases: [],
          durationMs: 5000,
          accent: '#bda16c',
          secondary: '#e5d2a4',
          background: '#171510',
        },
        contentVersion: 'v1',
      },
      null,
      2,
    ),
  );
  const [error, setError] = useState('');
  const save = async () => {
    try {
      const experience = worldExperienceSchema.parse(JSON.parse(source));
      await command({
        action: 'updateTest',
        id: test.id,
        expectedRevision: test.revision,
        value: {
          slug: test.slug,
          name: test.name,
          subtitle: test.subtitle,
          description: test.description,
          testType: test.testType,
          estimatedMinutes: test.estimatedMinutes,
          coverAsset: test.coverAsset,
          heroAsset: test.heroAsset,
          locale: test.locale,
          algorithmVersion: 'answer-mystery-weighted-rms-v1',
          experience,
        },
      });
      setError('');
    } catch (error) {
      setError(error instanceof Error ? error.message : '世界规格无效');
    }
  };
  return (
    <section className="versioned-content-editor">
      <h3>World Experience Editor</h3>
      <p>
        世界命题、三幕、实际题量与题型、局部维度、显式性别偏好和六阶段 Reveal 均进入不可变发布快照。
      </p>
      <FormField
        label="版本化世界规格"
        hint="数组顺序有含义；三幕须连续覆盖题序，题型数量须等于实际题量。"
      >
        <textarea
          aria-label="版本化世界规格"
          rows={22}
          spellCheck={false}
          value={source}
          onChange={(event) => setSource(event.target.value)}
        />
      </FormField>
      {error ? (
        <p role="alert" className="validation-error">
          {error}
        </p>
      ) : null}
      <button type="button" className="studio-button" onClick={() => void save()}>
        验证并保存世界规格
      </button>
    </section>
  );
}

export function CharacterProfileEditor({ character }: { character: CharacterDraft }) {
  const { command } = useStudioLive();
  const [source, setSource] = useState(
    JSON.stringify(
      character.profile ?? {
        schemaVersion: 1,
        characterId: character.id,
        worldId: character.worldId,
        displayName: character.name,
        aliases: [],
        resultTitle: character.shortTitle,
        identityLine: '',
        faction: '',
        speciesOrType: '',
        genderPresentation: 'unknown',
        genderPreferenceEligibility: [],
        sourceLens: 'original-fiction',
        sourceNotes: [{ reference: '', url: null, note: '' }],
        biographySummary: '',
        representativeEvents: [
          { title: '', description: '', sourceReference: '' },
          { title: '', description: '', sourceReference: '' },
        ],
        traits: [],
        strengths: [],
        blindSpots: [],
        values: [],
        relationships: [],
        keywords: [],
        traitDimensions: {},
        freeResultSummary: '',
        premiumHooks: [],
        visualDirection: {
          version: 1,
          pose: '',
          silhouette: '',
          bodyShape: '',
          costumeMass: '',
          signatureProps: [],
          backgroundSymbols: [],
          lighting: '',
          cameraAngle: '',
          composition: '',
          negativeSpace: '',
          mobileCrop: '',
          shareCardCrop: '',
          revealMotion: '',
          forbiddenSimilarityTo: [],
          status: 'DRAFT_ART_SLOT',
        },
        assetRefs: [],
        vectorVersion: 'v1',
      },
      null,
      2,
    ),
  );
  const [portrait, setPortrait] = useState(character.portraitAsset ?? '');
  const [share, setShare] = useState(character.shareAsset ?? '');
  const [error, setError] = useState('');
  const save = async () => {
    try {
      const profile = characterProfileSchema.parse(JSON.parse(source));
      await command({
        action: 'updateCharacter',
        id: character.id,
        expectedRevision: character.revision,
        value: {
          stableKey: character.stableKey,
          name: profile.displayName,
          shortTitle: profile.resultTitle,
          summary: character.summary,
          keywords: profile.keywords,
          freeExplanation: profile.freeResultSummary,
          portraitAsset: portrait || null,
          shareAsset: share || null,
          status: character.status,
          profile,
        },
      });
      setError('');
    } catch (error) {
      setError(error instanceof Error ? error.message : '人物资料无效');
    }
  };
  return (
    <section className="versioned-content-editor">
      <h3>Character Biography + Art Direction</h3>
      <p>
        完整编辑人物身份、出处、事迹、优势、盲点、价值观、性别呈现、证据维度映射、姿态、镜头、裁切、光线及资产槽。人格标签是编辑解释，不冒充史实。
      </p>
      <FormField label="人物档案与独立视觉方向">
        <textarea
          aria-label="人物档案与独立视觉方向"
          rows={30}
          spellCheck={false}
          value={source}
          onChange={(event) => setSource(event.target.value)}
        />
      </FormField>
      <FormField label="人物画像 Asset ID">
        <input value={portrait} onChange={(event) => setPortrait(event.target.value)} />
      </FormField>
      <FormField label="分享画像 Asset ID">
        <input value={share} onChange={(event) => setShare(event.target.value)} />
      </FormField>
      {error ? (
        <p role="alert" className="validation-error">
          {error}
        </p>
      ) : null}
      <button type="button" className="studio-button" onClick={() => void save()}>
        验证并保存人物完整档案
      </button>
    </section>
  );
}

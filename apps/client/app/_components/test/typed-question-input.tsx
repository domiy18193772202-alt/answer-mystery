'use client';

import { useState } from 'react';
import Image from 'next/image';
import type { TypedResponse } from '@answer-mystery/domain';
import type { PublishedClientQuestion } from '../../_lib/published-client';
import { ChoiceButton } from '../shared/client-ui';

/** UI editing state only. The server validates and computes every submitted contribution. */
export function TypedQuestionInput({
  question,
  response,
  onChange,
  onDirty,
  disabled = false,
}: {
  question: PublishedClientQuestion;
  response?: TypedResponse;
  onChange: (response: TypedResponse) => void;
  onDirty: () => void;
  disabled?: boolean;
}) {
  const settings = question.presentation;
  const [slider, setSlider] = useState(
    response?.type === 'slider' ? response.value : (settings?.slider?.min ?? 0),
  );
  const [order, setOrder] = useState(
    response?.type === 'ranking' ? [...response.optionIds] : question.options.map((o) => o.id),
  );
  const [allocation, setAllocation] = useState<Record<string, number>>(
    response?.type === 'allocation'
      ? { ...response.allocations }
      : Object.fromEntries(question.options.map((o) => [o.id, 0])),
  );
  const [confirmed, setConfirmed] = useState(Boolean(response));
  const confirm = (value: TypedResponse) => {
    setConfirmed(true);
    onChange(value);
  };
  if (question.type === 'image-choice')
    return (
      <div className="image-choice-grid">
        {question.options.map((o) => (
          <button
            type="button"
            className="image-choice"
            aria-pressed={response && 'optionId' in response && response.optionId === o.id}
            key={o.id}
            disabled={disabled}
            onClick={() => onChange({ type: 'image-choice', optionId: o.id })}
          >
            {o.asset ? <Image src={o.asset} alt="" width={320} height={220} unoptimized /> : null}
            <strong>{o.label}</strong>
            <span>{o.description}</span>
          </button>
        ))}
      </div>
    );
  if (question.type === 'binary')
    return (
      <fieldset className="binary-choice-grid" disabled={disabled}>
        {question.options.map((o, i) => (
          <ChoiceButton
            id={o.id}
            key={o.id}
            code={String(i + 1)}
            title={o.label}
            description={o.description}
            selected={Boolean(response && 'optionId' in response && response.optionId === o.id)}
            onClick={() => onChange({ type: 'binary', optionId: o.id })}
          />
        ))}
      </fieldset>
    );
  if (question.type === 'slider' && settings?.slider)
    return (
      <fieldset className="typed-input" disabled={disabled}>
        <legend>在两个倾向之间选择位置</legend>
        <label htmlFor={`slider-${question.id}`}>
          {settings.slider.lowLabel} — {settings.slider.highLabel}
        </label>
        <output htmlFor={`slider-${question.id}`} aria-live="polite">
          {slider}
        </output>
        <input
          id={`slider-${question.id}`}
          type="range"
          min={settings.slider.min}
          max={settings.slider.max}
          step={settings.slider.step}
          value={slider}
          onInput={(event) => {
            setSlider(Number(event.currentTarget.value));
            setConfirmed(false);
            onDirty();
          }}
          onChange={(event) => {
            setSlider(Number(event.currentTarget.value));
            setConfirmed(false);
            onDirty();
          }}
        />
        <div className="input-endpoints">
          <span>{settings.slider.lowLabel}</span>
          <span>{settings.slider.highLabel}</span>
        </div>
        <button
          type="button"
          className="typed-confirm"
          onClick={() => confirm({ type: 'slider', value: slider })}
        >
          {confirmed ? '已保存这个位置' : '保存这个位置'}
        </button>
      </fieldset>
    );
  if (question.type === 'ranking') {
    const move = (index: number, delta: number) => {
      const next = [...order];
      [next[index], next[index + delta]] = [next[index + delta], next[index]];
      setOrder(next);
      setConfirmed(false);
      onDirty();
    };
    return (
      <fieldset className="typed-input" disabled={disabled}>
        <legend>从最优先到最后，排出你的次序</legend>
        <ol className="ranking-input">
          {order.map((id, index) => (
            <li key={id}>
              <span className="rank-number">{index + 1}</span>
              <div>
                <strong>{question.options.find((o) => o.id === id)?.label}</strong>
                <p>{question.options.find((o) => o.id === id)?.description}</p>
              </div>
              <div className="rank-actions">
                <button
                  type="button"
                  aria-label={`上移 ${question.options.find((o) => o.id === id)?.label}`}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  上移
                </button>
                <button
                  type="button"
                  aria-label={`下移 ${question.options.find((o) => o.id === id)?.label}`}
                  disabled={index === order.length - 1}
                  onClick={() => move(index, 1)}
                >
                  下移
                </button>
              </div>
            </li>
          ))}
        </ol>
        <button
          type="button"
          className="typed-confirm"
          onClick={() => confirm({ type: 'ranking', optionIds: order })}
        >
          {confirmed ? '已保存这个次序' : '保存这个次序'}
        </button>
      </fieldset>
    );
  }
  if (question.type === 'allocation' && settings?.allocation) {
    const { total, step, unit } = settings.allocation;
    const used = Object.values(allocation).reduce((sum, n) => sum + n, 0);
    const valid =
      used === total &&
      Object.values(allocation).every((n) => Number.isInteger(n) && n >= 0 && n % step === 0);
    return (
      <fieldset className="typed-input" disabled={disabled}>
        <legend>分配有限资源</legend>
        <p role="status">
          总共 {total} {unit} · 已分配 {used} · 剩余 {total - used}
        </p>
        {question.options.map((o) => (
          <label className="allocation-row" key={o.id}>
            <span>
              <strong>{o.label}</strong>
              <small>{o.description}</small>
            </span>
            <input
              aria-label={`分配给${o.label}`}
              type="number"
              min={0}
              max={total}
              step={step}
              value={allocation[o.id] ?? 0}
              onChange={(event) => {
                setAllocation({ ...allocation, [o.id]: Number(event.target.value) });
                setConfirmed(false);
                onDirty();
              }}
            />
            <span>{unit}</span>
          </label>
        ))}
        <button
          type="button"
          className="typed-confirm"
          disabled={!valid}
          onClick={() => confirm({ type: 'allocation', allocations: allocation })}
        >
          {confirmed ? '已保存这份分配' : '保存这份分配'}
        </button>
        {!valid ? (
          <p>
            请按 {step} {unit} 的步长分完全部资源。
          </p>
        ) : null}
      </fieldset>
    );
  }
  return null;
}

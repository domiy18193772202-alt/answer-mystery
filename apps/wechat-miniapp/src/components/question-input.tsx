import { useEffect, useMemo, useState } from 'react';
import { Button, Slider, Text, View } from '@tarojs/components';
import type { TypedResponse } from '@answer-mystery/domain';
import type { AttemptAnswerDto } from '@answer-mystery/schemas';
import type { MiniappQuestion } from '../contracts';

export interface AnswerDraft {
  readonly optionId: string;
  readonly response?: TypedResponse;
}

function initialRanking(question: MiniappQuestion, answer?: AttemptAnswerDto): readonly string[] {
  return answer?.response?.type === 'ranking' ? answer.response.optionIds : [];
}

function initialAllocation(
  question: MiniappQuestion,
  answer?: AttemptAnswerDto,
): Readonly<Record<string, number>> {
  if (answer?.response?.type === 'allocation') return answer.response.allocations;
  return Object.fromEntries(question.options.map((option) => [option.id, 0]));
}

export function QuestionInput({
  question,
  answer,
  disabled,
  onChange,
}: {
  readonly question: MiniappQuestion;
  readonly answer?: AttemptAnswerDto;
  readonly disabled: boolean;
  readonly onChange: (draft: AnswerDraft | null) => void;
}) {
  const slider = question.presentation?.slider;
  const allocation = question.presentation?.allocation;
  const [selected, setSelected] = useState(answer?.optionId ?? '');
  const [sliderValue, setSliderValue] = useState(
    answer?.response?.type === 'slider'
      ? answer.response.value
      : slider
        ? Math.round((slider.min + slider.max) / 2 / slider.step) * slider.step
        : 0,
  );
  const [ranking, setRanking] = useState<readonly string[]>(initialRanking(question, answer));
  const [allocations, setAllocations] = useState<Readonly<Record<string, number>>>(
    initialAllocation(question, answer),
  );

  const allocationTotal = useMemo(
    () => Object.values(allocations).reduce((sum, value) => sum + value, 0),
    [allocations],
  );

  useEffect(() => {
    onChange(
      answer
        ? {
            optionId: answer.optionId,
            ...(answer.response ? { response: answer.response } : {}),
          }
        : null,
    );
  }, [answer, onChange, question.id]);

  if (question.type === 'slider' && slider) {
    const commit = (value: number) => {
      setSliderValue(value);
      onChange({
        optionId: `${question.id}:typed-v1`,
        response: { type: 'slider', value },
      });
    };
    return (
      <View className="typed-input typed-input--slider">
        <View className="slider-value">
          <Text>{slider.lowLabel}</Text>
          <Text className="slider-value__number">{sliderValue}</Text>
          <Text>{slider.highLabel}</Text>
        </View>
        <Slider
          min={slider.min}
          max={slider.max}
          step={slider.step}
          value={sliderValue}
          activeColor="#a86b3f"
          backgroundColor="#d7cdbd"
          blockColor="#6c3f27"
          blockSize={26}
          disabled={disabled}
          onChanging={(event) => commit(event.detail.value)}
          onChange={(event) => commit(event.detail.value)}
        />
        <Button
          className={`button button--secondary${disabled ? ' control--disabled' : ''}`}
          disabled={disabled}
          onClick={() => commit(sliderValue)}
        >
          确认这个位置
        </Button>
      </View>
    );
  }

  if (question.type === 'ranking') {
    const toggle = (optionId: string) => {
      const next = ranking.includes(optionId)
        ? ranking.filter((id) => id !== optionId)
        : [...ranking, optionId];
      setRanking(next);
      onChange(
        next.length === question.options.length
          ? {
              optionId: `${question.id}:typed-v1`,
              response: { type: 'ranking', optionIds: next },
            }
          : null,
      );
    };
    return (
      <View className="typed-input">
        <Text className="typed-input__hint">按优先顺序依次点选；再次点选可取消。</Text>
        {question.options.map((option) => {
          const rank = ranking.indexOf(option.id);
          return (
            <Button
              key={option.id}
              className={`option-card${rank >= 0 ? ' option-card--selected' : ''}`}
              disabled={disabled}
              onClick={() => toggle(option.id)}
            >
              <Text className="option-card__index">{rank >= 0 ? rank + 1 : '待'}</Text>
              <View>
                <Text className="option-card__label">{option.label}</Text>
                {option.description ? (
                  <Text className="option-card__detail">{option.description}</Text>
                ) : null}
              </View>
            </Button>
          );
        })}
        <Text className="typed-input__hint">
          已选 {ranking.length} / {question.options.length}
        </Text>
      </View>
    );
  }

  if (question.type === 'allocation' && allocation) {
    const update = (optionId: string, delta: number) => {
      const current = allocations[optionId] ?? 0;
      const nextValue = Math.max(0, Math.min(allocation.total, current + delta));
      const nextTotal = allocationTotal - current + nextValue;
      if (nextTotal > allocation.total) return;
      const next = { ...allocations, [optionId]: nextValue };
      setAllocations(next);
      onChange(
        nextTotal === allocation.total
          ? {
              optionId: `${question.id}:typed-v1`,
              response: { type: 'allocation', allocations: next },
            }
          : null,
      );
    };
    return (
      <View className="typed-input">
        <View className="allocation-total">
          <Text>还可分配</Text>
          <Text>
            {allocation.total - allocationTotal} {allocation.unit}
          </Text>
        </View>
        {question.options.map((option) => (
          <View className="allocation-row" key={option.id}>
            <View className="allocation-row__copy">
              <Text>{option.label}</Text>
              {option.description ? <Text className="muted">{option.description}</Text> : null}
            </View>
            <View className="allocation-controls">
              <Button
                aria-label={`${option.label}减少${allocation.step}${allocation.unit}`}
                disabled={disabled || (allocations[option.id] ?? 0) === 0}
                onClick={() => update(option.id, -allocation.step)}
              >
                −
              </Button>
              <Text>{allocations[option.id] ?? 0}</Text>
              <Button
                aria-label={`${option.label}增加${allocation.step}${allocation.unit}`}
                disabled={disabled || allocationTotal >= allocation.total}
                onClick={() => update(option.id, allocation.step)}
              >
                +
              </Button>
            </View>
          </View>
        ))}
      </View>
    );
  }

  return (
    <View className="choice-list">
      {question.options.map((option, index) => (
        <Button
          key={option.id}
          className={`option-card${selected === option.id ? ' option-card--selected' : ''}`}
          disabled={disabled}
          onClick={() => {
            setSelected(option.id);
            onChange({
              optionId: option.id,
              response: {
                type: question.type as 'single-choice' | 'binary' | 'image-choice',
                optionId: option.id,
              },
            });
          }}
        >
          <Text className="option-card__index">{String.fromCharCode(65 + index)}</Text>
          <View>
            <Text className="option-card__label">{option.label}</Text>
            {option.description ? (
              <Text className="option-card__detail">{option.description}</Text>
            ) : null}
          </View>
        </Button>
      ))}
    </View>
  );
}

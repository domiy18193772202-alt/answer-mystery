import type { CSSProperties } from 'react';
import { Button, Text, View } from '@tarojs/components';

export function PageLoading({ label = '正在打开秘境…' }: { readonly label?: string }) {
  return (
    <View className="page-state" role="status">
      <View className="loading-mark" />
      <Text>{label}</Text>
    </View>
  );
}

export function PageError({
  message,
  onRetry,
}: {
  readonly message: string;
  readonly onRetry?: () => void;
}) {
  return (
    <View className="page-state page-state--error" role="alert">
      <Text className="eyebrow">暂时没有打开</Text>
      <Text className="page-state__message">{message}</Text>
      {onRetry ? (
        <Button className="button button--secondary" onClick={onRetry}>
          再试一次
        </Button>
      ) : null}
    </View>
  );
}

export function EmptyState({
  title,
  detail,
  action,
  onAction,
}: {
  readonly title: string;
  readonly detail: string;
  readonly action?: string;
  readonly onAction?: () => void;
}) {
  return (
    <View className="empty-state">
      <Text className="empty-state__title">{title}</Text>
      <Text className="muted">{detail}</Text>
      {action && onAction ? (
        <Button className="button button--secondary" onClick={onAction}>
          {action}
        </Button>
      ) : null}
    </View>
  );
}

export function LocalReviewNotice({ compact = false }: { readonly compact?: boolean }) {
  return (
    <View className={`review-notice${compact ? ' review-notice--compact' : ''}`}>
      <Text className="review-notice__label">本地审查</Text>
      <Text>
        {compact
          ? '当前使用本机数据，不代表线上服务。'
          : '当前使用本机数据验证流程。人物结果与变化区是固定版式示例，不会冒充由本次作答算出的正式结果。'}
      </Text>
    </View>
  );
}

export function WorldGlyph({
  symbol,
  accent,
}: {
  readonly symbol: string;
  readonly accent: string;
}) {
  return (
    <View className="world-glyph" style={{ '--world-accent': accent } as CSSProperties}>
      <View className="world-glyph__orbit" />
      <Text>{symbol}</Text>
    </View>
  );
}

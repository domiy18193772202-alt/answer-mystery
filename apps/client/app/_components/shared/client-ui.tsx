import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';

import type { NavigationId } from '../client-contract';

export type { NavigationId } from '../client-contract';

export const PRIMARY_NAVIGATION_ITEMS: ReadonlyArray<{
  id: NavigationId;
  label: string;
}> = [
  { id: 'explore', label: '首页' },
  { id: 'discover', label: '秘境' },
  { id: 'collection', label: '图鉴' },
  { id: 'mine', label: '我的' },
];

type ActionProps = {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  trail?: string;
  className?: string;
  ariaLabel?: string;
  type?: 'button' | 'submit';
};

export function activateButtonFromKeyboard(event: KeyboardEvent<HTMLButtonElement>) {
  if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
  event.preventDefault();
  event.currentTarget.click();
}

export function PrimaryCTA({
  children,
  onClick,
  disabled = false,
  trail = '进入',
  className = '',
  ariaLabel,
  type = 'button',
}: ActionProps) {
  return (
    <button
      aria-label={ariaLabel}
      className={`primary-cta ${className}`.trim()}
      disabled={disabled}
      onClick={onClick}
      onKeyDown={activateButtonFromKeyboard}
      type={type}
    >
      <span>{children}</span>
      <span aria-hidden="true" className="cta-trail">
        {trail}
      </span>
    </button>
  );
}

export function SecondaryCTA({
  children,
  onClick,
  disabled = false,
  className = '',
  ariaLabel,
  type = 'button',
}: Omit<ActionProps, 'trail'>) {
  return (
    <button
      aria-label={ariaLabel}
      className={`secondary-cta ${className}`.trim()}
      disabled={disabled}
      onClick={onClick}
      onKeyDown={activateButtonFromKeyboard}
      type={type}
    >
      {children}
    </button>
  );
}

export function Wordmark({
  onClick,
  tone = 'dark',
}: {
  onClick: () => void;
  tone?: 'dark' | 'light';
}) {
  return (
    <button
      className={`wordmark wordmark--${tone}`}
      onClick={onClick}
      onKeyDown={activateButtonFromKeyboard}
      type="button"
    >
      答案秘境
    </button>
  );
}

export function BottomNavigation({
  active,
  onNavigate,
}: {
  active: NavigationId;
  onNavigate: (id: NavigationId) => void;
}) {
  const activeIndex = Math.max(
    0,
    PRIMARY_NAVIGATION_ITEMS.findIndex((item) => item.id === active),
  );
  const navigationStyle = { '--active-offset': `${activeIndex * 25}%` } as CSSProperties;

  return (
    <nav aria-label="主导航" className="bottom-navigation" style={navigationStyle}>
      <span aria-hidden="true" className="bottom-navigation__indicator" />
      {PRIMARY_NAVIGATION_ITEMS.map((item) => (
        <button
          aria-current={active === item.id ? 'page' : undefined}
          className={active === item.id ? 'is-active' : undefined}
          key={item.id}
          onClick={() => onNavigate(item.id)}
          onKeyDown={activateButtonFromKeyboard}
          type="button"
        >
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
}

export function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`eyebrow ${className}`.trim()}>{children}</p>;
}

export function SurfaceBezel({
  children,
  className = '',
  light = false,
}: {
  children: ReactNode;
  className?: string;
  light?: boolean;
}) {
  return (
    <div className={`surface-bezel ${light ? 'surface-bezel--light' : ''} ${className}`.trim()}>
      <div className="surface-bezel__core">{children}</div>
    </div>
  );
}

export function WorldHero({
  image,
  imageAlt,
  eyebrow,
  title,
  prompt,
  children,
  className = '',
}: {
  image: string;
  imageAlt: string;
  eyebrow: string;
  title: string;
  prompt: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`world-hero ${className}`.trim()}>
      <div
        aria-label={imageAlt}
        className="world-hero__image"
        role="img"
        style={{ backgroundImage: `url(${image})` }}
      />
      <div aria-hidden="true" className="world-hero__line-field">
        <svg preserveAspectRatio="none" viewBox="0 0 1000 620">
          <path d="M-80 105 C 160 10, 300 210, 520 105 S 850 40, 1080 145" />
          <path d="M-60 175 C 150 80, 330 270, 555 170 S 850 120, 1070 210" />
          <path d="M-90 250 C 130 150, 340 340, 575 235 S 870 205, 1090 285" />
          <path d="M-40 330 C 190 235, 350 415, 590 315 S 865 290, 1060 370" />
          <path d="M-70 410 C 165 320, 385 490, 610 392 S 890 375, 1090 455" />
          <path d="M-50 490 C 185 405, 390 555, 630 472 S 900 460, 1070 535" />
        </svg>
      </div>
      <div className="world-hero__veil" />
      <div className="world-hero__content">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1>{title}</h1>
        <p className="world-hero__prompt">{prompt}</p>
        {children}
      </div>
    </section>
  );
}

export function WorldCard({
  image,
  imageAlt,
  eyebrow,
  title,
  description,
  meta,
  accent,
  onClick,
  featured = false,
}: {
  image: string;
  imageAlt: string;
  eyebrow: string;
  title: string;
  description: string;
  meta: string;
  accent: string;
  onClick: () => void;
  featured?: boolean;
}) {
  const style = { '--card-accent': accent } as CSSProperties;

  return (
    <button
      className={`world-card ${featured ? 'world-card--featured' : ''}`.trim()}
      onClick={onClick}
      onKeyDown={activateButtonFromKeyboard}
      style={style}
      type="button"
    >
      <span
        aria-label={imageAlt}
        className="world-card__image"
        role="img"
        style={{ backgroundImage: `url(${image})` }}
      />
      <span className="world-card__content">
        <span className="world-card__eyebrow">{eyebrow}</span>
        <strong>{title}</strong>
        <span className="world-card__description">{description}</span>
        <span className="world-card__meta">{meta}</span>
      </span>
    </button>
  );
}

export function TestMeta({ items }: { items: Array<{ label: string; value: string }> }) {
  return (
    <dl className="test-meta">
      {items.map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function CatalogStatus({ loading, onRetry }: { loading: boolean; onRetry: () => void }) {
  return (
    <main aria-live="polite" className="runtime-loading catalog-status" id="main-content">
      <h1>{loading ? '正在打开秘境目录' : '秘境目录暂时未能载入'}</h1>
      <p>{loading ? '秘境正在加载，请稍候。' : '请重试以获取可以探索的世界。'}</p>
      {!loading ? <PrimaryCTA onClick={onRetry}>重新加载秘境</PrimaryCTA> : null}
    </main>
  );
}

export function Progress({
  current,
  total,
  label,
}: {
  current: number;
  total: number;
  label: string;
}) {
  const value = Math.min(Math.max(current, 0), total);
  return (
    <div className="progress-meter">
      <div className="progress-meter__labels">
        <span>{label}</span>
        <span>
          {String(value).padStart(2, '0')} / {String(total).padStart(2, '0')}
        </span>
      </div>
      <progress aria-label={`${label}：${value}/${total}`} max={total} value={value} />
    </div>
  );
}

export function QuestionCard({
  eyebrow,
  title,
  context,
  children,
  onKeyDown,
  answerRole = 'radiogroup',
}: {
  eyebrow: string;
  title: string;
  context: string;
  children: ReactNode;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  answerRole?: 'radiogroup' | 'group';
}) {
  return (
    <section className="question-card">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h1>{title}</h1>
      <p className="question-card__context">{context}</p>
      <div aria-label="答案选项" className="choice-list" onKeyDown={onKeyDown} role={answerRole}>
        {children}
      </div>
    </section>
  );
}

export function ChoiceButton({
  code,
  title,
  description,
  selected,
  onClick,
  id,
}: {
  code: string;
  title: string;
  description?: string;
  selected: boolean;
  onClick: () => void;
  id: string;
}) {
  return (
    <button
      aria-checked={selected}
      className={`choice-button ${selected ? 'is-selected' : ''}`.trim()}
      id={id}
      onClick={onClick}
      onKeyDown={activateButtonFromKeyboard}
      role="radio"
      type="button"
    >
      <span className="choice-button__code">{code}</span>
      <span className="choice-button__copy">
        <strong>{title}</strong>
        {description ? <span>{description}</span> : null}
      </span>
      <span className="choice-button__state">{selected ? '已选择' : '选择'}</span>
      <span aria-hidden="true" className="choice-button__signal" />
    </button>
  );
}

export function IdentityHero({
  image,
  imageAlt,
  eyebrow,
  name,
  score,
  statement,
  compact = false,
}: {
  image: string;
  imageAlt: string;
  eyebrow: string;
  name: string;
  score: number;
  statement: string;
  compact?: boolean;
}) {
  return (
    <section className={`identity-hero ${compact ? 'identity-hero--compact' : ''}`.trim()}>
      <div
        aria-label={imageAlt}
        className="identity-hero__image"
        role="img"
        style={{ backgroundImage: `url(${image})` }}
      />
      <div className="identity-hero__veil" />
      <div className="identity-hero__copy">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1>{name}</h1>
        <p>{statement}</p>
        <div className="identity-hero__score">
          <strong>{score}</strong>
          <span>
            %<br />
            契合度
          </span>
        </div>
      </div>
    </section>
  );
}

export function TraitRow({ traits }: { traits: readonly string[] }) {
  return (
    <ul aria-label="身份关键词" className="trait-row">
      {traits.map((trait) => (
        <li key={trait}>{trait}</li>
      ))}
    </ul>
  );
}

export function StageCard({
  score,
  items,
}: {
  score: number;
  items: Array<{ world: string; state: string; trait: string; accent: string }>;
}) {
  return (
    <SurfaceBezel className="stage-card" light>
      <div className="stage-card__grid">
        {items.slice(0, 2).map((item) => (
          <div key={item.world}>
            <p style={{ color: item.accent }}>
              {item.world} / {item.state}
            </p>
            <strong>{item.trait}</strong>
          </div>
        ))}
        <div className="stage-card__score" aria-label={`画像完整度 ${score}%`}>
          <strong>{score}%</strong>
          <span>画像完整度</span>
        </div>
        {items.slice(2).map((item) => (
          <div key={item.world}>
            <p style={{ color: item.accent }}>
              {item.world} / {item.state}
            </p>
            <strong>{item.trait}</strong>
          </div>
        ))}
      </div>
    </SurfaceBezel>
  );
}

export function ArchiveSurface({
  eyebrow,
  title,
  children,
  className = '',
}: {
  eyebrow: string;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <SurfaceBezel className={`archive-surface ${className}`.trim()} light>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2>{title}</h2>
      {children}
    </SurfaceBezel>
  );
}

export function SharePreview({
  image,
  imageAlt,
  name,
  score,
  statement,
  traits,
  worldName = '三国秘境',
}: {
  image: string;
  imageAlt: string;
  name: string;
  score: number;
  statement: string;
  traits: readonly string[];
  worldName?: string;
}) {
  return (
    <article aria-label={`${name}身份分享卡预览`} className="share-preview">
      <div
        aria-label={imageAlt}
        className="share-preview__image"
        role="img"
        style={{ backgroundImage: `url(${image})` }}
      />
      <div className="share-preview__veil" />
      <div className="share-preview__copy">
        <p className="share-preview__wordmark">答案秘境</p>
        <Eyebrow>{worldName} / 本次身份</Eyebrow>
        <h2>{name}</h2>
        <div className="share-preview__score">
          <strong>{score}</strong>
          <span>
            %<br />
            契合度
          </span>
        </div>
        <TraitRow traits={traits} />
        <blockquote>“{statement}”</blockquote>
      </div>
      <footer>
        <span>不同世界，正在拼出此刻的你</span>
        <strong>进入答案秘境</strong>
      </footer>
    </article>
  );
}

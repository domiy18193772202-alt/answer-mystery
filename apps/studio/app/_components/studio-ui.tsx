'use client';

import type { ReactNode } from 'react';
import { useEffect, useId, useRef } from 'react';

export function StatusChip({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'success' | 'warning' | 'accent';
}) {
  return <span className={`status-chip status-chip--${tone}`}>{children}</span>;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <p>{eyebrow}</p>
        <h1>{title}</h1>
        <span>{description}</span>
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </header>
  );
}

export function DimensionSlider({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  description,
  signed = false,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  description?: string;
  signed?: boolean;
}) {
  const id = useId();
  const formattedValue = signed && value > 0 ? `+${value}` : String(value);

  return (
    <div className="dimension-control">
      <div className="dimension-control__label">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>{formattedValue}</output>
      </div>
      {description ? <p id={`${id}-description`}>{description}</p> : null}
      <input
        aria-describedby={description ? `${id}-description` : undefined}
        id={id}
        max={max}
        min={min}
        onInput={(event) => onChange(Number(event.currentTarget.value))}
        type="range"
        value={value}
      />
      <div aria-hidden="true" className="dimension-control__limits">
        <span>{min}</span>
        {signed ? <span>0</span> : null}
        <span>{max > 0 && signed ? `+${max}` : max}</span>
      </div>
    </div>
  );
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ label: string; value: T }>;
  onChange: (value: T) => void;
}) {
  return (
    <div aria-label={label} className="segmented-control" role="group">
      {options.map((option) => (
        <button
          aria-pressed={value === option.value}
          className={value === option.value ? 'is-selected' : undefined}
          key={option.value}
          onClick={() => onChange(option.value)}
          type="button"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function EditorTabs<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ label: string; value: T }>;
  onChange: (value: T) => void;
}) {
  return (
    <div aria-label="编辑面板" className="editor-tabs" role="tablist">
      {options.map((option) => (
        <button
          aria-selected={value === option.value}
          className={value === option.value ? 'is-selected' : undefined}
          key={option.value}
          onClick={() => onChange(option.value)}
          role="tab"
          type="button"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function StudioDialog({
  open,
  title,
  description,
  children,
  onClose,
}: {
  readonly open: boolean;
  readonly title: string;
  readonly description?: string;
  readonly children: ReactNode;
  readonly onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = `${titleId}-description`;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      openerRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      dialog
        .querySelector<HTMLElement>('button, input, select, textarea, a[href], [tabindex]')
        ?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className="studio-dialog"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={() => {
        openerRef.current?.focus();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
          return;
        }
        if (event.key !== 'Tab') return;
        const dialog = ref.current;
        if (!dialog) return;
        const focusable = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((element) => element.getAttribute('aria-hidden') !== 'true');
        if (focusable.length === 0) return;
        event.preventDefault();
        const currentIndex = focusable.indexOf(document.activeElement as HTMLElement);
        const direction = event.shiftKey ? -1 : 1;
        const nextIndex =
          currentIndex < 0 ? 0 : (currentIndex + direction + focusable.length) % focusable.length;
        focusable[nextIndex]?.focus();
      }}
      ref={ref}
    >
      <header>
        <div>
          <span>DIALOG</span>
          <h2 id={titleId}>{title}</h2>
          {description ? <p id={descriptionId}>{description}</p> : null}
        </div>
        <button aria-label="关闭对话框" onClick={onClose} type="button">
          关闭
        </button>
      </header>
      {children}
    </dialog>
  );
}

export function FormField({
  label,
  hint,
  children,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly children: ReactNode;
}) {
  return (
    <label className="studio-field">
      <span>{label}</span>
      {children}
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  readonly title: string;
  readonly description: string;
  readonly action?: ReactNode;
}) {
  return (
    <div className="studio-empty">
      <span>当前暂无记录</span>
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  );
}

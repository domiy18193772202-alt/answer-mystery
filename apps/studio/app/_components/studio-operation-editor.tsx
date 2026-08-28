'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { operationsCommandSchema, type OperationsCommand } from '@answer-mystery/schemas';
import type { EntitlementSpec } from '@answer-mystery/domain/growth';
import type { OperationsSnapshot } from './studio-operations-view';
import { StudioDialog } from './studio-ui';

type ProductValue = Extract<OperationsCommand, { action: 'saveProduct' }>['value'];
type OfferValue = Extract<OperationsCommand, { action: 'saveOffer' }>['value'];
type RuleValue = Extract<OperationsCommand, { action: 'saveRewardRule' }>['value'];

function Field({
  label,
  value,
  onChange,
  type = 'text',
  required = true,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="operations-field">
      <span>{label}</span>
      <input
        type={type}
        value={value}
        required={required}
        min={type === 'number' ? 0 : undefined}
        step={type === 'number' ? 1 : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className="operations-field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </label>
  );
}
function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="operations-check">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}
const options = (values: readonly string[]) =>
  values.map((value) => (
    <option key={value} value={value}>
      {value}
    </option>
  ));

export function OperationEditor({
  action,
  selectedId,
  data,
  busy,
  error,
  onCancel,
  onSave,
}: {
  action: OperationsCommand['action'];
  selectedId: string | null;
  data: OperationsSnapshot;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onSave: (command: OperationsCommand) => Promise<void>;
}) {
  const existing =
    action === 'saveProduct'
      ? data.products.find((entry) => entry.id === selectedId)
      : action === 'saveOffer'
        ? data.offers.find((entry) => entry.id === selectedId)
        : data.rewardRules.find((entry) => entry.id === selectedId);
  const existingProduct = data.products.find((entry) => entry.id === selectedId);
  const existingOffer = data.offers.find((entry) => entry.id === selectedId);
  const existingRule = data.rewardRules.find((entry) => entry.id === selectedId);
  const [product, setProduct] = useState<ProductValue>(() => ({
    id: existingProduct?.id ?? '',
    type: existingProduct?.type ?? 'REPORT_ACCESS',
    title: existingProduct?.title ?? '',
    description: existingProduct?.description ?? '',
    priceCents: existingProduct?.priceCents ?? 0,
    currency: 'CNY',
    status: existingProduct?.status ?? 'DRAFT',
    availability: existingProduct?.availability ?? 'PAID',
    energyCost: existingProduct?.energyCost ?? null,
    membershipIncluded: existingProduct?.membershipIncluded ?? false,
    localTestOnly: existingProduct?.localTestOnly ?? true,
    entitlements: existingProduct?.entitlements.map((entry) => ({ ...entry })) ?? [
      { type: 'REPORT_ACCESS', resourceId: '', durationDays: null },
    ],
  }));
  const [offer, setOffer] = useState<OfferValue>(() => ({
    id: existingOffer?.id ?? '',
    productId: existingOffer?.productId ?? data.products[0]?.id ?? '',
    title: existingOffer?.title ?? '',
    priceCents: existingOffer?.priceCents ?? 0,
    active: existingOffer?.active ?? false,
    startsAt: existingOffer?.startsAt ?? new Date().toISOString(),
    expiresAt: existingOffer?.expiresAt ?? null,
  }));
  const [rule, setRule] = useState<RuleValue>(() => ({
    id: existingRule?.id ?? '',
    title: existingRule?.title ?? '',
    event: existingRule?.event ?? 'REFERRAL_QUALIFIED',
    amount: existingRule?.amount ?? 1,
    active: existingRule?.active ?? false,
    startsAt: existingRule?.startsAt ?? new Date().toISOString(),
    expiresAt: existingRule?.expiresAt ?? null,
    perInviterLimit: existingRule?.perInviterLimit ?? 1,
  }));
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [validation, setValidation] = useState('');
  const title =
    action === 'saveProduct' ? '产品配置' : action === 'saveOffer' ? 'Offer 配置' : '奖励规则配置';
  const changeGrant = (index: number, patch: Partial<EntitlementSpec>) =>
    setProduct((current) => ({
      ...current,
      entitlements: current.entitlements.map((entry, i) =>
        i === index ? { ...entry, ...patch } : entry,
      ),
    }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const candidate = {
      action,
      value: action === 'saveProduct' ? product : action === 'saveOffer' ? offer : rule,
      expectedRevision: existing?.revision ?? 0,
      confirmed,
      reason,
    };
    const parsed = operationsCommandSchema.safeParse(candidate);
    if (!parsed.success) {
      setValidation(
        `请检查配置：${parsed.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`).join('；')}`,
      );
      return;
    }
    setValidation('');
    void onSave(parsed.data);
  };
  return (
    <StudioDialog
      open
      title={title}
      description={`修订 ${existing?.revision ?? 0}。价格使用整数分，所有修改均需服务端验证与审计。`}
      onClose={() => {
        if (!busy) onCancel();
      }}
    >
      <form className="operations-form" onSubmit={submit}>
        {action === 'saveProduct' ? (
          <>
            <Field
              label="产品 ID"
              value={product.id}
              onChange={(id) => setProduct({ ...product, id })}
            />
            <Field
              label="产品名称"
              value={product.title}
              onChange={(title) => setProduct({ ...product, title })}
            />
            <label className="operations-field operations-wide">
              <span>用户将获得什么</span>
              <textarea
                value={product.description}
                required
                onChange={(event) => setProduct({ ...product, description: event.target.value })}
              />
            </label>
            <Select
              label="产品类型"
              value={product.type}
              onChange={(type) => setProduct({ ...product, type: type as ProductValue['type'] })}
            >
              {options(['TEST_ACCESS', 'REPORT_ACCESS', 'MEMBERSHIP', 'BUNDLE'])}
            </Select>
            <Select
              label="产品状态"
              value={product.status}
              onChange={(status) =>
                setProduct({ ...product, status: status as ProductValue['status'] })
              }
            >
              {options(['DRAFT', 'ACTIVE', 'RETIRED'])}
            </Select>
            <Field
              label="价格（CNY 分）"
              type="number"
              value={product.priceCents}
              onChange={(price) => setProduct({ ...product, priceCents: Number(price) })}
            />
            <Select
              label="开放方式"
              value={product.availability}
              onChange={(availability) =>
                setProduct({
                  ...product,
                  availability: availability as ProductValue['availability'],
                })
              }
            >
              {options(['FREE', 'PAID', 'MEMBERSHIP', 'ENERGY', 'CAMPAIGN'])}
            </Select>
            <Field
              label="兑换所需能量（空白为不可兑换）"
              type="number"
              required={false}
              value={product.energyCost ?? ''}
              onChange={(energy) =>
                setProduct({ ...product, energyCost: energy === '' ? null : Number(energy) })
              }
            />
            <div>
              <Check
                label="会员包含此产品"
                checked={product.membershipIncluded}
                onChange={(membershipIncluded) => setProduct({ ...product, membershipIncluded })}
              />
              <Check
                label="仅本地 / 测试可见"
                checked={product.localTestOnly}
                onChange={(localTestOnly) => setProduct({ ...product, localTestOnly })}
              />
            </div>
            <fieldset className="operations-wide operations-grants">
              <legend>授予的权益</legend>
              {product.entitlements.map((grant, index) => (
                <div className="operations-grant" key={index}>
                  <Select
                    label={`权益 ${index + 1} 类型`}
                    value={grant.type}
                    onChange={(type) =>
                      changeGrant(index, { type: type as EntitlementSpec['type'] })
                    }
                  >
                    {options(['TEST_ACCESS', 'REPORT_ACCESS', 'MEMBERSHIP', 'BUNDLE_ACCESS'])}
                  </Select>
                  <Field
                    label={`权益 ${index + 1} 资源 ID`}
                    value={grant.resourceId}
                    onChange={(resourceId) => changeGrant(index, { resourceId })}
                  />
                  <Field
                    label={`权益 ${index + 1} 天数（空白为长期）`}
                    type="number"
                    required={false}
                    value={grant.durationDays ?? ''}
                    onChange={(days) =>
                      changeGrant(index, { durationDays: days === '' ? null : Number(days) })
                    }
                  />
                  <button
                    className="studio-button"
                    type="button"
                    disabled={product.entitlements.length === 1}
                    onClick={() =>
                      setProduct({
                        ...product,
                        entitlements: product.entitlements.filter((_, i) => i !== index),
                      })
                    }
                  >
                    移除权益 {index + 1}
                  </button>
                </div>
              ))}
              <button
                className="studio-button"
                type="button"
                disabled={product.entitlements.length >= 20}
                onClick={() =>
                  setProduct({
                    ...product,
                    entitlements: [
                      ...product.entitlements,
                      { type: 'REPORT_ACCESS', resourceId: '', durationDays: null },
                    ],
                  })
                }
              >
                添加权益
              </button>
            </fieldset>
          </>
        ) : null}
        {action === 'saveOffer' ? (
          <>
            <Field
              label="Offer ID"
              value={offer.id}
              onChange={(id) => setOffer({ ...offer, id })}
            />
            <Field
              label="Offer 名称"
              value={offer.title}
              onChange={(title) => setOffer({ ...offer, title })}
            />
            <Select
              label="所属产品"
              value={offer.productId}
              onChange={(productId) => setOffer({ ...offer, productId })}
            >
              {data.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </Select>
            <Field
              label="Offer 价格（CNY 分）"
              type="number"
              value={offer.priceCents}
              onChange={(price) => setOffer({ ...offer, priceCents: Number(price) })}
            />
            <Field
              label="生效时间（UTC ISO）"
              value={offer.startsAt}
              onChange={(startsAt) => setOffer({ ...offer, startsAt })}
            />
            <Field
              label="到期时间（UTC ISO，可空）"
              required={false}
              value={offer.expiresAt ?? ''}
              onChange={(expiresAt) => setOffer({ ...offer, expiresAt: expiresAt || null })}
            />
            <Check
              label="启用 Offer"
              checked={offer.active}
              onChange={(active) => setOffer({ ...offer, active })}
            />
          </>
        ) : null}
        {action === 'saveRewardRule' ? (
          <>
            <Field label="规则 ID" value={rule.id} onChange={(id) => setRule({ ...rule, id })} />
            <Field
              label="规则名称"
              value={rule.title}
              onChange={(title) => setRule({ ...rule, title })}
            />
            <Select
              label="资格事件"
              value={rule.event}
              onChange={(event) => setRule({ ...rule, event: event as RuleValue['event'] })}
            >
              {options([
                'REFERRAL_QUALIFIED',
                'IDENTITY_BOUND',
                'PURCHASE',
                'CAMPAIGN',
                'OFFICIAL_GIFT',
              ])}
            </Select>
            <Field
              label="每次奖励能量"
              type="number"
              value={rule.amount}
              onChange={(amount) => setRule({ ...rule, amount: Number(amount) })}
            />
            <Field
              label="每位邀请者奖励次数上限"
              type="number"
              value={rule.perInviterLimit}
              onChange={(limit) => setRule({ ...rule, perInviterLimit: Number(limit) })}
            />
            <Field
              label="生效时间（UTC ISO）"
              value={rule.startsAt}
              onChange={(startsAt) => setRule({ ...rule, startsAt })}
            />
            <Field
              label="到期时间（UTC ISO，可空）"
              required={false}
              value={rule.expiresAt ?? ''}
              onChange={(expiresAt) => setRule({ ...rule, expiresAt: expiresAt || null })}
            />
            <Check
              label="启用规则"
              checked={rule.active}
              onChange={(active) => setRule({ ...rule, active })}
            />
            <p className="operations-wide">
              当前仅直接邀请资格可启用；其他事件只能保留为停用配置，不会发放奖励。修改不会回写历史账本。
            </p>
          </>
        ) : null}
        <div className="operations-wide operations-confirmation">
          <Field label="变更原因（5 至 300 字）" value={reason} onChange={setReason} />
          <Check
            label="我已检查价格、有效期与权益，确认保存并记录审计"
            checked={confirmed}
            onChange={setConfirmed}
          />
        </div>
        {validation || error ? (
          <p className="operations-error operations-wide" role="alert">
            {validation || error}
          </p>
        ) : null}
        <div className="operations-form-actions operations-wide">
          <button className="studio-button" disabled={busy} type="button" onClick={onCancel}>
            取消
          </button>
          <button
            className="studio-button studio-button--primary"
            disabled={busy || !confirmed}
            type="submit"
          >
            {busy ? '保存中…' : '确认保存配置'}
          </button>
        </div>
      </form>
    </StudioDialog>
  );
}

import type { CSSProperties, ReactNode } from 'react';
import type { Runway } from '../../../../shared/billing.ts';
import type { ChargeStep } from '../../../../shared/charge-steps.ts';
import { flow, money } from '../../../../shared/format.ts';
import { formatTotal } from '../../../../shared/fx-total.ts';
import { t } from '../../../../shared/i18n.ts';
import type { PaymentMethod } from '../../../../shared/types.ts';
import { faceClass } from '../../components/PayCardFace.tsx';
import { StackHead } from '../../components/StackHead.tsx';
import { KIND_BG } from '../../derive.ts';

const targetOf = (s: ChargeStep): PaymentMethod => s.stop.pocket ?? s.stop.method;

/** 名字下面那行：哪项余额或尾号、现在或付完还剩多少、返现 */
function Note({ step, runway }: { step: ChargeStep; runway?: Runway }) {
  const { method, pocket } = step.stop;
  const target = targetOf(step);
  const cashback = target.cashback ?? method.cashback;
  const parts: ReactNode[] = [];
  // 余额名里已带钱包名（PayPal 余额）时，上一行写过的不再重复
  if (pocket) parts.push(pocket.name.replace(method.name, '').trim() || pocket.name);
  else if (method.last4) parts.push(`••••\u00a0${method.last4}`);
  if (step.after != null) parts.push(t('detail.pay.after', { amount: money(step.after, target.currency, { compact: true }) }));
  else if (runway && !runway.incomplete)
    parts.push(t('detail.pay.balance', { amount: formatTotal(runway.partial.current, target.currency, { compact: true }) }));
  if (cashback) parts.push(t('wallet.card.cashback', { pct: cashback }));
  return parts.length ? parts.map((p, i) => <span key={i}>{p}</span>) : null;
}

function Right({ step }: { step: ChargeStep }) {
  const tag = (text: string, bad?: boolean) => <span className={`sk-tag ${bad ? 'bad' : ''}`}>{text}</span>;
  switch (step.role) {
    case 'pays':
      return step.amount != null ? flow(-step.amount, step.currency, { compact: true }) : tag(t('wallet.stack.pays'));
    case 'short':
      return tag(t('detail.pay.lack', { amount: money(step.lack!, step.currency, { compact: true }) }), true);
    case 'skipped':
      return tag(t('wallet.card.low'), true);
    case 'idle':
      return tag(t('detail.pay.idle'));
    case 'passes':
      return tag(t('wallet.stack.passes'));
    case 'none':
      return null;
  }
}

/**
 * 这一笔扣款从哪张卡一路付到商家：源头在最后面，商家直接找的那张在最前面，和钱包页同一种插卡画法。
 * children 是压在最前面那张卡下的小票
 */
export function ChargeStack({
  steps,
  runways,
  onOpenMethod,
  children,
}: {
  /** 按扣款顺序，商家先找的排第一 */
  steps: ChargeStep[];
  runways?: Map<string, Runway>;
  onOpenMethod?: (id: string) => void;
  children?: ReactNode;
}) {
  return (
    <div className="dt-stack">
      <ol aria-label={t('detail.field.method')}>
        {[...steps].reverse().map((step, i) => {
          const { method } = step.stop;
          const target = targetOf(step);
          const props = {
            className: `sk-card paycard ${faceClass(method)} ${step.role}`,
            style: { '--card-bg': method.color || KIND_BG[method.kind] } as CSSProperties,
          };
          const head = <StackHead m={method} note={<Note step={step} runway={runways?.get(target.id)} />} right={<Right step={step} />} />;
          return (
            <li key={target.id} style={{ '--up': steps.length - 1 - i } as CSSProperties}>
              {onOpenMethod ? (
                <button type="button" {...props} title={t('detail.pay.openAccount')} data-snapshot-keep onClick={() => onOpenMethod(target.id)}>
                  {head}
                </button>
              ) : (
                <div {...props}>{head}</div>
              )}
            </li>
          );
        })}
      </ol>
      {children && <div className="dt-bill">{children}</div>}
    </div>
  );
}

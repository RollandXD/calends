import '../wallet.css';
import { useMemo, useRef, useState } from 'react';
import { shortWithin, type Runway } from '../../../../shared/billing.ts';
import { cnDateAuto, cnDateFull, money } from '../../../../shared/format.ts';
import { totalNote } from '../../../../shared/fx-total.ts';
import { t } from '../../../../shared/i18n.ts';
import { methodLabel, parentWalletOf } from '../../../../shared/payment-chain.ts';
import type { AppState, PaymentMethod, Subscription } from '../../../../shared/types.ts';
import { stackOrder, stackOrigin } from '../../../../shared/wallet-stack.ts';
import { CopyImageButton } from '../../components/CopyImageButton.tsx';
import { FxAmount } from '../../components/FxAmount.tsx';
import { Icon } from '../../components/icons.tsx';
import { CircleAlert } from '../../components/ui-icons.tsx';
import { IconButton } from '../../components/ui.tsx';
import { useSnapshotRender } from '../../snapshot-render.tsx';
import { snapshotCard } from '../../snapshot.ts';
import { NEED_DAYS, shortSoon, type StackLedger } from './stack-data.ts';
import { Stage } from './Stage.tsx';

const EXPORT_WIDTH = 1200;

/** 上次看的是哪张卡：切到别的页面再回来还停在那里 */
let lastSelected: string | undefined;

/** 进来先看流过的钱最多的那个账户；有上家也有下家的排在前面，一眼看得出这页在讲什么 */
function firstPick(ledger: StackLedger, order: readonly PaymentMethod[]): string {
  const score = new Map<string, { both: boolean; sum: number }>();
  for (const p of ledger.paths)
    p.hops.forEach((h, i) => {
      const s = score.get(h.id) ?? { both: false, sum: 0 };
      score.set(h.id, { both: s.both || i > 0, sum: s.sum + (Number.isFinite(p.value) ? p.value : 0) });
    });
  const of = (m: PaymentMethod) => score.get(m.id) ?? { both: false, sum: -1 };
  return [...order].sort((a, b) => Number(of(b).both) - Number(of(a).both) || of(b).sum - of(a).sum)[0].id;
}

interface Props {
  state: AppState;
  today: string;
  live: Subscription[];
  ledger: StackLedger;
  runways: Map<string, Runway>;
  onOpenMethod: (id: string) => void;
  onOpenSub: (s: Subscription) => void;
  /** 以下只读时都不给 */
  onChange?: (s: Subscription) => void;
  onBind?: (m: PaymentMethod) => void;
  onTopup?: (m: PaymentMethod, current: number) => void;
  onSort?: () => void;
}

/** 钱包页的主体：每月总数、快不够的余额，下面是选中的账户和它的上下游 */
export function WalletStack(props: Props) {
  const { state, ledger } = props;
  const order = useMemo(() => stackOrder(state.methods), [state.methods]);
  const [picked, setPicked] = useState(lastSelected);
  // 选中的账户可能刚被删掉，或变成了某个钱包里的余额
  const selected = picked && order.some((m) => m.id === picked) ? picked : firstPick(ledger, order);
  const select = (id: string) => {
    lastSelected = id;
    setPicked(id);
  };
  const card = useRef<HTMLDivElement>(null);
  useSnapshotRender(card, () => <Board {...props} order={order} selected={selected} onSelect={select} exporting />);
  return (
    <div className="wk copy-card" data-copy-card ref={card}>
      <Board
        {...props}
        order={order}
        selected={selected}
        onSelect={select}
        tools={<CopyImageButton hover render={() => snapshotCard(card.current!, EXPORT_WIDTH)} />}
      />
    </div>
  );
}

function Board({
  state,
  today,
  live,
  ledger,
  runways,
  order,
  selected,
  onSelect,
  onOpenMethod,
  onOpenSub,
  onChange,
  onBind,
  onTopup,
  onSort,
  tools,
  exporting,
}: Props & { order: PaymentMethod[]; selected: string; onSelect: (id: string) => void; tools?: React.ReactNode; exporting?: boolean }) {
  const payers = new Set(ledger.paths.map(stackOrigin)).size;
  const subs = new Set([...ledger.entries.values()].map((e) => e.sub.id)).size;
  const alerts = [...runways.values()].filter((r) => shortSoon(r, today)).sort((a, b) => a.shortfall!.date.localeCompare(b.shortfall!.date));
  const body = (
    <>
      <div className="wk-bar">
        <span className="wk-total">
          <b>
            <FxAmount total={ledger.total} direction={-1} ccy={state.settings.baseCurrency} />
          </b>
          <small>/{t('report.per.month')}</small>
          <small className="wk-gist">
            <span>{t('wallet.flow.accounts', { count: payers })}</span>
            <span>{t('wallet.card.subs', { count: subs })}</span>
            {ledger.total.incomplete && <span>{totalNote(ledger.total)}</span>}
          </small>
        </span>
        {alerts.length > 0 && (
          <span className="wk-alerts">
            {alerts.slice(0, 3).map((r) => {
              const need = shortWithin(r, today, NEED_DAYS);
              const top = parentWalletOf(state.methods, r.method) ?? r.method;
              return (
                <button key={r.method.id} type="button" className="wk-alert" data-snapshot-keep onClick={() => onSelect(top.id)}>
                  <CircleAlert size={14} />
                  <b>{methodLabel(state.methods, r.method)}</b>
                  <span>
                    {need > 0
                      ? t('wallet.flow.need', { amount: money(need, r.method.currency, { compact: true }) })
                      : t('wallet.flow.short', { date: cnDateAuto(r.shortfall!.date, today) })}
                  </span>
                </button>
              );
            })}
          </span>
        )}
        {exporting ? (
          <span className="wk-date">{cnDateFull(today)}</span>
        ) : (
          <span className="copy-tools">
            {onSort && order.length > 1 && (
              <IconButton onClick={onSort} title={t('wallet.sort')} aria-label={t('wallet.sort')}>
                <Icon name="updown" />
              </IconButton>
            )}
            {tools}
          </span>
        )}
      </div>
      <Stage {...{ state, today, ledger, live, runways, selected, onSelect, onOpenMethod, onOpenSub, onChange, onBind, onTopup, exporting }} />
      {exporting && <div className="wk-sign">{t('app.name')}</div>}
    </>
  );
  return exporting ? <div className="wk copy-card exporting">{body}</div> : body;
}

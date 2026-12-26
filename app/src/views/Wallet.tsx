import { missingMethods } from '../../../shared/payment-methods.ts';
import { ConfirmButton } from '../components/ConfirmButton.tsx';
import { formatTotal, scaleTotal, sumTotals, totalNote, type FxTotal } from '../../../shared/fx-total.ts';
import { FxAmount } from '../components/FxAmount.tsx';
import { copyParts } from '../components/copy.tsx';
import { CARD_KINDS, CardFace, faceClass } from '../components/PayCardFace.tsx';
import { DetailHead, DetailSheet, Panel } from '../components/DetailKit.tsx';
import { base } from '../base.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  addDays,
  chargeShort,
  currentPhase,
  currentPrice,
  cycleLabel,
  diffDays,
  effectiveStatus,
  monthlyTotal,
  monthlyTotalByBasis,
  nextCharge,
  editedBalance,
  liveExpiry,
  runwayFor,
  runwaysFor,
  shortWithin,
  uid,
  type Runway,
  isStopped,
} from '../../../shared/billing.ts';
import { bundleView } from '../../../shared/bundle.ts';
import { flow, cnDateAuto, cnDateFull, money, relDays } from '../../../shared/format.ts';
import { toBaseAt } from '../../../shared/fx.ts';
import { intlLocale } from '../../../shared/i18n.ts';
import {
  BALANCE_KINDS,
  KIND_LAYER,
  METHOD_LAYERS,
  type AppState,
  type CardNetwork,
  type MethodKind,
  type MethodLayer,
  type PaymentMethod,
  type Subscription,
  type TopUp,
} from '../../../shared/types.ts';
import { DatePicker } from '../components/DatePicker.tsx';
import { EmptyState } from '../components/EmptyGraphic.tsx';
import { IconButton, Cell, Group, Metric, MetricCards, Toolbar } from '../components/ui.tsx';
import { ClearablePreview, LinkInput, NoteInput, NumInput, MoneyInput, Seg, Toggle } from '../components/inputs.tsx';
import { Sheet } from '../components/overlays.tsx';
import { Icon } from '../components/icons.tsx';
import { CircleAlert } from '../components/ui-icons.tsx';
import { MethodMark, NetworkMark, RegionTag, SubIcon } from '../components/marks.tsx';
import { bankOf, brandOf, domainOf, KIND_BG, KIND_LABEL, liveSubs, methodName, methodRegion, NETWORKS } from '../derive.ts';
import { deleteMethod, getState, mergeEdits, reorderMethods, saveMethod, saveSubsBatch, today } from '../store.ts';
import { rerouteSubs } from '../../../shared/phases.ts';
import { moveBalanceToPocket } from '../../../shared/pocket-balance.ts';
import { run } from '../toast.ts';
import { compressLogo } from '../handoff.ts';
import { useRemoteImagePaste } from '../remote-icon.ts';
import { IconStudioSheet } from '../components/IconStudioSheet.tsx';
import type { StudioInput } from '../icon-studio.ts';
import type { IconFormatState } from '../../../shared/icon-format.ts';
import { faviconOf, isImageIcon } from '../../../shared/icon.ts';
import { methodReferences } from '../../../shared/ledger-edit.ts';
import {
  canHaveDefaultFunding,
  defaultFundingFor,
  defaultFundingOptions,
  isChannelKind,
  isChannelMethod,
  layerError,
  isCreditPool,
  isStoredBalancePool,
  isWalletContainerKind,
  layerOf,
  methodLabel,
  parentWalletOf,
  paymentRouteAt,
  rerouteChannel,
  resolveDefaultRoute,
  routeStops,
  routeUsesMethod,
  shortfallModeOf,
  stopLabel,
  sourceOptions,
  subPocketsOf,
  terminalFundingId,
  unbreakable,
} from '../../../shared/payment-chain.ts';
import { go } from '../router.ts';
import { OrderSheet } from './wallet/OrderSheet.tsx';
import { RerouteSheet } from './wallet/RerouteSheet.tsx';
import { accountIds, payingViews, stackLedger, touches, type StackLedger } from './wallet/stack-data.ts';
import { Stage } from './wallet/Stage.tsx';
import { WalletStack } from './wallet/WalletStack.tsx';
import { RouteSheet } from '../components/RouteSheet.tsx';
import { SourcePicker } from '../components/MethodPicker.tsx';
import { BANKS } from '../../../shared/banks.ts';
import { CurrencySelect, CurrencyTag, Picker, RegionSelect } from '../components/Picker.tsx';
import { t } from '../../../shared/i18n.ts';
import { tx } from '../i18n.ts';
import { useMoneyPair } from '../components/MoneyPair.tsx';

function RunwayCard({
  r,
  today,
  state,
  flat,
  detailsOnly,
  bare,
}: {
  r: Runway;
  today: string;
  state: AppState;
  flat?: boolean;
  detailsOnly?: boolean;
  bare?: boolean;
}) {
  // 大字 / 小字金额跟随显示货币设置
  const pair = useMoneyPair(state);
  const m = r.method;
  const targetCard = r.depletesToMethodId ? state.methods.find((x) => x.id === r.depletesToMethodId) : undefined;
  const endDay = r.runsOutOn ?? r.depletesOn;
  const daysLeft = endDay ? diffDays(today, endDay) : Infinity;
  const pct = r.incomplete || (r.monthlyDrain <= 0 && !r.shortfall && !r.depletesOn) ? 0 : Math.min(100, (Math.min(daysLeft, 365) / 365) * 100);
  const tone = r.shortfall ? (daysLeft <= 7 ? 'out' : daysLeft <= (m.lowRunwayDays ?? 30) ? 'low' : '') : r.depletesOn ? 'deplete' : '';
  const bal = pair(r.current, m.currency, { plain: true });
  const body = (
    <div className="runway">
      {!bare && (
        <div className="rw-top">
          <MethodMark m={m} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600 }}>{methodLabel(state.methods, { ...m, last4: undefined })}</div>
            {!detailsOnly && !(r.monthlyDrain <= 0 && r.depletesOn) && (
              <div className="muted" style={{ fontSize: 'var(--fs-1)' }}>
                {t('wallet.runway.drain', { amount: formatTotal(r.partial.monthlyDrain, m.currency, { direction: -1, compact: true }) })}
              </div>
            )}
          </div>
          {!detailsOnly && (
            <div style={{ textAlign: 'right' }}>
              <div className="rw-bal">{r.partial.current.incomplete ? formatTotal(r.partial.current, m.currency) : bal.main}</div>
              {!r.partial.current.incomplete && bal.alt && (
                <div className="soft" style={{ fontSize: 'var(--fs-1)' }}>
                  {bal.alt}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      <div className={`rw-track ${tone}`}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <div className="rw-scale">
        <span>{t('wallet.runway.scale.today')}</span>
        <span>{t('wallet.runway.scale.m3')}</span>
        <span>{t('wallet.runway.scale.m6')}</span>
        <span>{t('wallet.runway.scale.m9')}</span>
        <span>{t('wallet.runway.scale.y1')}</span>
      </div>
      <div className="rw-note">
        {/* 缺汇率时月消耗、余额推演算不出：说明不完整，不说「够用」 */}
        {r.incomplete ? (
          totalNote(r.partial.topUp12m)
        ) : r.monthlyDrain <= 0 && !r.shortfall && !r.depletesOn ? (
          t('wallet.runway.noSubs')
        ) : r.shortfall && r.coveredCharges === 0 ? (
          <>
            {tx('wallet.runway.shortNow', {
              date: <b>{cnDateAuto(r.shortfall.date, today)}</b>,
              rel: relDays(daysLeft),
              name: r.shortfall.sub.name,
              amount: money(r.shortfall.amount, r.shortfall.currency),
              topup: <b>{money(r.topUp12m, m.currency, { compact: true })}</b>,
            })}
          </>
        ) : r.shortfall && r.topUp12m > 0 ? (
          <>
            {tx('wallet.runway.shortLater', {
              periods: <b>{t('wallet.runway.periods', { count: r.coveredCharges })}</b>,
              date: <b>{cnDateAuto(r.shortfall.date, today)}</b>,
              rel: relDays(daysLeft),
              name: r.shortfall.sub.name,
              topup: <b>{money(r.topUp12m, m.currency, { compact: true })}</b>,
            })}
          </>
        ) : r.depletesOn && r.depletesCharge && targetCard ? (
          <>
            {tx(r.depletesMode === 'whole' ? 'wallet.runway.skipsWhole' : 'wallet.runway.depletes', {
              date: <b>{cnDateAuto(r.depletesOn, today)}</b>,
              rel: relDays(daysLeft),
              name: r.depletesCharge.sub.name,
              card: <b>{methodLabel(state.methods, targetCard)}</b>,
            })}
          </>
        ) : (
          <>{tx('wallet.runway.ok', { periods: <b>{t('wallet.runway.periods', { count: r.coveredCharges })}</b> })}</>
        )}
      </div>
    </div>
  );
  return flat ? body : <div className="card">{body}</div>;
}

/** 扣款推演只列到余额第一次变成负数的那一期，之后都不够扣，没必要再列 */
function projRows(r: Runway) {
  const first = r.upcoming.findIndex((c) => c.balanceAfter < 0);
  return first < 0 ? r.upcoming.slice(0, 10) : r.upcoming.slice(0, Math.min(first + 1, 10));
}
function projFoot(r: Runway, m: PaymentMethod): string | undefined {
  // 列表截断在不足那一期之前（如余额到期后才断供）时，不能说「之后都不够扣」
  const rows = projRows(r);
  if (!r.shortfall || !(rows[rows.length - 1]?.balanceAfter < 0)) return undefined;
  return t('wallet.runway.projFoot', { amount: money(r.topUp12m, m.currency, { compact: true }) });
}

interface PocketPreset {
  key: string;
  name: string;
  role: 'stored' | 'credit';
  shortfall?: 'split' | 'whole';
  migrateParentBalance?: boolean;
}

/** 钱包里常见的余额与额度，点一下就能添加 */
function walletPocketPresets(kind: MethodKind): PocketPreset[] {
  if (kind === 'wechat') {
    return [
      { key: 'cash', name: t('wallet.pocket.preset.wechatCash'), role: 'stored', shortfall: 'whole', migrateParentBalance: true },
      { key: 'lqt', name: t('wallet.pocket.preset.wechatMiniFund'), role: 'stored', shortfall: 'whole' },
      { key: 'fenfu', name: t('wallet.pocket.preset.wechatFenfu'), role: 'credit' },
    ];
  }
  if (kind === 'alipay') {
    return [
      { key: 'bal', name: t('wallet.pocket.preset.alipayBalance'), role: 'stored', shortfall: 'whole', migrateParentBalance: true },
      { key: 'yeb', name: t('wallet.pocket.preset.alipayYuebao'), role: 'stored', shortfall: 'whole' },
      { key: 'hb', name: t('wallet.pocket.preset.alipayHuabei'), role: 'credit' },
    ];
  }
  if (kind === 'paypal') {
    return [
      { key: 'bal', name: t('wallet.pocket.preset.paypalBalance'), role: 'stored', shortfall: 'split', migrateParentBalance: true },
      { key: 'credit', name: t('wallet.pocket.preset.paypalCredit'), role: 'credit' },
    ];
  }
  return [];
}

/** 新建某一层的账户时先选中哪个类型：钱包优先选还没有的那个平台 */
function firstKind(layer: MethodLayer, methods: readonly PaymentMethod[]): MethodKind {
  const kinds = (Object.keys(KIND_LABEL) as MethodKind[]).filter((k) => KIND_LAYER[k] === layer);
  return (layer === 'wallet' && kinds.find((k) => !methods.some((m) => m.kind === k))) || kinds[0];
}

export function Wallet({ state, today, onOpen }: { state: AppState; today: string; onOpen: (s: Subscription) => void }) {
  const [edit, setEdit] = useState<PaymentMethod | null>(null);
  const [topup, setTopup] = useState<{ m: PaymentMethod; current: number } | null>(null);
  const [reroute, setReroute] = useState<PaymentMethod | null>(null);
  const [changing, setChanging] = useState<Subscription | null>(null);
  // 从一个账户点进它的来源或余额时叠着开，返回时回到上一个
  const [openStack, setOpenStack] = useState<string[]>([]);
  const ro = !!state.readonly;
  const [sorting, setSorting] = useState(false);
  const live = useMemo(() => liveSubs(state, today), [state, today]);
  const runways = useMemo(() => runwaysFor(state, today), [state, today]);
  const ledger = useMemo(() => stackLedger(state, live, today, runways), [state, live, today, runways]);
  const unassigned = useMemo(() => missingMethods(state, today), [state, today]);
  const sharedCount = state.subscriptions.filter((s) => s.share).length;
  const pushOpen = (id: string) => setOpenStack((prev) => (prev.at(-1) === id ? prev : [...prev.filter((x) => x !== id), id]));
  const popOpen = () => setOpenStack((prev) => prev.slice(0, -1));
  /** 弹窗里顺着链路走到另一个账户：在同一个弹窗里换，不再叠一层 */
  const swapOpen = (id: string) => setOpenStack((prev) => [...prev.slice(0, -1).filter((x) => x !== id), id]);
  const add = () => setEdit({ id: uid(), name: '', kind: firstKind('fund', state.methods), currency: state.settings.baseCurrency });
  const accountCount = state.methods.filter((m) => !parentWalletOf(state.methods, m)).length;
  // 有余额、而且有钱要从里面扣的账户，才写还能撑多久
  const draining = state.methods.flatMap((m) => {
    const r = runways.get(m.id);
    return r && (r.monthlyDrain > 0 || !Number.isFinite(r.monthlyDrain) || !!r.depletesOn) ? [r] : [];
  });
  // 层内换了顺序，别的层和钱包里的余额留在原来的位置
  const reorder = (ids: string[]) => {
    const moved = [...ids];
    run(() => reorderMethods(state.methods.map((m) => (ids.includes(m.id) ? moved.shift()! : m.id))), t('wallet.orderSaved'));
  };

  return (
    <>
      <Toolbar
        title={t('wallet.title')}
        sub={accountCount > 0 ? t('wallet.sub', { count: accountCount }) : undefined}
        onAdd={ro ? undefined : () => add()}
        addLabel={t('wallet.add')}
      >
        {!ro && (
          <button className="btn primary d-only" onClick={() => add()}>
            <Icon name="plus" /> {t('wallet.add')}
          </button>
        )}
      </Toolbar>
      <div className="page fade-in stack">
        {state.methods.length === 0 ? (
          <EmptyState kind="wallet" size="hero" title={t('wallet.sub', { count: 0 })} />
        ) : (
          <WalletStack
            state={state}
            today={today}
            live={live}
            ledger={ledger}
            runways={runways}
            onOpenMethod={pushOpen}
            onOpenSub={onOpen}
            onChange={ro ? undefined : setChanging}
            onBind={ro ? undefined : setEdit}
            onTopup={ro ? undefined : (m, current) => setTopup({ m, current })}
            onSort={ro ? undefined : () => setSorting(true)}
          />
        )}

        {draining.length > 0 && (
          <Group title={t('wallet.runwayGroup')}>
            {draining.map((r) => (
              <div key={r.method.id} className="cell" style={{ display: 'block', padding: '14px 16px' }}>
                <RunwayCard r={r} today={today} state={state} flat />
              </div>
            ))}
          </Group>
        )}

        {/* 没有合租时不占位置，入口仍在侧栏 */}
        {sharedCount > 0 && (
          <Group>
            <Cell
              label={
                <span className="row">
                  <Icon name="car" />
                  {t('wallet.family')}
                </span>
              }
              onClick={() => go('family')}
            >
              {t('wallet.familyCount', { count: sharedCount })}
            </Cell>
          </Group>
        )}

        {unassigned.length > 0 && (
          <Group title={t('wallet.unassigned', { count: unassigned.length })}>
            {unassigned.map(({ sub: s, phases }) => (
              <Cell
                key={s.id}
                label={
                  <span className="row">
                    <SubIcon sub={s} size={28} />
                    {s.name}
                  </span>
                }
                sub={s.account}
                onClick={() => onOpen(s)}
              >
                <span className="assign-charges">
                  {phases.map((p) => (
                    <span key={p.start}>
                      {cnDateAuto(p.date, today)} <strong>{money(p.amount, p.currency)}</strong>
                    </span>
                  ))}
                </span>
              </Cell>
            ))}
          </Group>
        )}
      </div>

      {openStack
        .map((id) => state.methods.find((m) => m.id === id))
        .filter((m): m is PaymentMethod => !!m)
        .map((m, i) => (
          <MethodSheet
            // 顺着链路换账户时是同一个弹窗，卡片才能从原来的位置移过去
            key={i}
            m={m}
            state={state}
            today={today}
            runway={runways.get(m.id)}
            runways={runways}
            live={live}
            ledger={ledger}
            onClose={popOpen}
            onEdit={() => setEdit(m)}
            onAddPocket={(preset) => setEdit(preset)}
            onTopup={(target, current) => setTopup({ m: target, current })}
            onReroute={() => setReroute(m)}
            onChange={state.readonly ? undefined : setChanging}
            onOpenMethod={pushOpen}
            onSwap={swapOpen}
            onOpen={(s) => {
              setOpenStack([]);
              onOpen(s);
            }}
          />
        ))}
      {edit && <MethodEditor m={edit} state={state} onClose={() => setEdit(null)} />}
      {topup && <TopupSheet m={topup.m} current={topup.current} today={today} onClose={() => setTopup(null)} />}
      {sorting && <OrderSheet methods={state.methods} onOrder={reorder} onClose={() => setSorting(false)} />}
      {reroute && <RerouteSheet source={reroute} state={state} today={today} onClose={() => setReroute(null)} />}
      {changing && <RouteSheet sub={changing} state={state} today={today} onClose={() => setChanging(null)} />}
    </>
  );
}

/** 供订阅详情等弹窗按需叠开账户详情或充值弹窗，共用同一套下钻栈与编辑器 */
export function MethodSheetHost({
  initialMethodId,
  initialTopup,
  state,
  today,
  onOpenSub,
  onClose,
}: {
  initialMethodId?: string;
  initialTopup?: { m: PaymentMethod; current: number };
  state: AppState;
  today: string;
  onOpenSub?: (s: Subscription) => void;
  onClose: () => void;
}) {
  const [openStack, setOpenStack] = useState<string[]>(() => (initialMethodId ? [initialMethodId] : []));
  const [edit, setEdit] = useState<PaymentMethod | null>(null);
  const [topup, setTopup] = useState<{ m: PaymentMethod; current: number } | null>(() => initialTopup ?? null);
  const [reroute, setReroute] = useState<PaymentMethod | null>(null);
  const live = useMemo(() => liveSubs(state, today), [state, today]);
  const runways = useMemo(() => runwaysFor(state, today), [state, today]);
  const ledger = useMemo(() => stackLedger(state, live, today, runways), [state, live, today, runways]);
  const [changing, setChanging] = useState<Subscription | null>(null);
  const pushOpen = (id: string) => setOpenStack((prev) => (prev.at(-1) === id ? prev : [...prev.filter((x) => x !== id), id]));
  const swapOpen = (id: string) => setOpenStack((prev) => [...prev.slice(0, -1).filter((x) => x !== id), id]);
  const popOpen = () => {
    setOpenStack((prev) => {
      const next = prev.slice(0, -1);
      if (next.length === 0) queueMicrotask(onClose);
      return next;
    });
  };
  return (
    <>
      {openStack
        .map((id) => state.methods.find((m) => m.id === id))
        .filter((m): m is PaymentMethod => !!m)
        .map((m, i) => (
          <MethodSheet
            // 顺着链路换账户时是同一个弹窗，卡片才能从原来的位置移过去
            key={i}
            m={m}
            state={state}
            today={today}
            runway={runways.get(m.id)}
            runways={runways}
            live={live}
            ledger={ledger}
            onClose={popOpen}
            onEdit={() => setEdit(m)}
            onAddPocket={(preset) => setEdit(preset)}
            onTopup={(target, current) => setTopup({ m: target, current })}
            onReroute={() => setReroute(m)}
            onChange={state.readonly ? undefined : setChanging}
            onOpenMethod={pushOpen}
            onSwap={swapOpen}
            onOpen={(s) => {
              setOpenStack([]);
              onClose();
              onOpenSub?.(s);
            }}
          />
        ))}
      {edit && <MethodEditor m={edit} state={state} onClose={() => setEdit(null)} />}
      {topup && (
        <TopupSheet
          m={topup.m}
          current={topup.current}
          today={today}
          onClose={() => {
            setTopup(null);
            if (openStack.length === 0) onClose();
          }}
        />
      )}
      {reroute && <RerouteSheet source={reroute} state={state} today={today} onClose={() => setReroute(null)} />}
      {changing && <RouteSheet sub={changing} state={state} today={today} onClose={() => setChanging(null)} />}
    </>
  );
}

/** 详情头部的小按钮，与订阅详情的 .dt-act 共用同一套响应式收缩规则 */
function SheetAct({
  icon,
  label,
  onClick,
  href,
  round,
  primary,
}: {
  icon: React.ReactNode;
  label: string;
  onClick?: () => void;
  href?: string;
  round?: boolean;
  primary?: boolean;
}) {
  const inner = (
    <>
      <i className="dt-act-i">{icon}</i>
      <span className="dt-act-l">{label}</span>
    </>
  );
  const cls = `${round ? 'icon-btn dt-round' : 'btn dt-act'} ${primary ? 'primary' : ''}`;
  return href ? (
    <a className={cls} href={href} target="_blank" rel="noreferrer" title={label} aria-label={label}>
      {inner}
    </a>
  ) : round ? (
    <IconButton className="dt-round" onClick={onClick} title={label} aria-label={label}>
      {inner}
    </IconButton>
  ) : (
    <button type="button" className={cls} onClick={onClick} title={label} aria-label={label}>
      {inner}
    </button>
  );
}

function MethodSheet({
  m,
  state,
  today,
  runway,
  runways,
  live: liveAll,
  ledger,
  onClose,
  onEdit,
  onAddPocket,
  onTopup,
  onReroute,
  onChange,
  onOpenMethod,
  onSwap,
  onOpen,
}: {
  m: PaymentMethod;
  state: AppState;
  today: string;
  runway?: Runway;
  runways: Map<string, Runway>;
  live: Subscription[];
  ledger: StackLedger;
  onClose: () => void;
  onEdit: () => void;
  onAddPocket: (preset: PaymentMethod) => void;
  onTopup: (target: PaymentMethod, current: number) => void;
  onReroute: () => void;
  onChange?: (s: Subscription) => void;
  /** 叠开另一个账户 */
  onOpenMethod: (id: string) => void;
  /** 顺着链路换成另一个账户，不叠弹窗 */
  onSwap: (id: string) => void;
  onOpen: (s: Subscription) => void;
}) {
  const pair = useMoneyPair(state);
  const baseCcy = state.settings.baseCurrency;
  const r = runway ?? runwayFor(m, state, today);
  const parent = parentWalletOf(state.methods, m);
  const pockets = subPocketsOf(state.methods, m.id);
  const ids = accountIds(state.methods, m);
  const layer = layerOf(m);
  const region = methodRegion(m);
  const canBalance = isStoredBalancePool(m) && pockets.length === 0;
  const stopped = (s: Subscription) => isStopped(effectiveStatus(bundleView(s, state.subscriptions), today));
  const routeOf = (s: Subscription) => paymentRouteAt(currentPhase(bundleView(s, state.subscriptions), today), today);
  // 正在扣款的都在支付链路里；这里是走这个账户、但现在不从它扣钱的：买断、还没开始、替别人付的，已停的排在后面
  const charging = new Set([...ledger.entries.values()].map((e) => e.sub.id));
  const others = state.subscriptions.filter((s) => !charging.has(s.id) && touches(routeOf(s), ids)).sort((a, b) => Number(stopped(a)) - Number(stopped(b)));
  const live = liveAll.filter((s) => !s.proxy);
  const touchedViews = live.flatMap((sub) =>
    payingViews(sub, state, today)
      .map((view) => ({ sub, view, route: paymentRouteAt(view, today) }))
      .filter((x) => touches(x.route, ids)),
  );
  const liveCount = new Set(touchedViews.map((x) => x.sub.id)).size;
  const directSubs = new Set(touchedViews.filter((x) => routeStops(state.methods, x.route).length <= 1).map((x) => x.sub.id)).size;
  const viaSubs = Math.max(0, liveCount - directSubs);
  const allPays = touchedViews.length > 0 && touchedViews.every((x) => ids.has(terminalFundingId(x.route) ?? ''));
  const monthlyInMethod =
    allPays && !isChannelMethod(m)
      ? sumTotals(live.map((s) => monthlyTotalByBasis(state, s, today, m.id, 'funding', false, m.currency)))
      : sumTotals(touchedViews.map((x) => monthlyTotal(state, x.view, today, undefined, false, m.currency)));
  const monthlyInBase = sumTotals(touchedViews.map((x) => monthlyTotal(state, x.view, today)));
  const ledgerTotalBase = sumTotals(live.map((s) => monthlyTotal(state, bundleView(s, state.subscriptions), today)));
  const sharePct =
    !monthlyInBase.incomplete && !ledgerTotalBase.incomplete && ledgerTotalBase.value > 0 && monthlyInBase.value > 0
      ? Math.round((monthlyInBase.value / ledgerTotalBase.value) * 100)
      : undefined;
  const nextDue = touchedViews
    .map((x) => {
      const date = nextCharge(x.view, today);
      return date ? { date, sub: x.sub, price: currentPrice(x.view, today), currency: x.view.currency } : undefined;
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const showPocketsGroup = !parent && (pockets.length > 0 || isWalletContainerKind(m.kind));
  const missingPresets = showPocketsGroup
    ? walletPocketPresets(m.kind).filter((p) => !pockets.some((ex) => ex.name.toLowerCase() === p.name.toLowerCase()))
    : [];
  const ro = !!state.readonly;

  // 钱包子资金池的余额汇总（全部与钱包同币种时展示在指标卡）
  const pocketRunways = pockets.map((p) => ({ p, r: runways.get(p.id) })).filter((x): x is { p: PaymentMethod; r: Runway } => !!x.r);
  const samePocketCcy = pocketRunways.length > 0 && pocketRunways.every((x) => x.p.currency === m.currency);
  const pocketBalanceTotal = samePocketCcy ? sumTotals(pocketRunways.map((x) => x.r.partial.current)) : undefined;

  /** 平时的扣款来源；关联订阅走的就是它时，行里不再重复写 */
  const usualSource = routeStops(state.methods, resolveDefaultRoute(state.methods, m.id)).slice(1).map(stopLabel).join(' › ');
  const perMonth = (total: FxTotal, ccy: string) =>
    total.incomplete || total.value > 0 ? (
      <span className="wm-node-amt">
        {formatTotal(total, ccy, { direction: -1, compact: true })}
        <small>/{t('report.per.month')}</small>
      </span>
    ) : null;

  // 指标卡数据：直接传数组给 MetricCards（不套 Fragment），确保 data-count 准确，手机端按 2×2 排布
  const expiry = r ? liveExpiry(m, today) : undefined;
  const balDisplay = r ? pair(r.current, m.currency, { plain: true }) : undefined;
  const targetDeplete = r?.depletesToMethodId ? state.methods.find((x) => x.id === r.depletesToMethodId) : undefined;
  const short30 = r?.shortfall ? shortWithin(r, today, Math.max(30, m.lowRunwayDays ?? 0)) : 0;
  const showMetrics = !!r || liveCount > 0 || !!pocketBalanceTotal;
  const monthlyNote = copyParts(
    [
      sharePct != null && sharePct > 0 ? t('wallet.flow.share', { pct: sharePct }) : '',
      m.currency !== baseCcy && !monthlyInBase.incomplete && monthlyInBase.value > 0
        ? `≈ ${formatTotal(monthlyInBase, baseCcy, { direction: -1, compact: true })}`
        : '',
    ]
      .filter(Boolean)
      .join('\n'),
  );
  const breakdownNote =
    directSubs > 0 && viaSubs > 0
      ? t('wallet.sheet.directVia', { direct: directSubs, via: viaSubs })
      : directSubs > 0
        ? t('wallet.sheet.allDirect')
        : viaSubs > 0
          ? t('wallet.sheet.allVia')
          : undefined;
  const runwayDepleteNote =
    r?.depletesOn && targetDeplete
      ? r.depletesMode === 'whole' && r.depletesCharge
        ? t('wallet.runway.skipsWholeShort', {
            date: cnDateAuto(r.depletesOn, today),
            name: r.depletesCharge.sub.name,
            card: targetDeplete.name,
          })
        : t('wallet.runway.depletesShort', { date: cnDateAuto(r.depletesOn, today), card: targetDeplete.name })
      : undefined;
  const metricCells = r
    ? [
        <Metric
          key="bal"
          label={t('wallet.card.balance')}
          value={r.partial.current.incomplete ? formatTotal(r.partial.current, m.currency) : balDisplay!.main}
          valueClassName={r.shortfall ? 'loss' : undefined}
          note={
            copyParts(
              [
                !r.partial.current.incomplete && balDisplay?.alt ? balDisplay.alt : '',
                expiry ? `${t('wallet.editor.expires')} ${cnDateAuto(expiry, today)}` : '',
              ]
                .filter(Boolean)
                .join('\n'),
            ) || undefined
          }
        />,
        <Metric
          key="mo"
          label={t('wallet.card.monthlySpend')}
          value={<FxAmount total={r.monthlyDrain > 0 ? r.partial.monthlyDrain : monthlyInMethod} direction={-1} ccy={m.currency} />}
          note={monthlyNote || undefined}
        />,
        <Metric
          key="rw"
          label={t('wallet.sheet.runway')}
          value={
            r.incomplete
              ? '—'
              : r.shortfall
                ? r.coveredCharges === 0
                  ? t('wallet.card.low')
                  : t('wallet.card.periodsLeft', { count: r.coveredCharges })
                : r.depletesOn && targetDeplete
                  ? r.coveredCharges
                    ? t('wallet.card.periodsLeft', { count: r.coveredCharges })
                    : cnDateAuto(r.depletesOn, today)
                  : r.monthlyDrain > 0
                    ? t('wallet.card.enough')
                    : t('wallet.card.noCharges')
          }
          valueClassName={
            r.incomplete ? undefined : r.shortfall ? (r.coveredCharges === 0 ? 'loss' : 'warn') : !r.depletesOn && r.monthlyDrain > 0 ? 'gain' : undefined
          }
          note={
            r.incomplete
              ? totalNote(r.partial.topUp12m)
              : r.shortfall
                ? short30 > 0
                  ? t('wallet.flow.need', { amount: money(short30, m.currency, { compact: true }) })
                  : cnDateAuto(r.shortfall.date, today)
                : runwayDepleteNote
                  ? runwayDepleteNote
                  : r.monthlyDrain > 0
                    ? t('wallet.runway.periods', { count: r.coveredCharges })
                    : undefined
          }
        />,
        nextDue ? (
          <Metric
            key="next"
            label={t('detail.ev.next')}
            value={<span className="wm-nowrap">{cnDateAuto(nextDue.date, today)}</span>}
            note={copyParts([nextDue.sub.name, money(nextDue.price, nextDue.currency)].join('\n'))}
          />
        ) : (
          <Metric key="subs" label={t('wallet.flow.subs')} value={t('wallet.card.subs', { count: liveCount })} note={breakdownNote} />
        ),
      ]
    : [
        <Metric
          key="mo"
          label={allPays ? t('wallet.card.monthlySpend') : t('wallet.sheet.monthlyThrough')}
          value={<FxAmount total={monthlyInMethod} direction={-1} ccy={m.currency} />}
          note={monthlyNote || undefined}
        />,
        pocketBalanceTotal ? (
          <Metric
            key="pbal"
            label={t('wallet.sheet.pocketBalance')}
            value={formatTotal(pocketBalanceTotal, m.currency, { compact: true })}
            note={pocketRunways.map((x) => x.p.name).join(' / ')}
          />
        ) : !monthlyInMethod.incomplete && monthlyInMethod.value > 0 ? (
          <Metric
            key="yr"
            label={t('wallet.sheet.yearlyEst')}
            value={<FxAmount total={scaleTotal(monthlyInMethod, 12)} direction={-1} ccy={m.currency} />}
            note={
              m.currency !== baseCcy && !monthlyInBase.incomplete && monthlyInBase.value > 0
                ? `≈ ${formatTotal(scaleTotal(monthlyInBase, 12), baseCcy, { direction: -1, compact: true })}`
                : undefined
            }
          />
        ) : null,
        nextDue ? (
          <Metric
            key="next"
            label={t('detail.ev.next')}
            value={<span className="wm-nowrap">{cnDateAuto(nextDue.date, today)}</span>}
            note={copyParts([nextDue.sub.name, money(nextDue.price, nextDue.currency)].join('\n'))}
          />
        ) : null,
        <Metric key="subs" label={t('wallet.flow.subs')} value={t('wallet.card.subs', { count: liveCount })} note={breakdownNote} />,
      ].filter(Boolean);
  const anyStoredPocket = !ro && pockets.some((p) => isStoredBalancePool(p));

  const linked = (s: Subscription) => {
    const vs = bundleView(s, state.subscriptions);
    const cur = currentPhase(vs, today);
    const route = routeOf(s);
    const stops = routeStops(state.methods, route);
    // 只写这一行特有的走法：用了哪项余额、经过谁、不走平时的来源时从哪扣；当前账户和平时的来源上面已经写过
    const at = stops.findIndex((x) => ids.has(x.method.id) || (!!x.pocket && ids.has(x.pocket.id)));
    const pocket = stops[at]?.pocket;
    const source = stops
      .slice(at + 1)
      .map(stopLabel)
      .join(' › ');
    const path = [
      pocket && pocket.id !== m.id ? pocket.name : '',
      at > 0
        ? t('wallet.runway.viaTag', {
            name: stops
              .slice(0, at)
              .map((x) => unbreakable(stopLabel(x)))
              .join(' › '),
          })
        : '',
      source && source !== usualSource ? t('wallet.card.from', { name: source }) : '',
    ].filter(Boolean);
    const isEnd = stopped(s);
    const st = effectiveStatus(vs, today);
    const due = !isEnd ? nextCharge(cur, today) : undefined;
    const isShort = !isEnd && chargeShort(r, s.id, due);
    return (
      <button key={s.id} type="button" className={`wm-sub-row ${isEnd ? 'stopped' : ''}`} onClick={() => onOpen(s)}>
        <SubIcon sub={s} size={32} />
        <span className="wm-row-main">
          <span className="wm-row-top">
            <b>{s.name}</b>
            {isEnd && <span className="dt-badge">{t(`list.status.${st}`)}</span>}
            {!isEnd && st === 'ending' && <span className="dt-badge warn">{t('list.status.ending')}</span>}
          </span>
          {(due || path.length > 0) && (
            <span className="wm-row-meta">
              {due && (
                <span className={isShort ? 'short' : undefined}>
                  {cnDateAuto(due, today)}
                  {isShort && ` ${t('wallet.card.low')}`}
                </span>
              )}
              {path.map((x) => (
                <span key={x}>{x}</span>
              ))}
            </span>
          )}
        </span>
        <span className="wm-sub-price">
          <b>{money(currentPrice(vs, today), cur.currency)}</b>
          <small>{cycleLabel(cur.cycle)}</small>
        </span>
        <Icon name="right" size={12} className="wm-row-go" />
      </button>
    );
  };
  const startPresetPocket = (preset?: PocketPreset) => {
    const moving = !!preset?.migrateParentBalance && m.balance != null;
    const shortfall = (moving && m.balanceShortfallMode) || preset?.shortfall;
    const role = preset?.role ?? 'stored';
    onAddPocket({
      id: uid(),
      name: preset?.name ?? '',
      kind: m.kind,
      currency: m.currency,
      parentId: m.id,
      poolRole: role,
      // 国内钱包的余额不够时整笔换一个来源，不拆着付；选了什么就存什么，不靠缺省值
      ...(role === 'stored' ? { balanceShortfallMode: shortfall ?? 'whole' } : {}),
      ...(moving
        ? {
            balance: m.balance,
            balanceAsOf: m.balanceAsOf ?? today,
            balanceExpires: liveExpiry(m, today),
            ...(m.lowRunwayDays != null ? { lowRunwayDays: m.lowRunwayDays } : {}),
            ...(m.defaultFundingId ? { defaultFundingId: m.defaultFundingId } : {}),
          }
        : {}),
    });
  };
  const titleText = methodLabel(state.methods, { ...m, last4: undefined });

  return (
    <DetailSheet label={titleText} onClose={onClose}>
      <div className="dt wm-detail">
        <DetailHead
          icon={<MethodMark m={m} size={48} flag={false} />}
          title={unbreakable(titleText)}
          badge={
            <>
              <span className="dt-badge">
                {parent ? t(isCreditPool(m) ? 'wallet.pocket.roleCredit' : 'wallet.pocket.roleStored') : t(`wallet.layer.${layer}`)}
              </span>
              {r?.shortfall && (
                <span className="dt-badge dot bad">
                  <i />
                  {t('wallet.card.low')}
                </span>
              )}
            </>
          }
          meta={
            <>
              {parent && (
                <button type="button" className="dt-link wm-parent-link" onClick={() => onOpenMethod(parent.id)}>
                  {parent.name} ›
                </button>
              )}
              {m.name.trim() !== KIND_LABEL[m.kind] && !parent && <span>{KIND_LABEL[m.kind]}</span>}
              <b>{m.currency}</b>
              {m.last4 && <b>•••• {m.last4}</b>}
              {m.network && <NetworkMark network={m.network} height={15} />}
              {region && <RegionTag cc={region} />}
              {m.cashback ? <span className="dt-badge ok">{t('wallet.card.cashback', { pct: m.cashback })}</span> : null}
              {m.kind === 'phone' && m.phone && <span>{m.phone}</span>}
            </>
          }
          actions={
            !ro && (
              <>
                {liveCount > 0 && state.methods.length > 1 && (
                  <SheetAct icon={<Icon name="swap" size={15} />} label={t('wallet.rebind.title')} onClick={onReroute} />
                )}
                {m.url && !BALANCE_KINDS.includes(m.kind) && (
                  <SheetAct round icon={<Icon name="link" size={15} />} label={t('wallet.sheet.site')} href={m.url} />
                )}
                <SheetAct primary={!r?.shortfall} icon={<Icon name="edit" size={15} />} label={t('wallet.sheet.edit')} onClick={onEdit} />
                {(r || canBalance) && (
                  <SheetAct
                    primary={!!r?.shortfall}
                    icon={<Icon name="plus" size={15} />}
                    label={r ? t('wallet.sheet.goTopup') : t('wallet.sheet.setBalance')}
                    onClick={() => onTopup(m, r?.current ?? 0)}
                  />
                )}
              </>
            )
          }
          onClose={onClose}
        />

        <div className="dt-body dt-flow">
          {showMetrics && (
            <Panel className="dt-metrics metric-stack">
              <MetricCards inline>{metricCells}</MetricCards>
            </Panel>
          )}

          <Panel
            title={t('wallet.sheet.chain')}
            className="wm-stage-panel"
            aside={
              !ro &&
              state.methods.length > 1 &&
              (liveCount > 0 || canHaveDefaultFunding(m)) && (
                <button type="button" className="dt-link" onClick={liveCount > 0 ? onReroute : onEdit}>
                  {t('wallet.rebind.title')} ›
                </button>
              )
            }
          >
            <Stage
              state={state}
              today={today}
              ledger={ledger}
              live={liveAll}
              runways={runways}
              selected={m.id}
              onSelect={onSwap}
              onOpenSub={onOpen}
              onChange={onChange}
              onBind={ro ? undefined : onEdit}
              compact
            />
          </Panel>

          {r && (
            <Panel
              title={t('wallet.runwayGroup')}
              aside={
                !ro && (
                  <button type="button" className="dt-link" onClick={() => onTopup(m, r.current)}>
                    {t('wallet.sheet.topup')} ›
                  </button>
                )
              }
            >
              <RunwayCard r={r} today={today} state={state} flat detailsOnly bare />
              {expiry && (
                <div className="wm-expiry-row">
                  <span>
                    {t('wallet.editor.expires')} <b>{cnDateAuto(expiry, today)}</b>
                  </span>
                  {r.expiring && (
                    <span className="wm-expiry-forfeit">
                      {t('wallet.sheet.forfeit')} <b>{money(r.expiring.amount, m.currency, { compact: true })}</b>
                    </span>
                  )}
                </div>
              )}
            </Panel>
          )}

          {showPocketsGroup && (pockets.length > 0 || !ro) && (
            <Panel title={t('wallet.pocket.group')} className="wm-pockets-panel">
              {pockets.length > 0 && (
                <div className="wm-pockets-list">
                  {pockets.map((p) => {
                    const pr = runways.get(p.id);
                    const next = p.defaultFundingId ? state.methods.find((x) => x.id === p.defaultFundingId) : undefined;
                    const pSubsCount = live.filter((s) => payingViews(s, state, today).some((v) => touches(paymentRouteAt(v, today), new Set([p.id])))).length;
                    const pMonthly = sumTotals(live.map((s) => monthlyTotalByBasis(state, s, today, p.id, 'funding', false, p.currency)));
                    const pEnd = pr?.runsOutOn ?? pr?.depletesOn;
                    const pDays = pEnd ? diffDays(today, pEnd) : Infinity;
                    const pPct =
                      !pr || pr.incomplete || (pr.monthlyDrain <= 0 && !pr.shortfall && !pr.depletesOn) ? 0 : Math.min(100, (Math.min(pDays, 365) / 365) * 100);
                    const pTone = pr?.shortfall ? (pDays <= 7 ? 'out' : pDays <= (p.lowRunwayDays ?? 30) ? 'low' : '') : '';
                    const pRunwayLabel = pr
                      ? pr.shortfall
                        ? pr.coveredCharges === 0
                          ? t('wallet.card.low')
                          : t('wallet.card.periodsLeft', { count: pr.coveredCharges })
                        : pr.depletesOn
                          ? pr.coveredCharges
                            ? t('wallet.card.periodsLeft', { count: pr.coveredCharges })
                            : cnDateAuto(pr.depletesOn, today)
                          : pr.monthlyDrain > 0
                            ? t('wallet.card.enough')
                            : undefined
                      : undefined;
                    return (
                      <div key={p.id} className="wm-pocket-item">
                        <button type="button" className="wm-pocket-main" onClick={() => onOpenMethod(p.id)}>
                          <span className="wm-row-main">
                            <b>{p.name}</b>
                            <span className="wm-row-meta">
                              {isCreditPool(p) && <span>{t('wallet.pocket.roleCredit')}</span>}
                              {pSubsCount > 0 && <span>{t('wallet.card.subs', { count: pSubsCount })}</span>}
                              {next && (
                                <span>{t('wallet.pocket.fallbackHint', { card: methodLabel(state.methods, next).replace('•••• ', '••••\u00a0') })}</span>
                              )}
                            </span>
                          </span>
                          <span className="wm-pocket-val">
                            {pr ? (
                              <b>{formatTotal(pr.partial.current, p.currency, { compact: true })}</b>
                            ) : pMonthly.incomplete || pMonthly.value > 0 ? (
                              perMonth(pMonthly, p.currency)
                            ) : (
                              <small>{t(isCreditPool(p) ? 'wallet.flow.idle' : 'wallet.card.noBalance')}</small>
                            )}
                            {pRunwayLabel && <small className={pTone}>{pRunwayLabel}</small>}
                          </span>
                          <Icon name="right" size={12} className="wm-row-go" />
                          {pr && (pr.monthlyDrain > 0 || pr.shortfall || pr.depletesOn) && (
                            <span className={`wm-mini-track ${pTone}`} aria-hidden="true">
                              <i style={{ width: `${pPct}%` }} />
                            </span>
                          )}
                        </button>
                        {!ro && isStoredBalancePool(p) ? (
                          <IconButton
                            onClick={() => onTopup(p, pr?.current ?? 0)}
                            title={pr ? t('wallet.sheet.topup') : t('wallet.sheet.setBalance')}
                            aria-label={pr ? t('wallet.sheet.topup') : t('wallet.sheet.setBalance')}
                          >
                            <Icon name="plus" size={14} />
                          </IconButton>
                        ) : anyStoredPocket ? (
                          <span className="wm-pocket-spacer" aria-hidden="true" />
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
              {pockets.length === 0 && <p className="muted wm-empty-hint">{t('wallet.pocket.emptyHint')}</p>}
              {!ro && (
                <div className="pocket-presets wm-pocket-add">
                  {missingPresets.map((preset) => (
                    <button key={preset.key} type="button" className="chip-btn" onClick={() => startPresetPocket(preset)}>
                      + {preset.name}
                    </button>
                  ))}
                  <button type="button" className="chip-btn" onClick={() => startPresetPocket()}>
                    + {t('wallet.pocket.addCustom')}
                  </button>
                </div>
              )}
            </Panel>
          )}

          {r && r.upcoming.length > 0 && (
            <Panel title={t('wallet.sheet.projection')} className="wm-proj-panel">
              <div className="wm-proj-list">
                <div className="wm-proj-head" aria-hidden="true">
                  <span>{t('detail.field.amount')}</span>
                  <span>{t('wallet.card.balance')}</span>
                </div>
                {projRows(r).map((c, i) => {
                  const viaNames = (c.viaChain?.length ? c.viaChain : c.fromChannelId ? [c.fromChannelId] : [])
                    .map((id) => state.methods.find((x) => x.id === id))
                    .filter((x): x is PaymentMethod => !!x && x.id !== m.parentId)
                    .map((x) => unbreakable(methodName(x)));
                  const viaLabel = viaNames.join(' › ');
                  const spillTarget = c.spilledTo ? state.methods.find((x) => x.id === c.spilledTo!.methodId) : undefined;
                  const subNote =
                    c.channelCovered && viaLabel
                      ? `${t('wallet.runway.viaTag', { name: viaLabel })} (${t('wallet.runway.splitNote', { covered: money(c.channelCovered.amount, c.channelCovered.currency, { compact: true }) })})`
                      : viaLabel
                        ? t('wallet.runway.viaTag', { name: viaLabel })
                        : c.spilledTo && spillTarget
                          ? t('wallet.runway.spillToNote', {
                              amount: money(c.spilledTo.amount, m.currency, { compact: true }),
                              card: methodLabel(state.methods, spillTarget),
                            })
                          : undefined;
                  return (
                    <button
                      key={c.sub.id + c.date + i}
                      type="button"
                      className={`wm-proj-row ${c.balanceAfter < 0 ? 'short' : ''}`}
                      onClick={() => onOpen(state.subscriptions.find((x) => x.id === c.sub.id) ?? c.sub)}
                    >
                      <SubIcon sub={c.sub} size={32} />
                      <span className="wm-row-main">
                        <b>{c.sub.name}</b>
                        <span className="wm-row-meta">
                          <time dateTime={c.date}>{cnDateAuto(c.date, today)}</time>
                          {subNote && <span>{subNote}</span>}
                        </span>
                      </span>
                      <span className={`wm-proj-amt ${c.amountInMethod < 0 ? 'green' : ''}`}>
                        {formatTotal(c.partial, m.currency, { direction: -1, compact: true })}
                      </span>
                      <span className="wm-proj-bal" style={{ color: c.balanceAfter < 0 ? 'var(--red)' : 'var(--label)' }}>
                        {c.balanceAfter < 0 && <CircleAlert size={13} />}
                        <small>{t('wallet.card.balance')}</small>
                        <b>{formatTotal(c.balancePartial, m.currency, { compact: true })}</b>
                      </span>
                    </button>
                  );
                })}
              </div>
              {projFoot(r, m) && <p className="wm-proj-foot">{projFoot(r, m)}</p>}
            </Panel>
          )}

          {others.length > 0 && (
            <Panel title={copyParts(t('wallet.sheet.others', { count: others.length }))} className="wm-subs-panel">
              <div className="wm-subs-list">{others.map(linked)}</div>
            </Panel>
          )}

          {m.notes && (
            <Panel title={t('wallet.sheet.notes')}>
              <p className="wm-notes">{m.notes}</p>
            </Panel>
          )}
        </div>
      </div>
    </DetailSheet>
  );
}

/**
 * 充值 / 校准余额。充值时可以顺便记下实际花了多少（比如买土耳其区礼品卡花的人民币），
 * 下面列出历次充值和实际汇率，对比市价看溢价多少。
 */
/** 校准前说清楚：校准后已扣了多少，近几天还有哪笔要从这个余额扣 */
function calibrationNote(after: Runway | undefined, m: PaymentMethod, today: string, included: Runway['dueToday'] = []) {
  if (!after) return undefined;
  const notes: string[] = [];
  // 已过期作废的钱不算「已扣」，单独写出来，校准值 = 已扣 + 作废 + 现在
  const gone = after.expiring && after.expiring.date < today ? after.expiring : undefined;
  const spent = (after.method.balance ?? 0) - after.current - (gone?.amount ?? 0);
  if (gone)
    notes.push(
      t('wallet.editor.spentForfeit', {
        spent: money(Math.max(0, spent), m.currency),
        date: cnDateAuto(gone.date, today),
        forfeit: money(gone.amount, m.currency),
        current: money(after.current, m.currency),
      }),
    );
  else if (spent > 0.005) notes.push(t('wallet.editor.spentSince', { spent: money(spent, m.currency), current: money(after.current, m.currency) }));
  const includedTotal = included.reduce((a, c) => a + c.amountInMethod, 0);
  if (included.length && Number.isFinite(includedTotal))
    notes.push(
      t('wallet.editor.todayIncluded', {
        name: new Intl.ListFormat(intlLocale()).format(included.map((c) => c.sub.name)),
        amount: money(includedTotal, m.currency),
      }),
    );
  const next = after.forecast.find((c) => !c.kind && c.amountInMethod > 0);
  if (next && Number.isFinite(next.balanceAfter) && diffDays(today, next.date) <= 7)
    notes.push(
      t('wallet.editor.nextCharge', {
        date: cnDateAuto(next.date, today),
        name: next.sub.name,
        amount: money(next.amountInMethod, m.currency),
        after: money(next.balanceAfter, m.currency),
      }),
    );
  return notes.length ? notes.join(' ') : undefined;
}

/** 今天到期的那笔；和卡上原来的校准日无关，第一次填余额时也要提示 */
const dueTodayOf = (m: PaymentMethod, balance: number, state: AppState, today: string) =>
  runwayFor({ ...m, balance, balanceAsOf: addDays(today, -1) }, state, today)?.dueToday;

function TopupSheet({ m, current, today, onClose }: { m: PaymentMethod; current: number; today: string; onClose: () => void }) {
  const state = getState();
  const [mode, setMode] = useState<'add' | 'set'>(m.balance == null || !Number.isFinite(current) ? 'set' : 'add');
  const [val, setVal] = useState('');
  const [date, setDate] = useState(today);
  const [cost, setCost] = useState('');
  const [costCcy, setCostCcy] = useState(state.settings.baseCurrency);
  const [note, setNote] = useState('');
  const [expires, setExpires] = useState(liveExpiry(m, today));
  const n = Number(val);
  const next = mode === 'add' ? current + (n || 0) : n || 0;
  const tops = (m.topUps ?? []).slice().sort((a, b) => b.date.localeCompare(a.date));
  const saved = Math.round(next * 100) / 100;
  // 汇率缺失时 next 是 NaN，不能预览也不能保存（存下去就成了空余额）
  const balanceNote =
    val && Number.isFinite(saved)
      ? calibrationNote(
          runwayFor({ ...m, balance: saved, balanceAsOf: today, balanceExpires: expires }, state, today),
          m,
          today,
          mode === 'set' ? dueTodayOf(m, saved, state, today) : undefined,
        )
      : undefined;
  // 实际成本折算：每 1 单位账户币种花了多少（成本币种），对比当天市价
  const rateOf = (tp: TopUp) => (tp.cost != null && tp.amount ? tp.cost / tp.amount : undefined);
  const market = (tp: TopUp) => toBaseAt(state, 1, m.currency, tp.date, tp.costCurrency ?? state.settings.baseCurrency);
  const save = () =>
    run(
      async () => {
        const top: TopUp | undefined =
          mode === 'add' && n > 0
            ? { date, amount: n, cost: cost === '' ? undefined : Number(cost), costCurrency: cost === '' ? undefined : costCcy, note: note.trim() || undefined }
            : undefined;
        await saveMethod({ ...m, balance: saved, balanceAsOf: today, balanceExpires: expires, topUps: top ? [...(m.topUps ?? []), top] : m.topUps });
        onClose();
      },
      mode === 'add' ? t('wallet.topup.toastAdd') : t('wallet.topup.toastSet'),
    );
  const removeTop = (tp: TopUp) => run(() => saveMethod({ ...m, topUps: (m.topUps ?? []).filter((x) => x !== tp) }), t('wallet.topup.removed'));
  return (
    <Sheet
      narrow
      title={m.name}
      onClose={onClose}
      foot={
        <>
          <span className="grow" />
          <button className="btn" onClick={onClose}>
            {t('wallet.topup.cancel')}
          </button>
          <button className="btn primary" disabled={!val || !Number.isFinite(n) || !Number.isFinite(next)} onClick={save}>
            {t('wallet.topup.save')}
          </button>
        </>
      }
    >
      <div className="stack">
        <Seg
          value={mode}
          onChange={setMode}
          options={[
            ['add', t('wallet.topup.modeAdd')],
            ['set', t('wallet.topup.modeSet')],
          ]}
        />
        <Group foot={balanceNote}>
          <Cell label={mode === 'add' ? t('wallet.topup.amount') : t('wallet.topup.actual')}>
            <span className="contact-field">
              <MoneyInput
                ccy={m.currency}
                className="num"
                autoFocus
                value={val}
                onChange={(e) => setVal((e.target as HTMLInputElement).value)}
                placeholder="0.00"
              />
              <CurrencyTag code={m.currency} />
            </span>
          </Cell>
          <Cell label={t('wallet.topup.estimate')}>{money(current, m.currency)}</Cell>
          <Cell label={t('wallet.topup.after')}>
            <b style={{ color: 'var(--label)' }}>{money(next, m.currency)}</b>
          </Cell>
          <Cell label={t('wallet.editor.expires')}>
            <DatePicker value={expires} onChange={setExpires} clearable />
          </Cell>
        </Group>
        {mode === 'add' && (
          <Group title={t('wallet.topup.optional')}>
            <Cell label={t('wallet.topup.date')}>
              <DatePicker value={date} onChange={(v) => setDate(v ?? today)} />
            </Cell>
            <Cell label={t('wallet.topup.cost')}>
              <span className="contact-field">
                <MoneyInput
                  ccy={costCcy}
                  className="num"
                  value={cost}
                  placeholder={t('wallet.topup.costPh')}
                  onChange={(e) => setCost((e.target as HTMLInputElement).value)}
                />
                <CurrencySelect value={costCcy} onChange={setCostCcy} ariaLabel={t('wallet.topup.costCcy')} />
              </span>
            </Cell>
            <Cell label={t('wallet.topup.note')}>
              <NoteInput value={note} placeholder={t('wallet.topup.notePh')} onValue={setNote} />
            </Cell>
          </Group>
        )}
        {tops.length > 0 && (
          <Group title={t('wallet.topup.history', { count: tops.length })}>
            {tops.map((tp, i) => {
              const r = rateOf(tp);
              const mk = market(tp);
              const premium = r && mk ? r / mk - 1 : undefined;
              return (
                <div key={i} className="cell topup-row">
                  <span className="cell-l">
                    <span className="green">{flow(tp.amount, m.currency)}</span>
                    <small>
                      {cnDateFull(tp.date)}
                      {copyParts(
                        tp.cost != null ? `\n${t('wallet.topup.spent', { amount: flow(-tp.cost, tp.costCurrency ?? state.settings.baseCurrency) })}` : '',
                      )}
                      {copyParts(tp.note ? `\n${tp.note}` : '')}
                    </small>
                  </span>
                  <span className="cell-r">
                    {r != null && (
                      <span className="topup-rate">
                        1 {m.currency} = {r.toFixed(r < 0.1 ? 4 : 3)} {tp.costCurrency}
                        {premium != null && Math.abs(premium) >= 0.005 && (
                          <em className={premium > 0 ? 'up' : 'down'}>
                            {premium > 0
                              ? t('wallet.topup.premium', { pct: Math.round(premium * 100) })
                              : t('wallet.topup.below', { pct: Math.round(-premium * 100) })}
                          </em>
                        )}
                      </span>
                    )}
                    <IconButton aria-label={t('wallet.topup.removeAria')} onClick={() => removeTop(tp)}>
                      <Icon name="x" />
                    </IconButton>
                  </span>
                </div>
              );
            })}
          </Group>
        )}
      </div>
    </Sheet>
  );
}

/** 删除一张仍被引用的卡：引用迁到另一张卡，或清空（与 MCP 删卡同一套处理，见 deleteMethodData） */
function MethodDeleteSheet({ m, state, onClose, onDeleted }: { m: PaymentMethod; state: AppState; onClose: () => void; onDeleted: () => void }) {
  const others = state.methods.filter((x) => x.id !== m.id);
  const refs = methodReferences(state, m.id);
  // 与卡片「关联订阅」同一口径：当前方案用它的；只在历史阶段或单笔扣款里用过的另算
  const all = new Set(refs.flatMap((r) => ('subscription' in r ? [r.subscription] : [])));
  const subs = state.subscriptions.filter((s) => s.methodId === m.id && all.has(s.id)).length;
  const fundingSubs = state.subscriptions.filter((s) => s.fundingMethodId === m.id && s.methodId !== m.id && all.has(s.id)).length;
  const past = Math.max(0, all.size - subs - fundingSubs);
  const defaultChannels = refs.filter((r) => r.kind === 'default_funding').length;
  const isDefault = refs.some((r) => r.kind === 'default_method');
  // 空字符串表示清空引用
  const [target, setTarget] = useState(others[0]?.id ?? '');
  const usage = [
    subs ? t('wallet.delete.usedBy', { count: subs }) : '',
    fundingSubs ? t('wallet.delete.usedAsFunding', { count: fundingSubs }) : '',
    past ? t('wallet.delete.usedInHistory', { count: past }) : '',
    defaultChannels ? t('wallet.delete.usedAsDefaultFunding', { count: defaultChannels }) : '',
    isDefault ? t('wallet.delete.isDefault') : '',
  ]
    .filter(Boolean)
    .join('\n');
  return (
    <Sheet
      narrow
      title={t('wallet.delete.title', { name: m.name })}
      onClose={onClose}
      foot={
        <>
          <button className="btn" onClick={onClose}>
            {t('wallet.editor.cancel')}
          </button>
          <ConfirmButton
            hint={usage}
            onConfirm={() =>
              run(async () => {
                await deleteMethod(m.id, target || null);
                onDeleted();
              }, t('wallet.editor.deleted'))
            }
          >
            {t('wallet.editor.delete')}
          </ConfirmButton>
        </>
      }
    >
      <div className="stack">
        <p className="ask-msg" style={{ whiteSpace: 'pre-line' }}>
          {usage}
        </p>
        <Group foot={target ? undefined : t('wallet.delete.clearHint')}>
          <Cell label={t('wallet.delete.moveTo')}>
            <Picker
              value={target}
              onChange={setTarget}
              ariaLabel={t('wallet.delete.moveTo')}
              options={[
                ...others.map((x) => ({
                  value: x.id,
                  label: methodLabel(state.methods, { ...x, last4: undefined }),
                  hint: x.last4 ? `•••• ${x.last4}` : x.currency,
                  icon: <MethodMark m={x} size={20} flag={false} />,
                })),
                { value: '', label: t('wallet.delete.clear') },
              ]}
            />
          </Cell>
        </Group>
      </div>
    </Sheet>
  );
}

function MethodEditor({ m, state, onClose }: { m: PaymentMethod; state: AppState; onClose: () => void }) {
  // 已失效的到期日不带进表单：改早校准日时不会让它重新生效
  const [f, setF] = useState<PaymentMethod>(() => (m.balanceExpires && !liveExpiry(m, today()) ? { ...m, balanceExpires: undefined } : m));
  const [deleting, setDeleting] = useState(false);
  const [pickedAsOf, setPickedAsOf] = useState<string>();
  // 打开时决定：编辑期间这张卡在别处被删，保存时报错而不是当新卡建回来
  const [isNew] = useState(() => !state.methods.some((x) => x.id === m.id));
  const [logoBusy, setLogoBusy] = useState(false);
  const [syncLinked, setSyncLinked] = useState(false);
  const up = (p: Partial<PaymentMethod>) => setF((prev) => ({ ...prev, ...p }));
  const isPocket = !!f.parentId;
  const parentWallet = parentWalletOf(state.methods, f);
  const childPockets = subPocketsOf(state.methods, f.id);
  const creditPool = isCreditPool(f);
  const layer = KIND_LAYER[f.kind] ?? 'fund';
  const pickKind = (k: MethodKind) => {
    // 换到别的层后，原来的来源可能已不在它前面
    const source = state.methods.find((x) => x.id === f.defaultFundingId);
    const unbind = !f.parentId && (!isChannelKind(k) || (!!source && layerError(source, { kind: k })));
    up({
      kind: k,
      ...(f.parentId ? { poolRole: k === 'credit' ? ('credit' as const) : ('stored' as const) } : {}),
      ...(unbind ? { defaultFundingId: undefined, balanceShortfallMode: undefined } : {}),
    });
  };
  const balanceKind = isStoredBalancePool(f) && childPockets.length === 0;
  // 编辑中的这一份替换掉已存的，来源选项按它现在的类型列
  const drafts = state.methods.some((x) => x.id === f.id) ? state.methods.map((x) => (x.id === f.id ? f : x)) : [...state.methods, f];
  const day = today();
  const channelLinkedLive = useMemo(
    () =>
      isNew || !isChannelMethod(m)
        ? []
        : liveSubs(state, day).filter((s) => payingViews(s, state, day).some((v) => routeUsesMethod(paymentRouteAt(v, day), m.id))),
    [isNew, state, day, m],
  );
  const sourceChanged = !isNew && isChannelMethod(f) && f.defaultFundingId !== m.defaultFundingId;
  const parentCandidates = useMemo(() => state.methods.filter((x) => x.id !== f.id && !x.parentId && isWalletContainerKind(x.kind)), [state.methods, f.id]);
  const syncCellRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sourceChanged && channelLinkedLive.length > 0) {
      syncCellRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [sourceChanged, channelLinkedLive.length]);
  const recalibrated = f.balanceAsOf === day && (f.balance !== m.balance || m.balanceAsOf !== day);
  const balanceFoot =
    balanceKind && f.balance != null
      ? calibrationNote(runwayFor(f, state, day), f, day, recalibrated ? dueTodayOf(f, f.balance, state, day) : undefined)
      : undefined;
  const val = (e: { target: EventTarget | null }) => (e.target as HTMLInputElement).value;
  return (
    <Sheet
      narrow
      title={
        isNew ? (parentWallet ? t('wallet.pocket.titleNew', { parent: methodName(parentWallet) }) : t('wallet.editor.titleNew')) : t('wallet.editor.titleEdit')
      }
      onClose={onClose}
      foot={
        <>
          {!isNew &&
            (methodReferences(state, m.id).length ? (
              <button className="btn confirm-btn" onClick={() => setDeleting(true)}>
                {t('wallet.editor.delete')}
              </button>
            ) : (
              <ConfirmButton
                onConfirm={() => {
                  // 编辑期间新增了引用时，仍须先选择迁移目标。
                  if (methodReferences(getState(), m.id).length) return setDeleting(true);
                  return run(async () => {
                    await deleteMethod(m.id);
                    onClose();
                  }, t('wallet.editor.deleted'));
                }}
              >
                {t('wallet.editor.delete')}
              </ConfirmButton>
            ))}
          <span className="grow" />
          <button className="btn" onClick={onClose}>
            {t('wallet.editor.cancel')}
          </button>
          <button
            className="btn primary"
            disabled={!f.name.trim() || logoBusy}
            onClick={() =>
              run(async () => {
                const edited: PaymentMethod = {
                  ...f,
                  name: f.name.trim(),
                  ...(!canHaveDefaultFunding(f) ? { defaultFundingId: undefined, balanceShortfallMode: undefined } : {}),
                  ...(isCreditPool(f) ? { balance: undefined, balanceAsOf: undefined, balanceExpires: undefined } : {}),
                };
                const latest = getState();
                const merged = isNew
                  ? edited
                  : mergeEdits(
                      m,
                      edited,
                      latest.methods.find((x) => x.id === m.id),
                    );
                // 从钱包带着余额新建的子余额：钱包清空、订阅改由它出，一次存完，不留下两份余额或没人扣的余额
                const wallet = isNew && m.balance != null ? latest.methods.find((x) => x.id === merged.parentId) : undefined;
                const moving = wallet && wallet.balance === m.balance && merged.balance != null;
                const methods = latest.methods.map((x) => (x.id === merged.id ? merged : x));
                const behind = resolveDefaultRoute(methods, merged.id);
                const edit = moving
                  ? moveBalanceToPocket(latest, merged, day)
                  : {
                      methods: [merged],
                      subscriptions:
                        sourceChanged && syncLinked
                          ? rerouteSubs(latest.subscriptions, new Set(channelLinkedLive.map((s) => s.id)), day, (r) => rerouteChannel(r, behind))
                          : [],
                    };
                if (edit.methods.length + edit.subscriptions.length > 1)
                  await saveSubsBatch(edit.subscriptions, {
                    methods: edit.methods,
                    ...(latest.rev != null ? { preview: { expectedRev: latest.rev, expectedDay: day } } : {}),
                  });
                else await saveMethod(merged);
                onClose();
              }, t('wallet.editor.saved'))
            }
          >
            {/* 新建写「添加」、编辑写「保存」，与人员、成员表单一致 */}
            {isNew ? t('common.add') : t('common.save')}
          </button>
        </>
      }
    >
      <div className="stack">
        {isNew && !isPocket && <p className="layer-note">{t(`wallet.layer.${layer}Note`)}</p>}
        <div className={`paycard preview ${faceClass(f)}`} style={{ '--card-bg': f.color || KIND_BG[f.kind] } as Record<string, string>}>
          <CardFace
            m={{ ...f, name: f.name || t('wallet.editor.newName') }}
            label={t(`wallet.layer.${layer}`)}
            value={f.currency}
            right={f.region ?? ''}
            rightSub={f.last4 ? `•••• ${f.last4}` : ''}
          />
        </div>
        <Group>
          {!isPocket && (
            <Cell label={t('wallet.layer.label')}>
              <Picker
                value={layer}
                onChange={(l) => l !== layer && pickKind(firstKind(l, isNew ? state.methods : []))}
                options={METHOD_LAYERS.map((l) => ({ value: l, label: t(`wallet.layer.${l}`) }))}
                ariaLabel={t('wallet.layer.label')}
              />
            </Cell>
          )}
          <Cell label={t('wallet.editor.name')}>
            <input value={f.name} placeholder={t('wallet.editor.namePh')} onChange={(e) => up({ name: val(e) })} />
          </Cell>
          <Cell label={t('wallet.editor.url')}>
            <input value={f.url ?? ''} placeholder={t('wallet.editor.urlPh')} onChange={(e) => up({ url: val(e).trim() || undefined })} />
          </Cell>
          <Cell label={t('wallet.editor.kind')}>
            <Picker
              value={f.kind}
              onChange={pickKind}
              options={(Object.keys(KIND_LABEL) as MethodKind[])
                .filter((k) => isPocket || KIND_LAYER[k] === layer)
                .map((k) => ({ value: k, label: KIND_LABEL[k] }))}
              ariaLabel={t('wallet.editor.kind')}
            />
          </Cell>
          {(isPocket || (childPockets.length === 0 && parentCandidates.length > 0 && !isChannelKind(f.kind))) && (
            <Cell label={t('wallet.pocket.parent')}>
              <Picker
                value={f.parentId ?? ''}
                onChange={(v) => {
                  const p = v ? state.methods.find((x) => x.id === v) : undefined;
                  up({
                    parentId: v || undefined,
                    ...(v && !f.poolRole ? { poolRole: f.kind === 'credit' ? 'credit' : 'stored' } : {}),
                    ...(p && f.defaultFundingId === p.id ? { defaultFundingId: undefined } : {}),
                  });
                }}
                options={[
                  { value: '', label: t('wallet.pocket.standalone') },
                  ...parentCandidates.map((p) => ({
                    value: p.id,
                    label: methodName(p),
                    icon: <MethodMark m={p} size={20} flag={false} />,
                  })),
                ]}
                ariaLabel={t('wallet.pocket.parent')}
              />
            </Cell>
          )}
          {isPocket && (
            <Cell label={t('wallet.pocket.role')}>
              <Seg
                small
                value={creditPool ? 'credit' : 'stored'}
                onChange={(role) =>
                  up({
                    poolRole: role,
                    ...(role === 'credit'
                      ? { balance: undefined, balanceAsOf: undefined, balanceExpires: undefined, defaultFundingId: undefined, balanceShortfallMode: undefined }
                      : {}),
                  })
                }
                options={[
                  ['stored', t('wallet.pocket.roleStored')],
                  ['credit', t('wallet.pocket.roleCredit')],
                ]}
              />
            </Cell>
          )}
          {(f.kind === 'debit' || f.kind === 'credit') && (
            <Cell label={t('wallet.editor.bank')} sub={f.bank ? undefined : bankOf({ ...f, bank: undefined }) ? t('wallet.editor.bankDetected') : undefined}>
              <Picker
                value={f.bank ?? ''}
                onChange={(v) => up({ bank: v || undefined })}
                search
                options={[
                  { value: '', label: t('wallet.editor.bankAuto') },
                  ...[...BANKS]
                    .sort((x, y) => x[0].localeCompare(y[0], 'zh'))
                    .map(([name, code]) => ({ value: code, label: name, icon: <img className="pk-brand" src={base(`/banks/${code}-rect.svg`)} alt="" /> })),
                ]}
                ariaLabel={t('wallet.editor.bank')}
              />
            </Cell>
          )}
          {brandOf(f) ? (
            <Cell label="Logo" sub={t('wallet.editor.logoBuiltIn', { kind: KIND_LABEL[f.kind] })}>
              <MethodMark m={f} size={28} />
            </Cell>
          ) : (
            <LogoField f={f} up={up} onBusy={setLogoBusy} />
          )}
          <Cell label={t('wallet.editor.currency')}>
            <CurrencySelect value={f.currency} onChange={(c) => up({ currency: c })} />
          </Cell>
          {CARD_KINDS.includes(f.kind) && (
            <Cell label={t('wallet.editor.network')}>
              <span className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                <NetworkMark network={f.network} height={20} />
                <Picker
                  value={f.network ?? ''}
                  onChange={(n) => up({ network: (n || undefined) as CardNetwork | undefined })}
                  options={[
                    { value: '', label: t('wallet.editor.networkNone') },
                    ...(Object.keys(NETWORKS) as CardNetwork[]).map((n) => ({
                      value: n,
                      label: NETWORKS[n],
                      icon: <img className="pk-net" src={base(`/networks/${n}.svg`)} alt="" />,
                    })),
                  ]}
                  ariaLabel={t('wallet.editor.network')}
                />
              </span>
            </Cell>
          )}
          {(f.kind === 'debit' || f.kind === 'credit') && (
            <Cell label={t('wallet.editor.bankIcon')}>
              <span className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                {bankOf(f) ? <MethodMark m={f} size={22} /> : null}
                <span className="muted">{bankOf(f) ? (f.bank ? t('wallet.editor.bankSet') : t('wallet.editor.bankAuto')) : t('wallet.editor.bankHint')}</span>
              </span>
            </Cell>
          )}
          {CARD_KINDS.includes(f.kind) && (
            <Cell label={t('wallet.editor.last4')}>
              <input className="num" maxLength={4} value={f.last4 ?? ''} onChange={(e) => up({ last4: val(e).replace(/\D/g, '') || undefined })} />
            </Cell>
          )}
          <Cell label={t('wallet.editor.region')}>
            <RegionSelect
              value={f.region}
              onChange={(r) => up({ region: r })}
              common={
                getState()
                  .methods.map((m) => m.region)
                  .filter(Boolean) as string[]
              }
            />
          </Cell>
          {f.kind === 'phone' && (
            <Cell label={t('wallet.editor.phone')}>
              <input inputMode="tel" value={f.phone ?? ''} placeholder="+63 9xx xxx xxxx" onChange={(e) => up({ phone: val(e).trim() || undefined })} />
            </Cell>
          )}
          <Cell label={t('wallet.editor.cashback')}>
            <NumInput className="num" value={f.cashback} placeholder={t('wallet.editor.cashbackPh')} onValue={(n) => up({ cashback: n || undefined })} />
          </Cell>
        </Group>
        {canHaveDefaultFunding(f) && (isPocket || sourceOptions(drafts, f.id).length > 1) && (
          <Group
            foot={[
              !isPocket && !isNew && t(layer === 'store' ? 'wallet.layer.storeNote' : 'wallet.layer.walletNote'),
              !isPocket && t('wallet.editor.sourceFoot'),
              balanceKind && f.balance != null && f.defaultFundingId && t('wallet.editor.shortfallFoot'),
            ]
              .filter(Boolean)
              .join('\n')}
          >
            {isPocket ? (
              <Cell label={t('wallet.pocket.fallback')}>
                <Picker
                  value={f.defaultFundingId ?? ''}
                  onChange={(v) => up({ defaultFundingId: v || undefined })}
                  options={[
                    { value: '', label: t('editor.field.sourceNone') },
                    ...defaultFundingOptions(state.methods, f.id, f.parentId).map((x) => ({
                      value: x.id,
                      label: methodLabel(state.methods, x),
                      icon: <MethodMark m={x} size={20} flag={false} />,
                    })),
                  ]}
                  ariaLabel={t('wallet.pocket.fallback')}
                />
              </Cell>
            ) : (
              <Cell label={t('editor.field.source')}>
                <SourcePicker
                  methods={drafts}
                  route={resolveDefaultRoute(drafts, f.id)}
                  only={(r) => defaultFundingFor(drafts, r) !== undefined}
                  onChange={(r) => up({ defaultFundingId: defaultFundingFor(drafts, r) ?? undefined })}
                />
              </Cell>
            )}
            {sourceChanged && channelLinkedLive.length > 0 && (
              <div ref={syncCellRef}>
                <Cell label={t('wallet.editor.syncSubs', { count: channelLinkedLive.length })}>
                  <Toggle label={t('wallet.editor.syncSubs', { count: channelLinkedLive.length })} checked={syncLinked} onChange={setSyncLinked} />
                </Cell>
              </div>
            )}
            {balanceKind && f.balance != null && f.defaultFundingId && (
              <Cell label={t('wallet.editor.shortfallMode')}>
                <Seg
                  small
                  value={shortfallModeOf(f)}
                  onChange={(v) => up({ balanceShortfallMode: v })}
                  options={[
                    ['split', t('wallet.editor.shortfallSplit')],
                    ['whole', t('wallet.editor.shortfallWhole')],
                  ]}
                />
              </Cell>
            )}
          </Group>
        )}
        {balanceKind && (
          <Group title={t('wallet.editor.balanceGroup')} foot={balanceFoot}>
            <Cell label={t('wallet.editor.balance')}>
              <NumInput
                className="num"
                ccy={f.currency}
                value={f.balance}
                placeholder={t('wallet.editor.optional')}
                onValue={(n) => up({ ...editedBalance(m, n, day, pickedAsOf), ...(n == null ? { balanceExpires: undefined } : {}) })}
              />
            </Cell>
            <Cell label={t('wallet.editor.asOf')}>
              <DatePicker
                value={f.balanceAsOf}
                max={day}
                onChange={(v) => {
                  setPickedAsOf(v);
                  up({ balanceAsOf: v ?? (f.balance == null ? undefined : day) });
                }}
              />
            </Cell>
            {f.balance != null && (
              <Cell label={t('wallet.editor.expires')}>
                <DatePicker value={liveExpiry(f, day)} onChange={(v) => up({ balanceExpires: v })} clearable />
              </Cell>
            )}
            <Cell label={t('wallet.editor.lowAlert')}>
              <Picker
                value={f.lowRunwayDays ?? 30}
                onChange={(d) => up({ lowRunwayDays: d })}
                options={[7, 14, 30, 60].map((d) => ({ value: d, label: t('wallet.editor.lowAlertOpt', { count: d }) }))}
                ariaLabel={t('wallet.editor.lowAlertAria')}
              />
            </Cell>
          </Group>
        )}
        <Group title={t('wallet.editor.notes')}>
          <div className="cell">
            <span className="cell-r">
              <textarea value={f.notes ?? ''} onChange={(e) => up({ notes: (e.target as HTMLTextAreaElement).value || undefined })} />
            </span>
          </div>
        </Group>
      </div>
      {deleting && <MethodDeleteSheet m={m} state={getState()} onClose={() => setDeleting(false)} onDeleted={onClose} />}
    </Sheet>
  );
}

/**
 * 自定义 logo：上传图片（缩到 160px 存进数据里）、粘贴图片链接，或直接用官网图标。
 * 横向字标（如 BYBIT）勾上「横向字标」，卡面上会按宽版显示。
 */
function LogoField({ f, up, onBusy }: { f: PaymentMethod; up: (p: Partial<PaymentMethod>) => void; onBusy?: (busy: boolean) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const sessionRef = useRef<{
    original: StudioInput;
    sourceKey: string;
    appliedValue?: string;
    lastFmt?: IconFormatState;
    restoreValue?: string;
    restoreWide?: boolean;
  } | null>(null);
  const [studioState, setStudioState] = useState<{ input: StudioInput; original: StudioInput; initialState?: IconFormatState } | null>(null);
  const remote = useRemoteImagePaste({
    compress: async (blob) => {
      const logo = await compressLogo(blob);
      // 仅在压缩成功后再记住原始 Blob，避免坏文件或超大文件污染原图引用
      sessionRef.current = { original: { kind: 'blob', blob }, sourceKey: logo, restoreValue: logo, restoreWide: !!f.logoWide };
      return logo;
    },
    onSave: (logo) => up({ logo }),
    onFallback: (logo) => {
      sessionRef.current = { original: { kind: 'src', src: logo }, sourceKey: logo, restoreValue: logo, restoreWide: !!f.logoWide };
      up({ logo });
    },
  });
  useEffect(() => {
    onBusy?.(remote.busy);
    return () => onBusy?.(false);
  }, [remote.busy, onBusy]);
  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target as HTMLInputElement;
    const fl = input.files?.[0];
    input.value = '';
    if (fl) void remote.runFile(fl);
  };
  const favicon = domainOf(f.url);
  const formatSrc = isImageIcon(f.logo) ? f.logo!.trim() : faviconOf(f.url);
  const openStudio = () => {
    if (!formatSrc) return;
    const prev = sessionRef.current;
    const matchesPrev = prev && (formatSrc === prev.sourceKey || formatSrc === prev.appliedValue);
    if (matchesPrev) {
      const nextInitial = prev.lastFmt ? { ...prev.lastFmt, aspect: f.logoWide ? ('wide' as const) : ('square' as const) } : undefined;
      setStudioState({ input: prev.original, original: prev.original, initialState: nextInitial });
      return;
    }
    const entry: StudioInput = { kind: 'src', src: formatSrc };
    sessionRef.current = { original: entry, sourceKey: formatSrc, restoreValue: f.logo?.trim() || undefined, restoreWide: !!f.logoWide };
    setStudioState({ input: entry, original: entry });
  };
  let source = t('wallet.logo.none');
  if (f.logo) source = f.logo.startsWith('data:') ? t('wallet.logo.uploaded') : t('wallet.logo.link');
  else if (favicon) source = t('wallet.logo.favicon');
  else if (bankOf(f)) source = t('wallet.logo.bank');
  return (
    <>
      <div className="cell logo-field">
        <span className="cell-l">
          Logo
          <small>{source}</small>
        </span>
        {/* 和订阅图标一样一行写完：链接输入与上传在左，实际图标固定在最右；上传的图片输入框里没有内容，悬停图标出现 × 清除 */}
        <span className="cell-r">
          <LinkInput
            value={f.logo?.startsWith('data:') ? '' : (f.logo ?? '')}
            placeholder={remote.busy ? t('editor.field.iconSaving') : undefined}
            aria-label={t('wallet.logo.link')}
            disabled={remote.busy}
            onChange={(e) => {
              remote.cancel();
              sessionRef.current = null;
              up({ logo: (e.target as HTMLInputElement).value.trim() || undefined });
            }}
            onPaste={remote.onPaste}
          />
          <button type="button" className="chip-btn" disabled={remote.busy} onClick={() => file.current?.click()}>
            {t('wallet.logo.upload')}
          </button>
          {formatSrc && (
            <button type="button" className="chip-btn" disabled={remote.busy} title={t('editor.iconStudio.triggerHelp')} onClick={openStudio}>
              {t('editor.iconStudio.trigger')}
            </button>
          )}
          <ClearablePreview
            label={t('wallet.logo.clear')}
            disabled={remote.busy}
            onClear={
              f.logo?.startsWith('data:')
                ? () => {
                    remote.cancel();
                    sessionRef.current = null;
                    up({ logo: undefined });
                  }
                : undefined
            }
          >
            <MethodMark m={f} size={32} />
          </ClearablePreview>
          <input ref={file} type="file" accept="image/*" hidden onChange={onFile} />
        </span>
      </div>
      {(f.logo || favicon) && (
        <Cell label={t('wallet.logo.wide')}>
          <Toggle label={t('wallet.logo.wide')} checked={!!f.logoWide} onChange={(v) => up({ logoWide: v || undefined })} />
        </Cell>
      )}
      {studioState &&
        createPortal(
          <IconStudioSheet
            input={studioState.input}
            originalInput={studioState.original}
            initialState={studioState.initialState}
            target="logo"
            initialWide={!!f.logoWide}
            onApply={({ dataUrl, state, wide, restoredOriginal }) => {
              const cur = sessionRef.current;
              if (restoredOriginal && cur) {
                cur.appliedValue = cur.restoreValue;
                cur.lastFmt = undefined;
                up({ logo: cur.restoreValue, logoWide: cur.restoreWide || undefined });
              } else {
                if (cur) {
                  cur.appliedValue = dataUrl;
                  cur.lastFmt = state;
                }
                up({ logo: dataUrl, logoWide: wide || undefined });
              }
              setStudioState(null);
            }}
            onClose={() => setStudioState(null)}
          />,
          document.body,
        )}
    </>
  );
}

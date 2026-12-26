// 支付路径在改写、同步、推算与报表里都不能换主：虚构账本，业务日期固定，不读系统时间。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { paymentRouteAt, routeHops, type PaymentRoute } from './payment-chain.ts';
import { changePaymentRoute, rerouteSubs, switchPlan } from './phases.ts';
import { DEFAULT_SETTINGS, type PaymentMethod, type Subscription } from './types.ts';

const hook = registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.json')) return { format: 'module', source: `export default ${readFileSync(new URL(url), 'utf8')}`, shortCircuit: true };
    return next(url, ctx);
  },
});
const { TOOLS } = await import('../worker/ai/mcp-tools.ts');
const { SyncExec } = await import('../worker/sync-ops.ts');
const { BatchStore } = await import('../worker/sync-store.ts');
hook.deregister();

const TODAY = '2026-04-10';
const card = (id: string, extra: Partial<PaymentMethod> = {}): PaymentMethod => ({ id, name: `卡 ${id}`, kind: 'debit', currency: 'USD', ...extra });
const wallet = (id: string, extra: Partial<PaymentMethod> = {}): PaymentMethod => card(id, { name: `钱包 ${id}`, kind: 'wechat', ...extra });
const store = (id: string, extra: Partial<PaymentMethod> = {}): PaymentMethod => card(id, { name: `商城 ${id}`, kind: 'appstore', ...extra });
const sub = (extra: Partial<Subscription> = {}): Subscription => ({
  id: 's1',
  name: '虚构订阅',
  category: '工具',
  tags: [],
  price: 20,
  currency: 'USD',
  cycle: { unit: 'month', every: 1 },
  start: '2026-01-15',
  status: 'active',
  methodId: 'A',
  ...extra,
});
const hops = (r: PaymentRoute) => routeHops(r).join('>');
const at = (s: Subscription, day: string) => {
  const phase = s.phases?.findLast((p) => p.start <= day) ?? s;
  return hops(paymentRouteAt(phase, day));
};

/** 内存里的账本：真正的写工具与同步执行器都跑在它上面，回读的是存下来的 JSON */
function memory(methods: PaymentMethod[], subscriptions: Subscription[]) {
  const rows = (results: unknown[]) => ({ results }) as unknown as D1Result;
  const kv = [
    { key: 'settings', value: JSON.stringify(DEFAULT_SETTINGS) },
    { key: 'rev', value: '1' },
    { key: 'fx', value: JSON.stringify({ base: 'USD', date: TODAY, rates: { USD: 1, CNY: 7 } }) },
  ];
  const data = (list: Array<{ id: string }>) => rows(list.map((x) => ({ id: x.id, data: JSON.stringify(x) })));
  const batch = new BatchStore([data(subscriptions), data(methods), rows(kv), rows([])]);
  const ctx = { env: {}, access: { client: 'mcp', scope: 'write' }, store: batch, today: TODAY } as never;
  return {
    call: (name: string, args: object) => TOOLS.find((x) => x.name === name)!.run(args as never, ctx) as Promise<Record<string, unknown>>,
    sync: (op: object) => new SyncExec({} as never, batch).run({ at: { date: TODAY }, ...op } as never),
    sub: (id = 's1') => batch.raw('subscriptions', id) as Subscription,
    state: () => batch.loadState(),
  };
}

test('批量换卡按今天生效的那张比较：早已换过的不再改写历史，真要换时列出受影响的扣款', async () => {
  const switched = changePaymentRoute(sub(), '2026-03-01', { methodId: 'B' }, TODAY);
  const db = memory([card('A'), card('B'), card('C')], [switched]);
  const same = { targets: [{ id: 's1' }], set: { method: 'B' } };
  await db.call('batch_update_subscriptions', same);
  assert.deepEqual([at(db.sub(), '2026-01-15'), at(db.sub(), '2026-03-15')], ['A', 'B']);

  const toC = { targets: [{ id: 's1' }], set: { method: 'C' } };
  const preview = await db.call('batch_update_subscriptions', { ...toC, dry_run: true });
  assert.deepEqual(preview.history, [{ id: 's1', phase: '2026-01-15', previous: 'B' }]);
  await db.call('batch_update_subscriptions', { ...toC, confirm_history: preview.history });
  assert.deepEqual([at(db.sub(), '2026-01-15'), at(db.sub(), '2026-03-15'), at(db.sub(), TODAY)], ['A', 'C', 'C']);
});

test('同步补丁核对当天生效的来源，不拿以后才生效的那张放行', async () => {
  const planned = changePaymentRoute(sub({ methodId: 'S', fundingMethodId: 'A' }), '2026-05-01', { methodId: 'S', fundingMethodId: 'B' }, TODAY);
  const methods = [store('S'), card('A'), card('B'), card('C')];
  const patch = (from: string) => ({ name: 'patch@1', target: 'sub/s1', fields: { fundingMethodId: { from, to: 'C' } } });

  const stale = memory(methods, [planned]);
  assert.equal(((await stale.sync(patch('B'))) as { code?: string }).code, 'field_changed');
  assert.deepEqual(stale.sub(), JSON.parse(JSON.stringify(planned)));

  const db = memory(methods, [planned]);
  assert.deepEqual(await db.sync(patch('A')), { ok: true });
  assert.deepEqual([at(db.sub(), TODAY), at(db.sub(), '2026-05-01')], ['S>C', 'S>B']);

  // 意图操作同样：只带以后那张的期望不放行，冻结了整份安排的才按存储值核对
  const intent = (expect: object) => ({
    name: 'update_subscription@1',
    target: 'sub/s1',
    args: { subscription: 's1', set: { funding_method: 'C' } },
    expect: { fundingMethodId: 'B', ...expect },
  });
  const loose = memory(methods, [planned]);
  assert.equal(((await loose.sync(intent({}))) as { code?: string }).code, 'expect_failed');
  const frozen = { paymentHistory: planned.paymentHistory, phases: null };
  assert.deepEqual(await loose.sync(intent(frozen)), { ok: true });
  assert.deepEqual([at(loose.sub(), TODAY), at(loose.sub(), '2026-05-01')], ['S>C', 'S>B']);
});

test('批量换绑只换用到这张卡的安排，已经约好以后改用别的卡不受影响', () => {
  const next = switchPlan(sub(), '2026-05-15', { price: 25, currency: 'USD', cycle: { unit: 'month', every: 1 }, methodId: 'A' });
  const planned = changePaymentRoute(next, '2026-06-15', { methodId: 'C' }, TODAY);
  const swap = (r: PaymentRoute) => (r.methodId === 'A' ? { methodId: 'B' } : undefined);
  const [moved] = rerouteSubs([planned], new Set(['s1']), TODAY, swap);
  assert.deepEqual(
    ['2026-03-15', '2026-04-15', '2026-05-15', '2026-06-15'].map((d) => at(moved, d)),
    ['A', 'B', 'B', 'C'],
  );

  // 同一段里约好以后换成要替换的那张：到时候换成新的，现在用的不动
  const later = changePaymentRoute(sub({ methodId: 'C' }), '2026-06-15', { methodId: 'A' }, TODAY);
  const [only] = rerouteSubs([later], new Set(['s1']), TODAY, swap);
  assert.deepEqual([at(only, TODAY), at(only, '2026-06-15')], ['C', 'B']);
  assert.deepEqual(rerouteSubs([sub({ methodId: 'C' })], new Set(['s1']), TODAY, swap), []);
});

test('换套餐时写明不要资金来源或中间钱包，新套餐就没有；没写的照旧沿用', async () => {
  const methods = [store('S'), wallet('W'), card('A')];
  const plan = { price: 30, currency: 'USD', cycle: { unit: 'month', every: 1 } };
  const last = async (extra: object) => {
    const db = memory(methods, [sub({ methodId: 'S', viaMethodId: 'W', fundingMethodId: 'A' })]);
    await db.call('change_plan', { subscription: 's1', action: 'switch', at: '2026-05-15', plan: { ...plan, ...extra } });
    return at(db.sub(), '2026-05-15');
  };
  assert.equal(await last({}), 'S>W>A');
  assert.equal(await last({ funding_method: null }), 'S');
  assert.equal(await last({ via_method: null }), 'S>A');
});

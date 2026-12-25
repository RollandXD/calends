import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FALLBACK_FX, runwayFor } from './billing.ts';
import { deleteMethodData, methodReferences, validateMethod } from './ledger-edit.ts';
import { maskForPublic } from './mask.ts';
import { linkableMethods, methodLinkError, methodsLinkedTo, runwaySourceIds } from './method-links.ts';
import { DEFAULT_SETTINGS, type AppState, type PaymentMethod, type Subscription } from './types.ts';

// 虚构数据：美区商店账号绑虚拟卡，订阅经商店账号扣款
const card: PaymentMethod = { id: 'card-x', name: 'Virtual Card X', kind: 'prepaid', currency: 'USD', last4: '6988', balance: 25, balanceAsOf: '2026-04-10' };
const store: PaymentMethod = { id: 'store-a', name: 'App Store A', kind: 'appstore', currency: 'USD', region: 'US', linkedMethodId: 'card-x' };
const other: PaymentMethod = { id: 'card-y', name: 'Virtual Card Y', kind: 'credit', currency: 'USD', last4: '2684' };
const methods = [card, store, other];
const sub: Subscription = {
  id: 'fictional-store-sub',
  name: 'Fictional AI',
  price: 10,
  currency: 'USD',
  cycle: { unit: 'month', every: 1 },
  start: '2026-03-15',
  status: 'active',
  category: 'tools',
  tags: [],
  methodId: 'store-a',
};
const state = (ms: PaymentMethod[] = methods, subs: Subscription[] = [sub]): AppState => ({
  settings: DEFAULT_SETTINGS,
  fx: FALLBACK_FX,
  methods: ms,
  subscriptions: subs,
});

test('linked method validation rejects self, missing and cyclic targets', () => {
  assert.equal(methodLinkError(methods, store), undefined);
  assert.equal(methodLinkError(methods, { id: 'store-a', linkedMethodId: 'store-a' }), 'self');
  assert.equal(methodLinkError(methods, { id: 'store-a', linkedMethodId: 'nope' }), 'missing');
  // card-x 反过来绑 store-a 会成环
  assert.equal(methodLinkError(methods, { id: 'card-x', linkedMethodId: 'store-a' }), 'cycle');
  // 三跳环 A→B→C→A
  const chain = [{ id: 'a', linkedMethodId: 'b' }, { id: 'b', linkedMethodId: 'c' }, { id: 'c' }];
  assert.equal(methodLinkError(chain, { id: 'c', linkedMethodId: 'a' }), 'cycle');
  assert.equal(methodLinkError(chain, { id: 'new', linkedMethodId: 'a' }), undefined);
});

test('validateMethod blocks a newly introduced bad link but tolerates a stored dangling one', () => {
  const st = state();
  assert.doesNotThrow(() => validateMethod(st, store));
  assert.throws(() => validateMethod(st, { ...store, linkedMethodId: 'store-a' }));
  assert.throws(() => validateMethod(st, { ...store, linkedMethodId: 'nope' }));
  const dangling = { ...store, linkedMethodId: 'deleted-card' };
  assert.doesNotThrow(() => validateMethod(st, { ...dangling, notes: 'edited' }, dangling));
});

test('reverse lookup and editor options exclude self and cycle-forming targets', () => {
  assert.deepEqual(
    methodsLinkedTo(methods, 'card-x').map((m) => m.id),
    ['store-a'],
  );
  assert.deepEqual(methodsLinkedTo(methods, 'card-y'), []);
  // 编辑 card-x 时不能选 store-a（成环），只能选 card-y
  assert.deepEqual(
    linkableMethods(methods, 'card-x').map((m) => m.id),
    ['card-y'],
  );
  assert.deepEqual(
    linkableMethods(methods, 'store-a').map((m) => m.id),
    ['card-x', 'card-y'],
  );
});

test('deleting a funding card migrates or clears bound store accounts like other references', () => {
  const st = state(methods, []);
  assert.ok(methodReferences(st, 'card-x').some((r) => (r as { kind: string }).kind === 'linked_method'));
  // 不给迁移目标：拒绝
  assert.throws(() => deleteMethodData(st, 'card-x'));
  // 迁到另一张卡
  const moved = deleteMethodData(st, 'card-x', 'card-y');
  assert.equal(moved.methods[0].linkedMethodId, 'card-y');
  // 清空
  const cleared = deleteMethodData(st, 'card-x', null);
  assert.equal(cleared.methods[0].linkedMethodId, undefined);
  // 迁到绑定它的账号本身会成环：清空而不是留下环
  const cyclic = deleteMethodData(st, 'card-x', 'store-a');
  assert.equal(cyclic.methods[0].linkedMethodId, undefined);
});

test('runway of the funding card includes charges through a bound store account', () => {
  const r = runwayFor(card, state(), '2026-04-10')!;
  assert.equal(r.monthlyDrain, 10);
  // 余额 25，每月 10：04-15、05-15 够扣，06-15 不够
  assert.equal(r.coveredCharges, 2);
  assert.equal(r.shortfall?.date, '2026-06-15');
});

test('a store account with its own balance absorbs its charges instead of the funding card', () => {
  const giftStore = { ...store, balance: 100, balanceAsOf: '2026-04-10' };
  const st = state([card, giftStore, other]);
  assert.deepEqual([...runwaySourceIds(st.methods, card)], ['card-x']);
  assert.equal(runwayFor(card, st, '2026-04-10')!.monthlyDrain, 0);
  assert.equal(runwayFor(giftStore, st, '2026-04-10')!.monthlyDrain, 10);
});

test('maskForPublic never sends linkedMethodId', () => {
  const pub = maskForPublic(state());
  assert.ok(pub.methods.length > 0);
  assert.ok(pub.methods.every((m) => m.linkedMethodId === undefined));
  assert.ok(!JSON.stringify(pub.methods).includes('linkedMethodId'));
});

// 支付方式之间的绑定关系：商店账号（App Store / Google Play）绑定一张卡或钱包付费，
// linkedMethodId 指向资金来源。纯函数，浏览器与 Worker 共用；不依赖计费逻辑，避免与 billing 循环引用。
import type { PaymentMethod } from './types.ts';

type MethodRef = Pick<PaymentMethod, 'id' | 'linkedMethodId' | 'balance'>;

/** 直接绑定到这张卡/钱包的支付方式（反向关联，如绑了这张卡的商店账号） */
export function methodsLinkedTo<T extends MethodRef>(methods: readonly T[], id: string): T[] {
  return methods.filter((m) => m.linkedMethodId === id && m.id !== id);
}

/**
 * 校验一条绑定：目标必须存在、不能绑自己、不能成环（A→B→A）。
 * candidate 可以是尚未入库的新记录；同 id 的旧记录以 candidate 为准。
 * 返回出错原因，合法时返回 undefined。旧数据里指向已删卡的悬空引用不在这里处理，读取时忽略。
 */
export function methodLinkError(methods: readonly MethodRef[], candidate: MethodRef): 'self' | 'missing' | 'cycle' | undefined {
  const target = candidate.linkedMethodId;
  if (!target) return undefined;
  if (target === candidate.id) return 'self';
  const byId = new Map(methods.map((m) => [m.id, m]));
  byId.set(candidate.id, candidate);
  if (!byId.has(target)) return 'missing';
  const seen = new Set<string>([candidate.id]);
  let cur: string | undefined = target;
  while (cur) {
    if (seen.has(cur)) return 'cycle';
    seen.add(cur);
    cur = byId.get(cur)?.linkedMethodId;
  }
  return undefined;
}

/** 编辑表单可选的绑定目标：排除自己，以及绑上去会成环的（其资金链已经过自己） */
export function linkableMethods<T extends MethodRef>(methods: readonly T[], selfId: string): T[] {
  return methods.filter((m) => m.id !== selfId && !methodLinkError(methods, { id: selfId, linkedMethodId: m.id }));
}

/**
 * 续航计算里归到这张卡名下的来源 id 集合：卡本身，加上经绑定链最终由它出钱的商店账号。
 * 中间账号自己设了余额（如礼品卡余额）时，扣款先算它的，不再往上归——
 * 余额耗尽后转扣绑定卡的那一段不建模，避免同一笔在两处重复扣。
 */
export function runwaySourceIds(methods: readonly MethodRef[], method: MethodRef): Set<string> {
  const ids = new Set<string>([method.id]);
  let frontier = [method.id];
  while (frontier.length) {
    const next: string[] = [];
    for (const m of methods) {
      if (m.linkedMethodId && frontier.includes(m.linkedMethodId) && m.balance == null && !ids.has(m.id)) {
        ids.add(m.id);
        next.push(m.id);
      }
    }
    frontier = next;
  }
  return ids;
}

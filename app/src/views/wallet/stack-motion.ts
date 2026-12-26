import { STACK_TUCK } from '../../../../shared/wallet-stack.ts';

/** 一张卡此刻要去的位置 */
export interface StackTarget {
  x: number;
  y: number;
  w: number;
  h: number;
  /** 不透明度；收起的卡是 0 */
  o: number;
  /** 晚多少毫秒出发，让几层卡依次插进去 */
  wait: number;
  /** 站在哪一侧；换到另一侧时不横穿画面 */
  side?: -1 | 1;
  /** 跟手拖动时跟着走多少 */
  follow: number;
}

const KEYS = ['x', 'y', 'w', 'h', 'o'] as const;
type Values = Record<(typeof KEYS)[number], number>;
interface Card {
  el: HTMLElement;
  now: Values;
  speed: Values;
  target: StackTarget;
  hold: number;
}

const still = (): Values => ({ x: 0, y: 0, w: 0, h: 0, o: 0 });
/** 位移稍有回弹，尺寸和透明度不过冲 */
const STIFFNESS = 220;
const damping = (key: (typeof KEYS)[number]) => (key === 'x' || key === 'y' ? 24 : 30);

/**
 * 卡片在三种站位之间移动的弹簧。每个账户从头到尾是同一个元素，换选中的账户时从当前位置接着走，
 * 连点几下也不会跳。直接写元素样式，不经过 React 渲染。
 */
export class StackMotion {
  private cards = new Map<string, Card>();
  private frame = 0;
  private last = 0;
  private pan = 0;

  place(host: HTMLElement, targets: ReadonlyMap<string, StackTarget>, jump: boolean) {
    const now = performance.now();
    const seen = new Set<string>();
    host.querySelectorAll<HTMLElement>('[data-acct]').forEach((el) => {
      const id = el.dataset.acct!;
      const target = targets.get(id);
      if (!target) return;
      seen.add(id);
      const card = this.cards.get(id);
      if (!card || card.el !== el || jump) {
        this.cards.set(id, { el, now: { x: target.x, y: target.y, w: target.w, h: target.h, o: target.o }, speed: still(), target, hold: 0 });
        return;
      }
      if (card.target.side && target.side && card.target.side !== target.side && target.o) {
        // 从一头绕到另一头：在新的一侧淡入
        card.now = { ...card.now, x: target.x + target.side * 50, y: target.y, o: 0 };
        card.speed = still();
      }
      card.hold = card.target.side && target.side ? 0 : now + target.wait;
      card.target = target;
    });
    for (const id of this.cards.keys()) if (!seen.has(id)) this.cards.delete(id);
    if (jump) this.paint();
    else this.kick();
  }

  /** 左右拖动时整排跟手 */
  drag(dx: number) {
    this.pan = dx;
    this.kick();
  }

  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private kick() {
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.step);
  }

  private paint() {
    for (const { el, now } of this.cards.values()) {
      el.style.transform = `translate3d(${now.x}px, ${now.y}px, 0)`;
      el.style.width = `${Math.max(0, now.w)}px`;
      el.style.height = `${Math.max(0, now.h)}px`;
      el.style.opacity = String(Math.max(0, Math.min(1, now.o)));
      el.style.visibility = now.o < 0.01 ? 'hidden' : '';
    }
  }

  private step = (time: number) => {
    let left = Math.min(0.05, (time - this.last) / 1000);
    this.last = time;
    const goal = (c: Card, k: (typeof KEYS)[number]) => (k === 'x' ? c.target.x + this.pan * c.target.follow : c.target[k]);
    while (left > 0) {
      const dt = Math.min(0.008, left);
      left -= dt;
      for (const c of this.cards.values()) {
        if (time < c.hold) continue;
        for (const k of KEYS) {
          c.speed[k] += (STIFFNESS * (goal(c, k) - c.now[k]) - damping(k) * c.speed[k]) * dt;
          c.now[k] += c.speed[k] * dt;
        }
      }
    }
    let moving = false;
    for (const c of this.cards.values()) {
      const settled = time >= c.hold && KEYS.every((k) => Math.abs(goal(c, k) - c.now[k]) < (k === 'o' ? 0.005 : 0.15) && Math.abs(c.speed[k]) < 2);
      if (!settled) moving = true;
      else {
        for (const k of KEYS) c.now[k] = goal(c, k);
        c.speed = still();
      }
    }
    this.paint();
    this.frame = moving ? requestAnimationFrame(this.step) : 0;
  };
}

/** 元素相对舞台的位置：不受正在播的位移动画影响 */
export function offsetWithin(el: HTMLElement, host: HTMLElement) {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node && node !== host) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

const EASE = 'cubic-bezier(0.2, 0.9, 0.25, 1)';

/** 换了选中的账户：账单像小票一样从卡下面吐出来，托盘高度跟着变，卡面扫过一道光 */
export function playTray(host: HTMLElement, from: number) {
  host.querySelectorAll<HTMLElement>('.wk-groups > *').forEach((group, i) => {
    group.querySelectorAll<HTMLElement>(':scope > .wk-paper').forEach((paper) =>
      paper.animate(
        [
          { clipPath: 'inset(0 -8px 100% -8px)', transform: `translateY(-${STACK_TUCK - 4}px)`, opacity: 0.2 },
          { clipPath: 'inset(0 -8px -8px -8px)', transform: 'none', opacity: 1 },
        ],
        { duration: 520, delay: 110 + Math.min(i, 6) * 55, easing: EASE, fill: 'backwards' },
      ),
    );
  });
  const tray = host.querySelector<HTMLElement>('.wk-tray');
  const to = tray?.offsetHeight ?? 0;
  if (tray && from && Math.abs(to - from) > 2) tray.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 380, easing: EASE });
  host.querySelector('.wk-acct.center .wk-shine')?.animate([{ transform: 'translateX(-120%)' }, { transform: 'translateX(220%)' }], {
    duration: 900,
    delay: 160,
    easing: 'ease-in-out',
  });
}

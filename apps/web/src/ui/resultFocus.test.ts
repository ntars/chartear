import { describe, expect, it } from "vitest";
import { createWaitIntent, type WaitDocument, type WaitWindow } from "./resultFocus";

/**
 * 等待意图定向回归：用注入的假文档/窗口 + 模拟输入事件，驱动**真实**的
 * createWaitIntent 接线，检查实际焦点落点与「消费一次」语义，而不是只测一个布尔判断。
 * 真实浏览器里的 keydown/触摸等会由浏览器翻译成 focusin / pointerdown / wheel / blur，
 * 这里直接投递这些事件来覆盖真实接线。
 */

interface FakeElement extends Element {
  focusCalls: number;
  scrollCalls: unknown[];
}

function makeEnv() {
  const docListeners = new Map<string, Set<EventListener>>();
  const winListeners = new Map<string, Set<EventListener>>();
  let active: Element | null = null;
  let hidden = false;
  let hasFocus = true;

  const makeElement = (name: string): FakeElement => {
    const el = {
      name,
      focusCalls: 0,
      scrollCalls: [] as unknown[],
      focus() {
        el.focusCalls += 1;
        active = el as unknown as Element;
      },
      getBoundingClientRect() {
        return { height: 40, width: 100, top: 0, bottom: 40, left: 0, right: 100, x: 0, y: 0 };
      },
      scrollIntoView(options: unknown) {
        el.scrollCalls.push(options);
      },
    };
    return el as unknown as FakeElement;
  };

  const body = makeElement("body");
  const documentElement = makeElement("html");

  const doc: WaitDocument = {
    get activeElement() {
      return active;
    },
    body,
    documentElement,
    get hidden() {
      return hidden;
    },
    hasFocus: () => hasFocus,
    addEventListener(type, listener) {
      let set = docListeners.get(type);
      if (!set) {
        set = new Set();
        docListeners.set(type, set);
      }
      set.add(listener);
    },
    removeEventListener(type, listener) {
      docListeners.get(type)?.delete(listener);
    },
  };

  const win: WaitWindow = {
    innerHeight: 800,
    addEventListener(type, listener) {
      let set = winListeners.get(type);
      if (!set) {
        set = new Set();
        winListeners.set(type, set);
      }
      set.add(listener);
    },
    removeEventListener(type, listener) {
      winListeners.get(type)?.delete(listener);
    },
  };

  const dispatchDoc = (type: string, target: Element | null) => {
    const set = docListeners.get(type);
    if (set) for (const fn of set) fn({ type, target } as unknown as Event);
  };
  const dispatchWin = (type: string) => {
    const set = winListeners.get(type);
    if (set) for (const fn of set) fn({ type } as unknown as Event);
  };

  return {
    doc,
    win,
    body,
    documentElement,
    makeElement,
    dispatchDoc,
    dispatchWin,
    setActive: (el: Element | null) => {
      active = el;
    },
    getActive: () => active,
    setHidden: (value: boolean) => {
      hidden = value;
    },
    setHasFocus: (value: boolean) => {
      hasFocus = value;
    },
    docListenerTypes: () => [...docListeners.keys()],
  };
}

describe("createWaitIntent（真实接线：模拟输入 → 实际焦点）", () => {
  it("手选后用户仍在发起控件上：消费时把焦点送到结果标题并滚动一次", () => {
    const env = makeEnv();
    const opener = env.makeElement("upload");
    const result = env.makeElement("result");
    env.setActive(opener);
    const intent = createWaitIntent({ runId: 1, opener, doc: env.doc, win: env.win });

    expect(intent.active()).toBe(true);
    expect(intent.consume(result)).toBe(true);
    expect(env.getActive()).toBe(result);
    expect(result.focusCalls).toBe(1);
    expect(result.scrollCalls).toEqual([{ block: "center" }]);
  });

  it("发起控件被禁用/卸载、焦点回落 body（控件自身状态变化）：仍移焦", () => {
    const env = makeEnv();
    const opener = env.makeElement("upload");
    const result = env.makeElement("result");
    env.setActive(env.body);
    const intent = createWaitIntent({ runId: 1, opener, doc: env.doc, win: env.win });

    expect(intent.consume(result)).toBe(true);
    expect(env.getActive()).toBe(result);
  });

  it("控件自身卸载时浏览器在 body 上触发 focusin：不算主动离开，仍移焦", () => {
    const env = makeEnv();
    const opener = env.makeElement("upload");
    const result = env.makeElement("result");
    const intent = createWaitIntent({ runId: 1, opener, doc: env.doc, win: env.win });

    env.dispatchDoc("focusin", env.body);
    env.dispatchDoc("focusin", env.documentElement);
    expect(intent.active()).toBe(true);
    env.setActive(env.body);
    expect(intent.consume(result)).toBe(true);
  });

  it("用户点击空白（pointerdown 落在 body）：撤销，不再移焦", () => {
    const env = makeEnv();
    const opener = env.makeElement("upload");
    const result = env.makeElement("result");
    env.setActive(opener);
    const intent = createWaitIntent({ runId: 1, opener, doc: env.doc, win: env.win });

    env.dispatchDoc("pointerdown", env.body);
    expect(intent.active()).toBe(false);
    expect(intent.consume(result)).toBe(false);
    expect(env.getActive()).not.toBe(result);
    expect(result.focusCalls).toBe(0);
  });

  it("用户把焦点移到别的控件（focusin 落到其它按钮）：撤销，不再移焦", () => {
    const env = makeEnv();
    const opener = env.makeElement("upload");
    const result = env.makeElement("result");
    const other = env.makeElement("other");
    const intent = createWaitIntent({ runId: 1, opener, doc: env.doc, win: env.win });

    env.dispatchDoc("focusin", other);
    expect(intent.active()).toBe(false);
    expect(intent.consume(result)).toBe(false);
    expect(env.getActive()).not.toBe(result);
  });

  it("用户切到别的页签（visibilitychange 且 hidden）：撤销", () => {
    const env = makeEnv();
    const opener = env.makeElement("upload");
    const result = env.makeElement("result");
    const intent = createWaitIntent({ runId: 1, opener, doc: env.doc, win: env.win });

    env.setHidden(true);
    env.dispatchDoc("visibilitychange", null);
    expect(intent.active()).toBe(false);
    expect(intent.consume(result)).toBe(false);
  });

  it("窗口失焦（blur）：撤销", () => {
    const env = makeEnv();
    const opener = env.makeElement("upload");
    const result = env.makeElement("result");
    const intent = createWaitIntent({ runId: 1, opener, doc: env.doc, win: env.win });

    env.dispatchWin("blur");
    expect(intent.active()).toBe(false);
    expect(intent.consume(result)).toBe(false);
  });

  it("用户滚轮（wheel）：撤销", () => {
    const env = makeEnv();
    const opener = env.makeElement("upload");
    const result = env.makeElement("result");
    const intent = createWaitIntent({ runId: 1, opener, doc: env.doc, win: env.win });

    env.dispatchDoc("wheel", null);
    expect(intent.active()).toBe(false);
    expect(intent.consume(result)).toBe(false);
  });

  it("显式 cancel（取消/失败/新一轮/卸载）：撤销，不再移焦", () => {
    const env = makeEnv();
    const opener = env.makeElement("upload");
    const result = env.makeElement("result");
    env.setActive(opener);
    const intent = createWaitIntent({ runId: 1, opener, doc: env.doc, win: env.win });

    intent.cancel();
    expect(intent.active()).toBe(false);
    expect(intent.consume(result)).toBe(false);
    expect(result.focusCalls).toBe(0);
  });

  it("消费一次即失效：后台增强回写 chart 再次触发也不会再移焦", () => {
    const env = makeEnv();
    const opener = env.makeElement("upload");
    const first = env.makeElement("result-1");
    const second = env.makeElement("result-2");
    env.setActive(opener);
    const intent = createWaitIntent({ runId: 1, opener, doc: env.doc, win: env.win });

    expect(intent.consume(first)).toBe(true);
    expect(intent.active()).toBe(false);
    expect(intent.consume(second)).toBe(false);
    expect(second.focusCalls).toBe(0);
  });

  it("消费时焦点已在别的控件：不抢焦", () => {
    const env = makeEnv();
    const opener = env.makeElement("upload");
    const result = env.makeElement("result");
    const other = env.makeElement("other");
    env.setActive(other);
    const intent = createWaitIntent({ runId: 1, opener, doc: env.doc, win: env.win });

    expect(intent.consume(result)).toBe(false);
    expect(env.getActive()).not.toBe(result);
    expect(result.focusCalls).toBe(0);
  });

  it("消费时页面已隐藏或窗口已失焦：不移焦", () => {
    const env = makeEnv();
    const opener = env.makeElement("upload");
    const result = env.makeElement("result");
    env.setActive(opener);
    const intent = createWaitIntent({ runId: 1, opener, doc: env.doc, win: env.win });

    env.setHidden(true);
    expect(intent.consume(result)).toBe(false);

    env.setHidden(false);
    env.setHasFocus(false);
    const intent2 = createWaitIntent({ runId: 2, opener, doc: env.doc, win: env.win });
    expect(intent2.consume(result)).toBe(false);
    expect(result.focusCalls).toBe(0);
  });
});

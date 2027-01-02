/**
 * 读图完成后的“受保护的等待意图”（无障碍）。
 *
 * 手动选图、点重试等**用户发起**的读取会创建一个绑定本轮 runId 与发起控件的等待意图。
 * 只有在意图未被撤销、且用户此刻确实仍在等待本轮成功时，才会把焦点送到结果标题并**消费一次**。
 *
 * 关键点：
 * - 不再凭「焦点是否落到 body」判定等待：用户点空白、主动移焦、再因控件卸载回落 body，都不会被抢焦。
 *   是否“已离开”只由**用户主动操作**决定（pointerdown / focusin 到别的控件 / wheel / 切页 / 窗口失焦 / pagehide）。
 * - 控件自身卸载或禁用导致焦点回落 body，不算主动离开。
 * - 后台增强回写 chart 时没有意图，不会再次触发；消费一次后即失效。
 * - 新一轮、取消、失败、卸载都由调用方显式 `cancel()`。
 */

/** 该模块只依赖文档/窗口的最小接口，便于在无浏览器环境注入替身测试。 */
export interface WaitDocument {
  activeElement: Element | null;
  body: Element | null;
  documentElement: Element | null;
  readonly hidden: boolean;
  hasFocus(): boolean;
  addEventListener(
    type: string,
    listener: EventListener,
    options?: boolean | AddEventListenerOptions,
  ): void;
  removeEventListener(
    type: string,
    listener: EventListener,
    options?: boolean | AddEventListenerOptions,
  ): void;
}

export interface WaitWindow {
  readonly innerHeight: number;
  addEventListener(
    type: string,
    listener: EventListener,
    options?: boolean | AddEventListenerOptions,
  ): void;
  removeEventListener(
    type: string,
    listener: EventListener,
    options?: boolean | AddEventListenerOptions,
  ): void;
}

export interface WaitIntent {
  /** 绑定的读取轮次。 */
  readonly runId: number;
  /** 是否仍处于「等待」状态（未被撤销、未被消费）。 */
  active(): boolean;
  /** 撤销意图：主动离开、切页、取消、失败、新一轮、卸载均调用它。 */
  cancel(): void;
  /**
   * 若仍在等待本轮成功，则把焦点送到 `target` 并消费一次，返回是否移动。
   * 已撤销 / 已消费 / 页面隐藏 / 窗口失焦 / 焦点已在别的控件 → 不移动。
   */
  consume(target: Element | null): boolean;
}

export interface WaitIntentOptions {
  runId: number;
  /** 发起本轮读取的控件。 */
  opener: Element;
  doc?: WaitDocument;
  win?: WaitWindow;
}

export function createWaitIntent(options: WaitIntentOptions): WaitIntent {
  const doc: WaitDocument = options.doc ?? document;
  const win: WaitWindow = options.win ?? window;
  const opener = options.opener;
  let state: "waiting" | "cancelled" | "consumed" = "waiting";

  const onPointerDown = (ev: Event) => {
    if (state !== "waiting") return;
    // 发起本轮的那次点击发生在意图创建之前；此后的任何落点不是发起控件的按下都视为主动离开。
    if ((ev.target as Element | null) !== opener) cancel();
  };
  const onFocusIn = (ev: Event) => {
    if (state !== "waiting") return;
    const target = ev.target as Element | null;
    if (target === opener) return;
    // 控件自身卸载/禁用后焦点回落到文档，不算主动离开。
    if (target === null || target === doc.body || target === doc.documentElement) return;
    cancel();
  };
  const onWheel = () => {
    if (state === "waiting") cancel();
  };
  const onVisibility = () => {
    if (doc.hidden) cancel();
  };
  const onWindowBlur = () => cancel();
  const onPageHide = () => cancel();

  const detach = () => {
    doc.removeEventListener("pointerdown", onPointerDown, true);
    doc.removeEventListener("focusin", onFocusIn, true);
    doc.removeEventListener("wheel", onWheel, true);
    doc.removeEventListener("visibilitychange", onVisibility);
    win.removeEventListener("blur", onWindowBlur);
    win.removeEventListener("pagehide", onPageHide);
  };
  const cancel = () => {
    if (state !== "waiting") return;
    state = "cancelled";
    detach();
  };

  doc.addEventListener("pointerdown", onPointerDown, { capture: true, passive: true });
  doc.addEventListener("focusin", onFocusIn, { capture: true, passive: true });
  doc.addEventListener("wheel", onWheel, { capture: true, passive: true });
  doc.addEventListener("visibilitychange", onVisibility);
  win.addEventListener("blur", onWindowBlur);
  win.addEventListener("pagehide", onPageHide);

  return {
    runId: options.runId,
    active: () => state === "waiting",
    cancel,
    consume(target) {
      if (state !== "waiting") return false;
      state = "consumed";
      detach();
      if (doc.hidden || !doc.hasFocus()) return false;
      const active = doc.activeElement;
      // 只有「焦点仍在发起控件或已回落到文档」才算仍在此处等待；焦点已在别的控件则不动。
      if (
        active !== null &&
        active !== opener &&
        active !== doc.body &&
        active !== doc.documentElement
      ) {
        return false;
      }
      if (target === null) return false;
      const targetEl = target as HTMLElement;
      targetEl.focus({ preventScroll: true });
      if (doc.activeElement !== target) return false;
      const height = targetEl.getBoundingClientRect().height;
      targetEl.scrollIntoView({ block: height > win.innerHeight ? "start" : "center" });
      return true;
    },
  };
}

import { describe, expect, it, vi } from "vitest";
import { createRetryGate, decodeReadSource, runHistoryDecode } from "./readRound";

function fakeBitmap() {
  const close = vi.fn();
  return { bitmap: { close } as unknown as ImageBitmap, close };
}

/** 选图解码过期守卫：迟到的旧解码结果必须丢弃，不覆盖新一轮。 */
describe("decodeReadSource", () => {
  it("解码成功且仍是当前轮：返回该位图", async () => {
    const { bitmap, close } = fakeBitmap();
    const result = await decodeReadSource(
      async () => bitmap,
      () => true,
    );
    expect(result).toEqual({ ok: true, bitmap });
    expect(close).not.toHaveBeenCalled();
  });

  it("解码成功但期间已开始新一轮：标记 stale 并释放位图（A 迟到不覆盖 B）", async () => {
    const { bitmap, close } = fakeBitmap();
    // 模拟：解码是异步的，期间当前轮次已变（isCurrent 变为 false）。
    let current = true;
    const pending = decodeReadSource(
      () =>
        new Promise<ImageBitmap>((resolve) => {
          current = false; // 解码尚未返回时，用户又选了下一张
          resolve(bitmap);
        }),
      () => current,
    );
    const result = await pending;
    expect(result).toEqual({ ok: false, stale: true });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("解码失败且仍是当前轮：返回错误信息，不标 stale", async () => {
    const result = await decodeReadSource(
      async () => {
        throw new Error("请选择图片文件");
      },
      () => true,
    );
    expect(result).toEqual({ ok: false, stale: false, message: "请选择图片文件" });
  });

  it("解码失败且期间已开始新一轮：忽略错误，标记 stale（旧轮不再提示）", async () => {
    let current = true;
    const result = await decodeReadSource(
      () =>
        new Promise<ImageBitmap>((_resolve, reject) => {
          current = false;
          reject(new Error("boom"));
        }),
      () => current,
    );
    expect(result).toEqual({ ok: false, stale: true });
  });
});

/** 可重试来源门：只有本轮成功解码、分析失败的原图可被重试读到。 */
describe("createRetryGate", () => {
  it("分析失败后 retain 本轮原图，重试可读到", () => {
    const { bitmap } = fakeBitmap();
    const gate = createRetryGate();
    expect(gate.source()).toBeNull();
    gate.retain(bitmap);
    expect(gate.source()).toBe(bitmap);
  });

  it("新一轮 invalidate 后，旧轮原图不再可读（不跨轮重试）", () => {
    const { bitmap } = fakeBitmap();
    const gate = createRetryGate();
    gate.retain(bitmap);
    gate.invalidate();
    expect(gate.source()).toBeNull();
  });
});

/** 打开历史的时序：解码前先作废重试来源，解码失败/过期都不留下可重试对象。 */
describe("runHistoryDecode", () => {
  it("解码成功且仍是当前轮：返回位图", async () => {
    const { bitmap } = fakeBitmap();
    const invalidate = vi.fn();
    const result = await runHistoryDecode(
      { invalidate, isCurrent: () => true },
      async () => bitmap,
    );
    expect(result).toEqual({ ok: true, bitmap });
  });

  it("invalidate 在 decode 之前调用（解码前就作废旧轮来源）", async () => {
    const order: string[] = [];
    const result = await runHistoryDecode(
      {
        invalidate: () => order.push("invalidate"),
        isCurrent: () => true,
      },
      async () => {
        order.push("decode");
        return fakeBitmap().bitmap;
      },
    );
    expect(order).toEqual(["invalidate", "decode"]);
    expect(result.ok).toBe(true);
  });

  it("历史缩略图解码失败（null）：返回 failed，不留下可重试来源", async () => {
    const gate = createRetryGate();
    const { bitmap: oldOne } = fakeBitmap();
    gate.retain(oldOne);
    const result = await runHistoryDecode(
      { invalidate: () => gate.invalidate(), isCurrent: () => true },
      async () => null,
    );
    expect(result).toEqual({ ok: false, reason: "failed" });
    expect(gate.source()).toBeNull();
  });

  it("解码期间已开始新一轮：返回 stale 并释放位图", async () => {
    const { bitmap, close } = fakeBitmap();
    let current = true;
    const result = await runHistoryDecode(
      { invalidate: () => {}, isCurrent: () => current },
      async () => {
        current = false;
        return bitmap;
      },
    );
    expect(result).toEqual({ ok: false, reason: "stale" });
    expect(close).toHaveBeenCalledTimes(1);
  });
});

/** 定向回归：A 分析失败留下可重试来源 → 打开损坏的历史 B → 重试不能读回 A。 */
describe("A 失败 → 历史 B 损坏 → 重试不可读回 A（真实时序）", () => {
  it("历史入口先作废来源；历史 B 解码失败后来源仍为空，重试读不到 A", async () => {
    const { bitmap: a } = fakeBitmap();
    const gate = createRetryGate();
    // 第 1 步：分析 A 成功解码、分析失败 → 本轮原图被 retain。
    gate.retain(a);
    expect(gate.source()).toBe(a);

    // 第 2 步：用户点开一条损坏的历史记录 B。历史入口必须先作废来源再解码。
    const result = await runHistoryDecode(
      { invalidate: () => gate.invalidate(), isCurrent: () => true },
      async () => null,
    );
    expect(result).toEqual({ ok: false, reason: "failed" });

    // 第 3 步：此时错误框若提供「重试」，它只能读 gate.source()——必须为空，不能是 A。
    expect(gate.source()).toBeNull();
  });

  it("历史 B 解码很慢、期间用户又选了新图：历史结果过期丢弃，来源仍为空", async () => {
    const { bitmap: a } = fakeBitmap();
    const { bitmap: b, close: closeB } = fakeBitmap();
    const gate = createRetryGate();
    gate.retain(a);

    let current = true;
    const history = runHistoryDecode(
      { invalidate: () => gate.invalidate(), isCurrent: () => current },
      async () => b,
    );
    // 历史解码尚未返回，用户已开始新一轮（新入口会自行 invalidate；这里模拟 isCurrent 变假）。
    current = false;
    const result = await history;
    expect(result).toEqual({ ok: false, reason: "stale" });
    expect(closeB).toHaveBeenCalledTimes(1);
    expect(gate.source()).toBeNull();
  });
});

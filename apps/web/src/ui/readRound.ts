/**
 * 选图解码的「过期守卫」（无障碍/正确性）：解码是异步的，用户可能在上一张图还没解码完时
 * 又选了下一张，或取消/离开了当前读取。每次读取开始时 `runIdRef` 自增；晚到的旧结果 runId
 * 与当前不一致，必须丢弃，避免旧图覆盖新图（例如 A 解码慢、B 解码快，A 迟到却盖住 B）。
 *
 * 之前的官方实现先 `pickChartImage(file)` 解码、再进入 pipeline；解码发生在 runId 自增之前，
 * 因此迟到的 A 仍会以「当前轮」身份写入状态。把解码放进本轮、并在这里统一判断，就能保证
 * 只有当前轮的结果生效。
 */
export type DecodeResult =
  | { ok: true; bitmap: ImageBitmap }
  | { ok: false; stale: true }
  | { ok: false; stale: false; message: string };

export type IsCurrentRead = () => boolean;

/**
 * 解码本轮读取的原图，给出三种明确结果：
 * - `ok`：解码成功且仍属于当前轮，可以继续分析；
 * - `stale`：解码期间已经开始新一轮（或被取消），结果必须丢弃——过期守卫的核心；
 * - 失败：解码失败且仍属于当前轮，交给调用方提示，且不留下可重试的原图。
 */
export async function decodeReadSource(
  decode: () => Promise<ImageBitmap>,
  isCurrent: IsCurrentRead,
): Promise<DecodeResult> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await decode();
  } catch (err) {
    if (!isCurrent()) return { ok: false, stale: true };
    return {
      ok: false,
      stale: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }
  if (!isCurrent()) {
    bitmap.close();
    return { ok: false, stale: true };
  }
  return { ok: true, bitmap };
}

/**
 * 可重试来源门：只有「本轮成功解码、分析失败」的原图才允许重试。
 * - 新一轮开始 / 打开历史等入口必须先 `invalidate()`，确保解码失败或旧异步返回后不能读回上一张图；
 * - 分析失败才 `retain()` 本轮原图；
 * - 重试按钮只读 `source()`。
 */
export interface RetryGate {
  invalidate(): void;
  retain(bitmap: ImageBitmap): void;
  source(): ImageBitmap | null;
}

export function createRetryGate(): RetryGate {
  let bitmap: ImageBitmap | null = null;
  return {
    invalidate: () => {
      bitmap = null;
    },
    retain: (next) => {
      bitmap = next;
    },
    source: () => bitmap,
  };
}

export type HistoryDecodeResult =
  { ok: true; bitmap: ImageBitmap } | { ok: false; reason: "stale" | "failed" };

/**
 * 打开历史记录的时序：**解码前**先作废旧轮可重试来源与待处理焦点（`invalidate`），
 * 之后的解码若已开始新一轮（`isCurrent` 为假）或返回空，都不写入状态、不留下可重试来源。
 * 因此「分析 A 失败后打开损坏的历史 B」不会让重试读回 A。
 */
export async function runHistoryDecode(
  hooks: { invalidate: () => void; isCurrent: IsCurrentRead },
  decode: () => Promise<ImageBitmap | null>,
): Promise<HistoryDecodeResult> {
  hooks.invalidate();
  const bitmap = await decode();
  if (!hooks.isCurrent()) {
    bitmap?.close();
    return { ok: false, reason: "stale" };
  }
  if (!bitmap) return { ok: false, reason: "failed" };
  return { ok: true, bitmap };
}

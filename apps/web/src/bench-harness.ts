import { answer } from "@chartear/narrate";
import { analyzeChart } from "./pipeline";

/**
 * 评测夹具（仅 Vite dev 可用，不进入产品构建）。
 * 由 `pnpm bench:real`（scripts/bench-real.ts）通过 Chromium 调用：
 * 把合成图 SVG 在页面内栅格化，跑与产品相同的真实管线
 * （extract-geo + Tesseract OCR → fuse → verify → narrate），把预测交回 Node 记分。
 */

export interface BenchPredictionDto {
  chartType: string;
  points: { label: string | null; value: number | null }[];
  conflictReported: boolean;
}

export interface BenchConflictDto {
  kind: string;
  pointIndex?: number;
  message: string;
}

export interface BenchCaseRunResult {
  ok: boolean;
  ms: number;
  prediction: BenchPredictionDto | null;
  answered: string | null;
  /** 核验状态：pass / warn / fail；未产出 IR 时为 null。 */
  verification: string | null;
  /** 整体置信度（0–0.95）；未产出 IR 时为 null。 */
  confidence: number | null;
  /** 核验冲突明细（调试与 --verbose 用）。 */
  conflicts?: BenchConflictDto[];
  /** 失败阶段或原因（ok=false 时）。 */
  error?: string;
}

declare global {
  interface Window {
    __benchReady?: boolean;
    __benchRun?: (
      svg: string,
      question: string,
      degradation?: string,
      options?: { verification?: boolean },
    ) => Promise<BenchCaseRunResult>;
  }
}

/** 评测夹具专用：对栅格图施加手机翻拍常见退化（模糊/旋转/JPEG/低清/反光/偏色）。 */
async function applyDegradation(bitmap: ImageBitmap, kind: string): Promise<ImageBitmap> {
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (kind === "blur") {
    ctx.filter = "blur(1.2px)";
    ctx.drawImage(bitmap, 0, 0);
    ctx.filter = "none";
  } else if (kind === "rotate") {
    // 顺时针 3° 并放大 6% 避免四角露出白边
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((3 * Math.PI) / 180);
    ctx.scale(1.06, 1.06);
    ctx.translate(-canvas.width / 2, -canvas.height / 2);
    ctx.drawImage(bitmap, 0, 0);
  } else if (kind === "lowres") {
    const small = document.createElement("canvas");
    small.width = Math.round(canvas.width * 0.55);
    small.height = Math.round(canvas.height * 0.55);
    const sctx = small.getContext("2d");
    if (!sctx) throw new Error("无法创建 Canvas 2D 上下文");
    sctx.imageSmoothingEnabled = true;
    sctx.fillStyle = "#ffffff";
    sctx.fillRect(0, 0, small.width, small.height);
    sctx.drawImage(bitmap, 0, 0, small.width, small.height);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
  } else if (kind === "jpeg") {
    ctx.drawImage(bitmap, 0, 0);
    const url = canvas.toDataURL("image/jpeg", 0.42);
    const img = new Image();
    img.src = url;
    await img.decode();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
  } else if (kind === "glare") {
    ctx.drawImage(bitmap, 0, 0);
    const g = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.45, "rgba(255,255,255,0.38)");
    g.addColorStop(0.6, "rgba(255,255,255,0.05)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  } else if (kind === "tint") {
    ctx.drawImage(bitmap, 0, 0);
    ctx.fillStyle = "rgba(214,176,120,0.28)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  } else {
    ctx.drawImage(bitmap, 0, 0);
  }
  return createImageBitmap(canvas);
}

async function rasterizeSvg(svg: string): Promise<ImageBitmap> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const width = img.naturalWidth || 720;
    const height = img.naturalHeight || 480;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return createImageBitmap(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function runCase(
  svg: string,
  question: string,
  degradation?: string,
  options?: { verification?: boolean },
): Promise<BenchCaseRunResult> {
  const t0 = performance.now();
  try {
    let bitmap = await rasterizeSvg(svg);
    if (degradation) {
      const degraded = await applyDegradation(bitmap, degradation);
      bitmap.close();
      bitmap = degraded;
    }
    const { ir } = await analyzeChart(bitmap, {
      assetBase: "/ocr",
      ...(options?.verification === false ? { verification: false } : {}),
    });
    bitmap.close();
    const points = (ir.series[0]?.points ?? []).map((p) => ({
      label: p.label ?? null,
      value: p.value,
    }));
    const ms = Math.round(performance.now() - t0);
    return {
      ok: true,
      ms,
      verification: ir.verification.status,
      confidence: ir.verification.overallConfidence,
      conflicts: ir.verification.conflicts.map((conflict) => ({
        kind: conflict.kind,
        ...(conflict.target.pointIndex !== undefined
          ? { pointIndex: conflict.target.pointIndex }
          : {}),
        message: conflict.messageToUser,
      })),
      prediction: {
        chartType: ir.chartType,
        points,
        conflictReported: ir.verification.status !== "pass",
      },
      answered: answer(ir, question).text,
    };
  } catch (error) {
    const ms = Math.round(performance.now() - t0);
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    return {
      ok: false,
      ms,
      prediction: null,
      answered: null,
      verification: null,
      confidence: null,
      error: message,
    };
  }
}

window.__benchRun = runCase;
window.__benchReady = true;
const log = document.getElementById("bench-log");
if (log) log.textContent = "bench harness ready";

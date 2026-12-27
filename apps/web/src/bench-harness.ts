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

export interface BenchCaseRunResult {
  ok: boolean;
  ms: number;
  prediction: BenchPredictionDto | null;
  answered: string | null;
  /** 核验状态：pass / warn / fail；未产出 IR 时为 null。 */
  verification: string | null;
  /** 失败阶段或原因（ok=false 时）。 */
  error?: string;
}

declare global {
  interface Window {
    __benchReady?: boolean;
    __benchRun?: (svg: string, question: string) => Promise<BenchCaseRunResult>;
  }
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

async function runCase(svg: string, question: string): Promise<BenchCaseRunResult> {
  const t0 = performance.now();
  try {
    const bitmap = await rasterizeSvg(svg);
    const { ir } = await analyzeChart(bitmap, { assetBase: "/ocr" });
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
    return { ok: false, ms, prediction: null, answered: null, verification: null, error: message };
  }
}

window.__benchRun = runCase;
window.__benchReady = true;
const log = document.getElementById("bench-log");
if (log) log.textContent = "bench harness ready";

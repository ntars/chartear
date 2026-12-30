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
  points: {
    label: string | null;
    value: number | null;
    source?: string;
    flags?: string[];
    /** 堆叠柱各段读数（自上而下），评测时与整柱读数一并计入召回。 */
    segments?: (number | null)[];
  }[];
  conflictReported: boolean;
  /** 融合层标注的不支持项（如 stacked / dual-axis）。 */
  unsupported?: string[];
  seriesCount?: number;
  /** 数值轴标定状态（左轴；右轴看 yAxisRight）。 */
  calibrated?: boolean;
  calibSource?: string | null;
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
  /** 右轴标定（双轴柱状图）。 */
  rightCalibrated?: boolean;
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
    /** 评测夹具：直接喂栅格图（data URL），供 ChartArena 真实照片子集用。 */
    __benchRunRaster?: (dataUrl: string, question: string) => Promise<BenchCaseRunResult>;
  }
}

type Point2 = [number, number];

/** 求解 4 点对应（src→dst）的单应矩阵：dst = H·src（齐次坐标），返回 8 个系数。 */
function solveHomography(src: readonly Point2[], dst: readonly Point2[]): number[] | null {
  // 方程：[x y 1 0 0 0 -u·x -u·y] · h = u ；[0 0 0 x y 1 -v·x -v·y] · h = v
  const a: number[][] = [];
  for (let i = 0; i < 4; i += 1) {
    const [x, y] = src[i]!;
    const [u, v] = dst[i]!;
    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    a.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  // 高斯-约当消元（部分主元）
  for (let col = 0; col < 8; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < 8; r += 1) {
      if (Math.abs(a[r]![col]!) > Math.abs(a[pivot]![col]!)) pivot = r;
    }
    if (Math.abs(a[pivot]![col]!) < 1e-12) return null;
    if (pivot !== col) {
      const tmp = a[col]!;
      a[col] = a[pivot]!;
      a[pivot] = tmp;
    }
    const p = a[col]![col]!;
    for (let k = col; k <= 8; k += 1) a[col]![k] = a[col]![k]! / p;
    for (let r = 0; r < 8; r += 1) {
      if (r === col) continue;
      const f = a[r]![col]!;
      if (f === 0) continue;
      for (let k = col; k <= 8; k += 1) a[r]![k] = a[r]![k]! - f * a[col]![k]!;
    }
  }
  return a.map((row) => row[8]!);
}

/**
 * 透视变换：把整张位图按单应矩阵映射到一个目标四边形（网格三角形 + 仿射裁剪绘制）。
 * 用网格逼近真实相机翻拍的梯形/斜拍透视，供透视压力集使用。
 */
function warpToQuad(ctx: CanvasRenderingContext2D, bitmap: ImageBitmap, quad: Point2[]): void {
  const w = bitmap.width;
  const h = bitmap.height;
  const srcQuad: Point2[] = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
  const hm = solveHomography(srcQuad, quad);
  if (!hm) {
    ctx.drawImage(bitmap, 0, 0);
    return;
  }
  const project = (x: number, y: number): Point2 => {
    const den = hm[6]! * x + hm[7]! * y + 1;
    return [(hm[0]! * x + hm[1]! * y + hm[2]!) / den, (hm[3]! * x + hm[4]! * y + hm[5]!) / den];
  };
  const NX = 12;
  const NY = 10;
  const grid: Point2[][] = [];
  for (let j = 0; j <= NY; j += 1) {
    const row: Point2[] = [];
    for (let i = 0; i <= NX; i += 1) {
      const sx = (w * i) / NX;
      const sy = (h * j) / NY;
      row.push(project(sx, sy));
    }
    grid.push(row);
  }
  const drawTri = (s: Point2[], d: Point2[]) => {
    const [s0, s1, s2] = s as [Point2, Point2, Point2];
    const [d0, d1, d2] = d as [Point2, Point2, Point2];
    const det = (s1[0] - s0[0]) * (s2[1] - s0[1]) - (s2[0] - s0[0]) * (s1[1] - s0[1]);
    if (Math.abs(det) < 1e-9) return;
    const a = ((d1[0] - d0[0]) * (s2[1] - s0[1]) - (d2[0] - d0[0]) * (s1[1] - s0[1])) / det;
    const b = ((s1[0] - s0[0]) * (d2[0] - d0[0]) - (s2[0] - s0[0]) * (d1[0] - d0[0])) / det;
    const c = d0[0] - a * s0[0] - b * s0[1];
    const dy1 = ((d1[1] - d0[1]) * (s2[1] - s0[1]) - (d2[1] - d0[1]) * (s1[1] - s0[1])) / det;
    const dy2 = ((s1[0] - s0[0]) * (d2[1] - d0[1]) - (s2[0] - s0[0]) * (d1[1] - d0[1])) / det;
    const f = d0[1] - dy1 * s0[0] - dy2 * s0[1];
    // 目标三角形向外扩 0.4px，避免网格拼接出现细缝
    const cx = (d0[0] + d1[0] + d2[0]) / 3;
    const cy = (d0[1] + d1[1] + d2[1]) / 3;
    const expand = (p: Point2): Point2 => {
      const dx = p[0] - cx;
      const dy = p[1] - cy;
      const len = Math.hypot(dx, dy) || 1;
      return [p[0] + (dx / len) * 0.4, p[1] + (dy / len) * 0.4];
    };
    const e0 = expand(d0);
    const e1 = expand(d1);
    const e2 = expand(d2);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(e0[0], e0[1]);
    ctx.lineTo(e1[0], e1[1]);
    ctx.lineTo(e2[0], e2[1]);
    ctx.closePath();
    ctx.clip();
    ctx.setTransform(a, dy1, b, dy2, c, f);
    ctx.drawImage(bitmap, 0, 0);
    ctx.restore();
  };
  for (let j = 0; j < NY; j += 1) {
    for (let i = 0; i < NX; i += 1) {
      const s00: Point2 = [(w * i) / NX, (h * j) / NY];
      const s10: Point2 = [(w * (i + 1)) / NX, (h * j) / NY];
      const s11: Point2 = [(w * (i + 1)) / NX, (h * (j + 1)) / NY];
      const s01: Point2 = [(w * i) / NX, (h * (j + 1)) / NY];
      const d00 = grid[j]![i]!;
      const d10 = grid[j]![i + 1]!;
      const d11 = grid[j + 1]![i + 1]!;
      const d01 = grid[j + 1]![i]!;
      drawTri([s00, s10, s11], [d00, d10, d11]);
      drawTri([s00, s11, s01], [d00, d11, d01]);
    }
  }
}

/** 评测夹具专用：对栅格图施加手机翻拍常见退化（模糊/旋转/JPEG/低清/反光/偏色/透视）。 */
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
  } else if (kind === "keystone") {
    // 俯拍梯形透视：上边收窄到约 84%，下边接近满幅
    const { width: w, height: h } = canvas;
    warpToQuad(ctx, bitmap, [
      [w * 0.08, h * 0.04],
      [w * 0.92, h * 0.04],
      [w * 0.99, h * 0.97],
      [w * 0.01, h * 0.97],
    ]);
  } else if (kind === "oblique") {
    // 单侧斜拍：左边缘略短并内收，右边缘略长，带轻微倾斜
    const { width: w, height: h } = canvas;
    warpToQuad(ctx, bitmap, [
      [w * 0.09, h * 0.12],
      [w * 0.96, h * 0.02],
      [w * 0.99, h * 0.96],
      [w * 0.05, h * 0.87],
    ]);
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
    const points = ir.series
      .flatMap((s) => s.points)
      .map((p) => ({
        label: p.label ?? null,
        value: p.value,
        source: p.source,
        ...(p.flags ? { flags: p.flags } : {}),
        ...(p.segments && p.segments.length > 0
          ? { segments: p.segments.map((seg) => seg.value ?? null) }
          : {}),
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
        ...(ir.unsupported ? { unsupported: ir.unsupported } : {}),
        seriesCount: ir.series.length,
        calibrated: ir.yAxis?.calibrated ?? false,
        calibSource: ir.yAxis?.calibSource ?? null,
      },
      rightCalibrated: ir.yAxisRight?.calibrated ?? false,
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

const RASTER_MAX_SIDE = 1600;

/** 评测夹具：载入真实栅格图（data URL），过大时等比缩至 1600 px 长边，再跑真实管线。 */
async function runRasterCase(dataUrl: string, question: string): Promise<BenchCaseRunResult> {
  const t0 = performance.now();
  try {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const w0 = img.naturalWidth || 1;
    const h0 = img.naturalHeight || 1;
    const scale = Math.min(1, RASTER_MAX_SIDE / Math.max(w0, h0));
    const width = Math.max(1, Math.round(w0 * scale));
    const height = Math.max(1, Math.round(h0 * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const bitmap = await createImageBitmap(canvas);
    const { ir } = await analyzeChart(bitmap, { assetBase: "/ocr" });
    bitmap.close();
    const points = ir.series
      .flatMap((s) => s.points)
      .map((p) => ({
        label: p.label ?? null,
        value: p.value,
        source: p.source,
        ...(p.flags ? { flags: p.flags } : {}),
        ...(p.segments && p.segments.length > 0
          ? { segments: p.segments.map((seg) => seg.value ?? null) }
          : {}),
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
        ...(ir.unsupported ? { unsupported: ir.unsupported } : {}),
        seriesCount: ir.series.length,
        calibrated: ir.yAxis?.calibrated ?? false,
        calibSource: ir.yAxis?.calibSource ?? null,
      },
      rightCalibrated: ir.yAxisRight?.calibrated ?? false,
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
window.__benchRunRaster = runRasterCase;
window.__benchReady = true;
const log = document.getElementById("bench-log");
if (log) log.textContent = "bench harness ready";

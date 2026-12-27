import { fuseBarChart, parseChartIR, type ChartIR } from "@chartear/ir";
import { extractGeometry } from "@chartear/extract-geo";
import { parseNumberText, runOcr } from "@chartear/extract-ocr";
import { verify } from "@chartear/verify";

export interface AnalyzeTimings {
  geoMs: number;
  ocrMs: number;
  fuseMs: number;
  totalMs: number;
}

export interface AnalyzeResult {
  ir: ChartIR;
  timings: AnalyzeTimings;
  /** OCR 失败时降级为仅几何；此处给出原因。 */
  ocrError?: string;
}

export interface AnalyzeOptions {
  assetBase: string;
  onProgress?: (progress: number, status: string) => void;
}

/** 柱状图 Tier 0 全链路：几何 + OCR 并行 → fuse → verify → Chart-IR。 */
export async function analyzeChart(
  bitmap: ImageBitmap,
  options: AnalyzeOptions,
): Promise<AnalyzeResult> {
  const t0 = performance.now();
  let ocrError: string | undefined;

  const geoPromise = extractGeometry(bitmap);
  const ocrPromise = runOcr(bitmap, {
    assetBase: options.assetBase,
    onProgress: options.onProgress,
  }).catch((err: unknown) => {
    ocrError = err instanceof Error ? err.message : String(err);
    return { items: [] };
  });

  const geo = await geoPromise;
  const tGeo = performance.now();
  const ocr = await ocrPromise;
  const tOcr = performance.now();

  if (geo.chartType !== "bar" || geo.bars.length < 2) {
    throw new Error(
      "没识别出柱状图。当前版本只支持柱状图（折线、饼图在计划中），请换一张或点示例图。",
    );
  }

  const fused = fuseBarChart({
    imageHash: `sha256:local-${bitmap.width}x${bitmap.height}-${Date.now().toString(36)}`,
    geo: {
      imageWidth: geo.imageWidth,
      imageHeight: geo.imageHeight,
      bars: geo.bars,
      plotBox: geo.plotBox,
    },
    ocr: ocr.items.map((item) => ({
      text: item.text,
      value: parseNumberText(item.text),
      bbox: item.bbox,
      confidence: item.confidence,
    })),
  });

  const report = verify(fused);
  const ir = parseChartIR({ ...fused, verification: report });
  const tEnd = performance.now();

  return {
    ir,
    timings: {
      geoMs: Math.round(tGeo - t0),
      ocrMs: Math.round(tOcr - tGeo),
      fuseMs: Math.round(tEnd - tOcr),
      totalMs: Math.round(tEnd - t0),
    },
    ocrError,
  };
}

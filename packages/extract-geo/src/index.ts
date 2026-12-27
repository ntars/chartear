import type { ChartType } from "@chartear/ir";

export interface PixelBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GeoBar {
  x0: number;
  x1: number;
  yTop: number;
  yBottom: number;
}

export interface GeoPoint {
  x: number;
  y: number;
}

export interface GeoTickPixel {
  axis: "x" | "y";
  /** 归一化 0..1（左上原点）。 */
  pixel: number;
}

/** A 路输出（手册 §11.4 / §13.1）。 */
export interface GeoResult {
  chartType: ChartType;
  plotBox: PixelBox | null;
  bars: GeoBar[];
  points: GeoPoint[];
  slices: { startAngle: number; endAngle: number }[];
  axisPixels: GeoTickPixel[];
}

/** A 路几何提取（W1 实现）。 */
export async function extractGeometry(_img: ImageBitmap): Promise<GeoResult> {
  throw new Error("TODO(extract-geo): 几何提取尚未实现，见手册 §13.1");
}

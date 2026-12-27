export interface OcrBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OcrItem {
  text: string;
  bbox: OcrBox;
  confidence: number;
}

/** B 路输出（手册 §13.2）。 */
export interface OcrResult {
  items: OcrItem[];
}

/** B 路 OCR（W1 在 Worker 内接入 RapidOCR）。 */
export async function runOcr(_img: ImageBitmap): Promise<OcrResult> {
  throw new Error("TODO(extract-ocr): OCR 管线尚未实现，见手册 §13.2");
}

/** 数字解析（千分位、% 、万/亿、负号、括号负数）；W1 实现并补单测。 */
export function parseNumberText(_text: string): number | null {
  throw new Error("TODO(extract-ocr): 数字解析尚未实现，见手册 §13.2");
}

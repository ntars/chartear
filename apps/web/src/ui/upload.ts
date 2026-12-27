const MAX_SIDE = 1024;

async function drawScaled(
  source: CanvasImageSource,
  width: number,
  height: number,
): Promise<ImageBitmap> {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  return await createImageBitmap(canvas);
}

/** W1：拍照/上传入口；图片压缩到长边 ≤1024px 后返回 ImageBitmap。 */
export async function pickChartImage(file: File): Promise<ImageBitmap> {
  if (!file.type.startsWith("image/")) throw new Error("请选择图片文件（PNG / JPG / SVG）。");
  if (file.type === "image/svg+xml") {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return await drawScaled(img, img.naturalWidth || 640, img.naturalHeight || 400);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const bitmap = await createImageBitmap(file);
  try {
    if (Math.max(bitmap.width, bitmap.height) <= MAX_SIDE) return bitmap;
    return await drawScaled(bitmap, bitmap.width, bitmap.height);
  } finally {
    if (Math.max(bitmap.width, bitmap.height) > MAX_SIDE) bitmap.close();
  }
}

/** 加载随仓库分发的示例图（SVG 用 img 解码后再画到画布）。 */
export async function loadSampleImage(url: string): Promise<ImageBitmap> {
  if (url.endsWith(".svg")) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`示例图加载失败（${res.status}）`);
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = objUrl;
      await img.decode();
      return await drawScaled(img, img.naturalWidth || 640, img.naturalHeight || 400);
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`示例图加载失败（${res.status}）`);
  const bitmap = await createImageBitmap(await res.blob());
  return bitmap;
}

/** W1：拍照/上传入口；图片压缩到长边 ≤1024px（quality 0.85）后返回 ImageBitmap。 */
export async function pickChartImage(_file: File): Promise<ImageBitmap> {
  throw new Error("TODO(web/ui): 上传入口尚未实现，见手册 §10.1 / §21");
}

/**
 * ChartArena 子集评测的纯函数：标注表格抽数与宽松数值召回。
 *
 * 标注 `anno` 为 Markdown，表格有两种排布：
 * - 带前导空序号列（`|  | 2023 | ...`）：去掉空单元后第 1 列是类别/年份列，第 2 列起是数值；
 * - 不带序号列（`| 城镇 | 73.5% | 72.9% |` 或 `|  | 5G手机出货量 | ... |` 后接 `| 2023 | 80% | ... |`）：
 *   第 1 列是类别/系列名/年份，之后是数值。
 * 两种排布去掉前导空单元后，规则统一为：跳过第 1 个单元，其余单元里「纯数值」的即金标数值。
 */

const NUMERIC_CELL = /^[+-−]?[¥￥$€£]?\s*\d[\d,\s]*(\.\d+)?\s*%?$/;

/** 从 anno 的 Markdown 表格里抽金标数值（启发式，只用于宽松召回）。 */
export function parseGoldNumbers(anno: string): number[] {
  const out: number[] = [];
  for (const line of anno.split(/\r?\n/)) {
    const raw = line.trim();
    if (!raw.includes("|")) continue;
    const cells = raw.split("|").map((c) => c.trim());
    while (cells.length > 0 && cells[0] === "") cells.shift();
    while (cells.length > 0 && cells[cells.length - 1] === "") cells.pop();
    if (cells.length < 2) continue;
    // 跳过首列（序号空列已去掉，首列即类别/系列名/年份）
    for (const cell of cells.slice(1)) {
      if (!NUMERIC_CELL.test(cell)) continue;
      const cleaned = cell.replace(/[¥￥$€£%\s,]/g, "").replace(/−/g, "-");
      const v = Number(cleaned);
      if (Number.isFinite(v)) out.push(v);
    }
  }
  return out;
}

/** 一对一贪心匹配：预测值落在金标值 ±max(5%, 0.02) 内即算召回一个。 */
export function matchRecall(gold: number[], pred: number[]): { gold: number; matched: number } {
  const tol = (g: number) => Math.max(Math.abs(g) * 0.05, 0.02);
  const used = new Array<boolean>(pred.length).fill(false);
  let matched = 0;
  for (const g of gold) {
    let best = -1;
    let bestDiff = Infinity;
    for (let i = 0; i < pred.length; i += 1) {
      if (used[i]) continue;
      const diff = Math.abs(pred[i]! - g);
      if (diff <= tol(g) && diff < bestDiff) {
        best = i;
        bestDiff = diff;
      }
    }
    if (best >= 0) {
      used[best] = true;
      matched += 1;
    }
  }
  return { gold: gold.length, matched };
}

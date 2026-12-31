/**
 * 纵轴刻度模型重建（低清/模糊图的刻度纠错）。
 *
 * 整页 OCR 在低清图上常把刻度读错（100 读 109、80 读 a)、60 读 69、40 读 4、20 读 2）。
 * 仅靠「一致集」无法发现「整体错位/截断」的刻度：两个错读数也能拟合出 R²=1 的直线。
 * 这里利用图表刻度的通用先验——相邻刻度等差、步长是圆整数字（1/2/2.5/5×10^k）——
 * 用每个刻度位置的候选读数（整页 OCR + 裁剪复核）搜索最受支持的等差数列模型：
 * 精确命中得 1 分，OCR 截尾（漏写末位 0：4↔40）得 0.5 分。
 * 只在「现有标定可疑」（刻度数 < 3、间隔不均、读数非圆整）时由调用方触发，
 * 找不到明显更优模型时返回 null，调用方保持原标定。
 */

export interface TickCandidateGroup {
  /** 该刻度位置的纵向中心（图像像素 y，越小越高）。 */
  pixel: number;
  /** 整页 OCR 在该位置读到的数值候选（可为空：整页读成乱码）。 */
  rawValues: number[];
  /** 裁剪复核（放大/增强/多模式）得到的数值候选。 */
  cropValues: number[];
}

export interface TickModel {
  /** 与输入分组同序（按 pixel 升序）的刻度值。 */
  values: number[];
  /** 线性模型为相邻刻度步长（<0）；对数（等比）模型为相邻刻度倍率（0<step<1，如 0.1 表示每格 ÷10）。 */
  step: number;
  /** 是否为对数（等比）刻度模型（1/10/100/1000 或 1/2/4/8 这类相邻倍率恒定的刻度）。 */
  log?: boolean;
  /** 精确命中的位置数。 */
  exact: number;
  /** 经 ×10/÷10 截尾匹配命中的位置数。 */
  scaled: number;
  score: number;
}

function niceStepWeight(step: number): number {
  const s = Math.abs(step);
  if (!(s > 0) || !Number.isFinite(s)) return 0;
  const exp = Math.floor(Math.log10(s));
  const m = s / 10 ** exp;
  if (Math.abs(m - 1) <= 1e-6 || Math.abs(m - 2) <= 1e-6 || Math.abs(m - 5) <= 1e-6) return 2;
  if (Math.abs(m - 2.5) <= 1e-6) return 1;
  // 教材/手绘坐标轴常见 3、4、6、8 起步的整数步长（0/6/12/18、0/4/8/12、0/8/16/24 等），
  // 只给低权重 1，避免压过 1/2/5 这类更圆整的模型；仍要求多数刻度位置被同一模型解释。
  if (
    Math.abs(m - 3) <= 1e-6 ||
    Math.abs(m - 4) <= 1e-6 ||
    Math.abs(m - 6) <= 1e-6 ||
    Math.abs(m - 8) <= 1e-6
  )
    return 1;
  return 0;
}

function close(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
}

/** 对数刻度相邻倍率的圆整度：×10（十倍档）得 2 分，×2/×2.5/×4/×5 得 1 分；其余 0 分。 */
function niceRatioWeight(mult: number): number {
  if (!(mult > 1) || !Number.isFinite(mult)) return 0;
  if (Math.abs(mult - 10) <= 0.02 * 10) return 2;
  for (const t of [2, 2.5, 4, 5]) {
    if (Math.abs(mult - t) <= 0.02 * t) return 1;
  }
  return 0;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
    : (sorted[mid] ?? 0);
}

/** 现有纵轴标定是否可疑（值得做刻度重建复核）。 */
export function axisTicksSuspicious(ticks: { value: number; pixel: number }[]): boolean {
  if (ticks.length < 2) return false;
  // 只有 2 个刻度没有冗余验证：任意两个错读数都能完美拟合
  if (ticks.length < 3) return true;
  const sorted = [...ticks].sort((a, b) => a.pixel - b.pixel);
  const diffs: number[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    diffs.push(Math.abs((sorted[i]?.value ?? 0) - (sorted[i - 1]?.value ?? 0)));
  }
  const mean = diffs.reduce((s, d) => s + d, 0) / diffs.length;
  if (!(mean > 0)) return true;
  const variance = diffs.reduce((s, d) => s + (d - mean) * (d - mean), 0) / diffs.length;
  if (Math.sqrt(variance) / mean > 0.08) return true;
  const step = median(diffs);
  if (niceStepWeight(step) === 0) return true;
  for (const tick of sorted) {
    const q = tick.value / step;
    if (Math.abs(q - Math.round(q)) > 0.01) return true;
  }
  return false;
}

/**
 * 由候选读数分组搜索等差刻度模型。返回 null 表示没有足够可信的圆整步长模型。
 */
export function rebuildTickModel(groups: TickCandidateGroup[]): TickModel | null {
  if (groups.length < 2) return null;
  const sorted = [...groups].sort((a, b) => a.pixel - b.pixel);
  const n = sorted.length;
  const cands: number[][] = sorted.map((group) => {
    const unique: number[] = [];
    for (const value of [...group.rawValues, ...group.cropValues]) {
      if (!Number.isFinite(value)) continue;
      if (!unique.some((existing) => close(existing, value))) unique.push(value);
    }
    return unique;
  });
  const numericGroups = cands.filter((list) => list.length > 0).length;
  if (numericGroups < 2) return null;
  // 模型必须解释绝大多数「有读数候选」的位置，不能无视多数观测只挑少量巧合读数
  const minSupport = n < 3 ? 2 : Math.max(3, numericGroups - 1);

  // 自洽检查：原始读数中若已存在「解释多数有读数位置」的线性模型（步长可任意，常因整页 OCR
  // 系统性比例偏差或真实刻度不圆整），说明读数彼此一致、不是错读，不做重建——
  // 否则「110/66/44/22 全读大 10%」这类自洽读数会被截尾候选（10/4/2）拼出的 10 倍小模型顶掉。
  {
    const rawCands: number[][] = sorted.map((group) => {
      const unique: number[] = [];
      for (const value of group.rawValues) {
        if (!Number.isFinite(value)) continue;
        if (!unique.some((existing) => close(existing, value))) unique.push(value);
      }
      return unique;
    });
    let rawBestExact = 0;
    let rawBestStep = 0;
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        for (const a of rawCands[i] ?? []) {
          for (const b of rawCands[j] ?? []) {
            const step = (b - a) / (j - i);
            if (!(step < 0)) continue;
            let exactRaw = 0;
            for (let k = 0; k < n; k += 1) {
              const v = a + step * (k - i);
              if ((rawCands[k] ?? []).some((c) => close(c, v))) exactRaw += 1;
            }
            if (exactRaw > rawBestExact) {
              rawBestExact = exactRaw;
              rawBestStep = step;
            }
          }
        }
      }
    }
    // 解释全部有读数位置 → 读数自洽；或漏一个位置且其步长不圆整 → 系统性比例偏差（如整体读大 10%）。
    // 若漏一个位置但步长圆整（如 100/80/6/4 里 8、6、4 恰好成步长 -2 的等差），
    // 那是末位截断而非自洽，允许重建。
    if (
      rawBestExact >= numericGroups ||
      (rawBestExact >= Math.max(3, numericGroups - 1) && niceStepWeight(rawBestStep) === 0)
    ) {
      return null;
    }
  }

  let best: TickModel | null = null;
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      for (const a of cands[i] ?? []) {
        for (const b of cands[j] ?? []) {
          const step = (b - a) / (j - i);
          // y 升序（pixel 越小越高）对应刻度值递减
          if (!(step < 0)) continue;
          const stepWeight = niceStepWeight(step);
          if (stepWeight === 0) continue;
          const values = Array.from({ length: n }, (_, k) => a + step * (k - i));
          let exact = 0;
          let scaled = 0;
          for (let k = 0; k < n; k += 1) {
            const v = values[k] as number;
            const list = cands[k] ?? [];
            if (list.some((c) => close(c, v))) {
              exact += 1;
            } else if (list.some((c) => c !== 0 && (close(c * 10, v) || close(c / 10, v)))) {
              scaled += 1;
            }
          }
          const support = exact + scaled;
          if (exact < 2) continue;
          if (support < minSupport) continue;
          const bottom = values[n - 1] as number;
          const snapped =
            Math.abs(bottom / Math.abs(step) - Math.round(bottom / Math.abs(step))) <= 1e-6;
          const nonNegative = values.every((v) => v >= -1e-9);
          const score =
            support * 10 + exact * 3 + stepWeight + (snapped ? 1 : 0) + (nonNegative ? 0.5 : 0);
          if (!best || score > best.score) {
            best = {
              values: values.map((v) => Math.round(v * 1e6) / 1e6),
              step,
              exact,
              scaled,
              score,
            };
          }
        }
      }
    }
  }

  // 对数（等比）刻度模型：整页 OCR 常把 100 读成 109/1OO、把 1 000 读成 1ooo 之类，
  // 等差模型解释不了十倍档刻度；这里搜索相邻倍率恒定且圆整（×10 或 ×2/×2.5/×4/×5）的等比模型。
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      for (const a of cands[i] ?? []) {
        for (const b of cands[j] ?? []) {
          if (!(a > 0) || !(b > 0) || !(b < a)) continue;
          const mult = Math.pow(a / b, 1 / (j - i));
          const ratioWeight = niceRatioWeight(mult);
          if (ratioWeight === 0) continue;
          const ratio = 1 / mult;
          const values = Array.from({ length: n }, (_, k) => a * ratio ** (k - i));
          if (!values.every((v) => Number.isFinite(v) && v > 0)) continue;
          let exact = 0;
          let scaled = 0;
          for (let k = 0; k < n; k += 1) {
            const v = values[k] as number;
            const list = cands[k] ?? [];
            if (list.some((c) => close(c, v))) {
              exact += 1;
            } else if (list.some((c) => c > 0 && (close(c * 10, v) || close(c / 10, v)))) {
              scaled += 1;
            }
          }
          const support = exact + scaled;
          if (exact < 2) continue;
          if (support < minSupport) continue;
          const score = support * 10 + exact * 3 + ratioWeight + 0.5;
          if (!best || score > best.score) {
            best = {
              values: values.map((v) => Math.round(v * 1e6) / 1e6),
              step: ratio,
              log: true,
              exact,
              scaled,
              score,
            };
          }
        }
      }
    }
  }
  return best;
}

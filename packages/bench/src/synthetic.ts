import type { BenchChart, BenchPoint } from "./index";

/** 合成图规格：金标 + 渲染参数；`shownValues` 与 `values` 不同即为注入故障。 */
export interface SyntheticSpec {
  id: string;
  chartType: "bar" | "line" | "pie";
  title: string;
  unit: string;
  labels: string[];
  /** 绘制几何与金标使用的真实值。 */
  values: number[];
  /** 图上文字标注的读数（故障时故意与 values 不一致）。 */
  shownValues: number[];
  fault?: "label_mismatch" | "no_calibration" | "pie_sum" | "pie_transfer";
  gold: BenchChart;
  qa: { question: string; expected: string };
}

export const SYNTHETIC_COUNT = 300;
export const SYNTHETIC_FAULTS = 60;
export const SYNTHETIC_SEED = 20261228;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick<T>(rng: () => number, list: readonly T[]): T {
  return list[randInt(rng, 0, list.length - 1)] as T;
}

const SUBJECTS = ["营收", "销量", "产量", "成本", "客流", "利润", "用电量", "研发投入"] as const;
const UNITS = ["亿元", "万元", "件", "台", "人", "吨"] as const;
const PIE_NAMES = ["研发", "市场", "销售", "管理", "生产", "服务"] as const;

function goldLabels(
  chartType: "bar" | "line" | "pie",
  labels: string[],
  values: number[],
): BenchChart {
  const points: BenchPoint[] = labels.map((label, i) => ({ label, value: values[i] ?? 0 }));
  void chartType;
  return { chartType, points };
}

function countQuestion(chartType: "bar" | "line" | "pie"): string {
  if (chartType === "pie") return "一共几块";
  if (chartType === "line") return "一共几个点";
  return "一共几根";
}

function countUnit(chartType: "bar" | "line" | "pie"): string {
  if (chartType === "pie") return "块";
  if (chartType === "line") return "个点";
  return "根柱";
}

function makeQa(chartType: "bar" | "line" | "pie", labels: string[]): SyntheticSpec["qa"] {
  return {
    question: countQuestion(chartType),
    expected: `一共 ${labels.length} ${countUnit(chartType)}，从左到右是 ${labels.join("、")}。`,
  };
}

function makeBar(rng: () => number, index: number, fault: boolean): SyntheticSpec {
  const n = randInt(rng, 4, 7);
  const startYear = randInt(rng, 2012, 2022);
  const labels = Array.from({ length: n }, (_, i) => String(startYear + i));
  const values = Array.from({ length: n }, () => randInt(rng, 15, 92));
  const shownValues = [...values];
  let faultKind: SyntheticSpec["fault"];
  if (fault) {
    // 柱图两种故障交替：错标（标签与柱高不符）与缺刻度（纵轴刻度数字不可读，仍可从柱标读值）
    faultKind = index % 2 === 0 ? "label_mismatch" : "no_calibration";
    // 无论哪种故障都消耗一次随机数，保持后续样例的随机序列不变（数据集可复现、可对比）
    const at = randInt(rng, 0, n - 1);
    if (faultKind === "label_mismatch") {
      shownValues[at] = Math.round(
        (values[at] as number) * ((values[at] as number) > 50 ? 0.5 : 1.55),
      );
      if (shownValues[at] === values[at]) shownValues[at] = (values[at] as number) + 15;
    }
  }
  const subject = pick(rng, SUBJECTS);
  const unit = pick(rng, UNITS);
  const title = `${startYear}—${startYear + n - 1} 年${subject}（${unit}）`;
  return {
    id: `bar-${String(index + 1).padStart(3, "0")}${fault ? "-fault" : ""}`,
    chartType: "bar",
    title,
    unit,
    labels,
    values,
    shownValues,
    ...(faultKind ? { fault: faultKind } : {}),
    gold: goldLabels("bar", labels, values),
    qa: makeQa("bar", labels),
  };
}

function makeLine(rng: () => number, index: number, fault: boolean): SyntheticSpec {
  const n = randInt(rng, 6, 10);
  const startYear = randInt(rng, 2010, 2018);
  const labels = Array.from({ length: n }, (_, i) => String(startYear + i));
  const values = Array.from({ length: n }, () => randInt(rng, 12, 88));
  const shownValues = [...values];
  let faultKind: SyntheticSpec["fault"];
  if (fault) {
    faultKind = "label_mismatch";
    const at = randInt(rng, 1, n - 2);
    shownValues[at] = Math.round(
      (values[at] as number) * ((values[at] as number) > 50 ? 0.5 : 1.55),
    );
    if (shownValues[at] === values[at]) shownValues[at] = (values[at] as number) + 15;
  }
  const subject = pick(rng, SUBJECTS);
  const unit = pick(rng, UNITS);
  const title = `${startYear}—${startYear + n - 1} 年${subject}（${unit}）`;
  return {
    id: `line-${String(index + 1).padStart(3, "0")}${fault ? "-fault" : ""}`,
    chartType: "line",
    title,
    unit,
    labels,
    values,
    shownValues,
    ...(faultKind ? { fault: faultKind } : {}),
    gold: goldLabels("line", labels, values),
    qa: makeQa("line", labels),
  };
}

function makePie(rng: () => number, index: number, fault: boolean): SyntheticSpec {
  const n = randInt(rng, 4, 5);
  const pool = [...PIE_NAMES];
  const labels: string[] = [];
  for (let i = 0; i < n; i += 1) {
    const at = randInt(rng, 0, pool.length - 1);
    labels.push(pool.splice(at, 1)[0] as string);
  }
  const weights = Array.from({ length: n }, () => randInt(rng, 8, 30));
  const sum = weights.reduce((s, w) => s + w, 0);
  const values = weights.map((w) => Math.round((w / sum) * 100));
  const diff = 100 - values.reduce((s, v) => s + v, 0);
  // 把取整误差补到最大块上，保证合计恰为 100
  let maxAt = 0;
  values.forEach((v, i) => {
    if (v > (values[maxAt] as number)) maxAt = i;
  });
  values[maxAt] = (values[maxAt] as number) + diff;
  const shownValues = [...values];
  let faultKind: SyntheticSpec["fault"];
  if (fault) {
    // 饼图两种故障交替：占比合计不为 100（pie_sum）与两块之间转移占比（合计仍 100，但各块与角度不符）
    faultKind = index % 2 === 0 ? "pie_sum" : "pie_transfer";
    const at = randInt(rng, 0, n - 1);
    if (faultKind === "pie_sum") {
      const delta = (values[at] as number) > 14 ? 12 : 8;
      shownValues[at] = (values[at] as number) + delta;
    } else {
      const a = at;
      const b = (at + 1 + (index % (n - 1))) % n;
      const move = Math.min(8, (values[b] as number) - 2);
      shownValues[a] = (values[a] as number) + move;
      shownValues[b] = (values[b] as number) - move;
    }
  }
  const year = randInt(rng, 2020, 2026);
  const subject = pick(rng, SUBJECTS);
  const title = `${year} 年${subject}结构`;
  return {
    id: `pie-${String(index + 1).padStart(3, "0")}${fault ? "-fault" : ""}`,
    chartType: "pie",
    title,
    unit: "%",
    labels,
    values,
    shownValues,
    ...(faultKind ? { fault: faultKind } : {}),
    gold: goldLabels("pie", labels, values),
    qa: makeQa("pie", labels),
  };
}

/** 确定性生成 300 张合成图（柱/折线/饼各 100；每类含 20 张故障图，共 60 张故障）。 */
export function generateSyntheticCases(seed = SYNTHETIC_SEED): SyntheticSpec[] {
  const rng = mulberry32(seed);
  const specs: SyntheticSpec[] = [];
  for (let k = 0; k < 100; k += 1) {
    specs.push(makeBar(rng, k, k % 5 === 0));
    specs.push(makeLine(rng, k, k % 5 === 0));
    specs.push(makePie(rng, k, k % 5 === 0));
  }
  return specs;
}

function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function niceMax(values: number[]): number {
  const max = Math.max(...values);
  return Math.max(10, Math.ceil((max * 1.12) / 10) * 10);
}

const FONT = "PingFang SC, Microsoft YaHei, sans-serif";

function barSvg(spec: SyntheticSpec): string {
  const W = 720;
  const H = 480;
  const x0 = 96;
  const x1 = 690;
  const y0 = 92;
  const y1 = 398;
  const maxY = niceMax(spec.values);
  const n = spec.values.length;
  const yOf = (v: number) => y1 - (v / maxY) * (y1 - y0);
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
    `<rect width="${W}" height="${H}" fill="#ffffff"/>`,
    `<text x="360" y="38" text-anchor="middle" font-family="${FONT}" font-size="22" fill="#111827">${esc(spec.title)}</text>`,
  ];
  for (let t = 0; t <= 5; t += 1) {
    const value = (maxY / 5) * t;
    const y = yOf(value);
    parts.push(
      `<line x1="${x0}" y1="${y.toFixed(1)}" x2="${x1}" y2="${y.toFixed(1)}" stroke="#e5e7eb" stroke-width="1"/>`,
    );
    if (spec.fault !== "no_calibration") {
      parts.push(
        `<text x="${x0 - 10}" y="${(y + 5).toFixed(1)}" text-anchor="end" font-family="sans-serif" font-size="14" fill="#374151">${Math.round(value)}</text>`,
      );
    }
  }
  parts.push(
    `<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y1}" stroke="#374151" stroke-width="1.5"/>`,
    `<line x1="${x0}" y1="${y1}" x2="${x1}" y2="${y1}" stroke="#374151" stroke-width="1.5"/>`,
  );
  const slot = (x1 - x0) / n;
  spec.values.forEach((value, i) => {
    const cx = x0 + slot * (i + 0.5);
    const bw = slot * 0.56;
    const top = yOf(value);
    parts.push(
      `<rect x="${(cx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${(y1 - top).toFixed(1)}" fill="#2563eb" rx="2"/>`,
    );
    parts.push(
      `<text x="${cx.toFixed(1)}" y="${(top - 8).toFixed(1)}" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#111827">${spec.shownValues[i]}</text>`,
    );
    parts.push(
      `<text x="${cx.toFixed(1)}" y="${y1 + 28}" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#374151">${esc(spec.labels[i] ?? "")}</text>`,
    );
  });
  parts.push("</svg>");
  return parts.join("");
}

function lineSvg(spec: SyntheticSpec): string {
  const W = 720;
  const H = 480;
  const x0 = 100;
  const x1 = 680;
  const y0 = 92;
  const y1 = 398;
  const maxY = niceMax(spec.values);
  const n = spec.values.length;
  const yOf = (v: number) => y1 - (v / maxY) * (y1 - y0);
  const xs = spec.values.map((_, i) => x0 + ((x1 - x0) * i) / (n - 1));
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
    `<rect width="${W}" height="${H}" fill="#ffffff"/>`,
    `<text x="360" y="38" text-anchor="middle" font-family="${FONT}" font-size="22" fill="#111827">${esc(spec.title)}</text>`,
  ];
  for (let t = 0; t <= 5; t += 1) {
    const value = (maxY / 5) * t;
    const y = yOf(value);
    parts.push(
      `<line x1="${x0}" y1="${y.toFixed(1)}" x2="${x1}" y2="${y.toFixed(1)}" stroke="#e5e7eb" stroke-width="1"/>`,
      `<text x="${x0 - 10}" y="${(y + 5).toFixed(1)}" text-anchor="end" font-family="sans-serif" font-size="14" fill="#374151">${Math.round(value)}</text>`,
    );
  }
  // 折线画在网格之后，避免被网格遮挡
  parts.push(
    `<polyline points="${spec.values.map((v, i) => `${(xs[i] as number).toFixed(1)},${yOf(v).toFixed(1)}`).join(" ")}" fill="none" stroke="#dc2626" stroke-width="2.5"/>`,
  );
  spec.values.forEach((v, i) => {
    parts.push(
      `<circle cx="${(xs[i] as number).toFixed(1)}" cy="${yOf(v).toFixed(1)}" r="3.5" fill="#dc2626"/>`,
      `<text x="${(xs[i] as number).toFixed(1)}" y="${y1 + 28}" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#374151">${esc(spec.labels[i] ?? "")}</text>`,
    );
  });
  // 故障：在某个点上加一个错误的数据标签（平时折线图不带数据标签）
  if (spec.fault) {
    spec.values.forEach((v, i) => {
      if (spec.shownValues[i] === v) return;
      parts.push(
        `<text x="${(xs[i] as number).toFixed(1)}" y="${(yOf(v) - 14).toFixed(1)}" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#111827">${spec.shownValues[i]}</text>`,
      );
    });
  }
  parts.push(
    `<line x1="${x0}" y1="${y1}" x2="${x1}" y2="${y1}" stroke="#374151" stroke-width="1.5"/>`,
    `<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y1}" stroke="#374151" stroke-width="1.5"/>`,
  );
  parts.push("</svg>");
  return parts.join("");
}

const PIE_COLORS = ["#2563eb", "#16a34a", "#f59e0b", "#7c3aed", "#dc2626"];

function arcPath(cx: number, cy: number, r: number, startDeg: number, sweepDeg: number): string {
  const toRad = (d: number) => ((d - 90) * Math.PI) / 180;
  const a0 = toRad(startDeg);
  const a1 = toRad(startDeg + sweepDeg);
  const x0 = cx + Math.cos(a0) * r;
  const y0 = cy + Math.sin(a0) * r;
  const x1 = cx + Math.cos(a1) * r;
  const y1 = cy + Math.sin(a1) * r;
  const large = sweepDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)} Z`;
}

function pieSvg(spec: SyntheticSpec): string {
  const W = 720;
  const H = 480;
  const cx = 270;
  const cy = 252;
  const r = 130;
  const total = spec.values.reduce((s, v) => s + v, 0) || 100;
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
    `<rect width="${W}" height="${H}" fill="#ffffff"/>`,
    `<text x="360" y="38" text-anchor="middle" font-family="${FONT}" font-size="22" fill="#111827">${esc(spec.title)}</text>`,
  ];
  let start = 0;
  spec.values.forEach((value, i) => {
    const sweep = (value / total) * 360;
    parts.push(
      `<path d="${arcPath(cx, cy, r, start, sweep)}" fill="${PIE_COLORS[i % PIE_COLORS.length]}" stroke="#ffffff" stroke-width="2"/>`,
    );
    const mid = ((start + sweep / 2 - 90) * Math.PI) / 180;
    const tx = cx + Math.cos(mid) * r * 0.62;
    const ty = cy + Math.sin(mid) * r * 0.62 + 5;
    parts.push(
      `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" font-family="sans-serif" font-size="15" fill="#ffffff">${spec.shownValues[i]}%</text>`,
    );
    start += sweep;
  });
  const legendX = 445;
  const legendTop = cy - 78;
  spec.values.forEach((_, i) => {
    const y = legendTop + i * 36;
    parts.push(
      `<rect x="${legendX}" y="${y - 12}" width="14" height="14" fill="${PIE_COLORS[i % PIE_COLORS.length]}" rx="2"/>`,
      `<text x="${legendX + 24}" y="${y + 1}" font-family="${FONT}" font-size="17" fill="#111827">${esc(spec.labels[i] ?? "")} ${spec.shownValues[i]}%</text>`,
    );
  });
  parts.push("</svg>");
  return parts.join("");
}

/** 生成 720×480 的合成图表 SVG（浏览器端用 img 解码后交给真实管线）。 */
export function renderSyntheticSvg(spec: SyntheticSpec): string {
  if (spec.chartType === "bar") return barSvg(spec);
  if (spec.chartType === "line") return lineSvg(spec);
  return pieSvg(spec);
}

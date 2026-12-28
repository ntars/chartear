import type { BenchChart } from "./index";
import { generateSyntheticCases, type SyntheticSpec } from "./synthetic";

/** 降质类型（模拟手机翻拍常见退化；由评测夹具在浏览器内对栅格图施加）。 */
export const DEGRADATIONS = ["blur", "rotate", "jpeg", "lowres", "glare", "tint"] as const;
export type DegradationKind = (typeof DEGRADATIONS)[number];

export const DEGRADED_COUNT = 60;

export interface DegradedTask {
  /** 评测 id，形如 `bar-001@blur`。 */
  id: string;
  degradation: DegradationKind;
  /** 原始干净合成图规格（金标、问答、SVG 渲染都以它为准）。 */
  base: SyntheticSpec;
  gold: BenchChart;
  qa: { question: string; expected: string };
}

/**
 * 确定性挑 60 张干净合成图（每类 20 张）并轮询分配 6 种降质（每种 10 张）。
 * 只选无注入故障的图：降质集衡量的是「退化后还能不能读对」，不与故障检出混算。
 */
export function generateDegradedTasks(seed?: number): DegradedTask[] {
  const all = generateSyntheticCases(seed);
  const byType = (type: SyntheticSpec["chartType"]) =>
    all.filter((spec) => spec.chartType === type && !spec.fault);
  const groups = [byType("bar"), byType("line"), byType("pie")].map((list) => list.slice(0, 20));
  const out: DegradedTask[] = [];
  for (let i = 0; i < 20; i += 1) {
    for (let t = 0; t < groups.length; t += 1) {
      const base = groups[t]![i]!;
      // 每种图型都覆盖全部 6 种退化（偏移 2 使每种退化总计恰好 10 张）
      const degradation = DEGRADATIONS[(i + t * 2) % DEGRADATIONS.length]!;
      out.push({
        id: `${base.id}@${degradation}`,
        degradation,
        base,
        gold: base.gold,
        qa: base.qa,
      });
    }
  }
  return out;
}

/**
 * 透视压力集（模拟手机翻拍 / 俯拍造成的梯形透视与单侧斜拍）。
 * 只做合成压力评估，不等于真实手机照片；独立于 60 例降质集，不混口径。
 */
export const PERSPECTIVE_DEGRADATIONS = ["keystone", "oblique"] as const;
export type PerspectiveKind = (typeof PERSPECTIVE_DEGRADATIONS)[number];

export const PERSPECTIVE_COUNT = 30;

export interface PerspectiveTask {
  /** 评测 id，形如 `bar-001@keystone`。 */
  id: string;
  perspective: PerspectiveKind;
  /** 原始干净合成图规格（金标明细、SVG 渲染都以它为准）。 */
  base: SyntheticSpec;
  gold: BenchChart;
  qa: { question: string; expected: string };
}

/**
 * 确定性挑 30 张干净合成图（每类 10 张），每类均覆盖 keystone / oblique 两种透视各 5 张。
 * 与降质集一样只选无注入故障的图，衡量「透视变形后还能不能读对」。
 */
export function generatePerspectiveTasks(seed?: number): PerspectiveTask[] {
  const all = generateSyntheticCases(seed);
  const byType = (type: SyntheticSpec["chartType"]) =>
    all.filter((spec) => spec.chartType === type && !spec.fault);
  const groups = [byType("bar"), byType("line"), byType("pie")].map((list) => list.slice(0, 10));
  const out: PerspectiveTask[] = [];
  for (let i = 0; i < 10; i += 1) {
    for (let t = 0; t < groups.length; t += 1) {
      const base = groups[t]![i]!;
      const perspective = PERSPECTIVE_DEGRADATIONS[(i + t) % PERSPECTIVE_DEGRADATIONS.length]!;
      out.push({
        id: `${base.id}@${perspective}`,
        perspective,
        base,
        gold: base.gold,
        qa: base.qa,
      });
    }
  }
  return out;
}

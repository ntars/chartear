/** 手册 §20：评测指标（初赛目标见手册 §20.2）。 */
export interface BenchMetrics {
  classificationAccuracy: number;
  structureExactMatch: number;
  valueRelativeErrorMedian: number;
  valueRelativeErrorP90: number;
  conflictRecall: number;
  conflictFalsePositiveRate: number;
  qaAccuracy: number;
}

export interface BenchFailure {
  caseId: string;
  reason: string;
}

export interface BenchReport {
  generatedAt: string;
  totalCases: number;
  metrics: BenchMetrics;
  /** 必须列出的最差案例（手册 §20.4：不隐藏失败样本）。 */
  failures: BenchFailure[];
}

export interface BenchOptions {
  datasetDir: string;
  output: string;
  limit?: number;
}

export const DEFAULT_DATASET_DIR = "packages/bench/datasets";
export const DEFAULT_REPORT_PATH = "docs/bench.md";

/** 合成集生成 + 故障注入 + 指标计算（W2 实现生成器，W3 跑分）。 */
export function runBench(_options?: Partial<BenchOptions>): Promise<BenchReport> {
  throw new Error("TODO(bench): 评测脚本尚未实现，见手册 §20");
}

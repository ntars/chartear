import { parseArgs } from "node:util";
import { relative } from "node:path";
import {
  DEFAULT_DATASET_DIR,
  DEFAULT_REPORT_PATH,
  resolveBenchPaths,
  runBench,
  type BenchOptions,
} from "./index";

const HELP = `听图 ChartEar 评测脚本（离线复算；用真实管线现场跑分请用 pnpm bench:real）

用法：pnpm bench [选项]

选项：
  --dataset <dir>   数据集目录（含 cases.json），默认 ${DEFAULT_DATASET_DIR}；
                    真实快照用 packages/bench/datasets/synthetic-300
  --out <file>      报告输出路径，默认 ${DEFAULT_REPORT_PATH}
  --limit <n>       只跑前 n 例
  --no-write        只计算并打印，不写报告文件
  --json            以 JSON 打印报告
  -h, --help        显示帮助`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

let parsed: ReturnType<typeof parseArgs>;
try {
  parsed = parseArgs({
    options: {
      dataset: { type: "string" },
      out: { type: "string" },
      limit: { type: "string" },
      "no-write": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
} catch (error) {
  fail(`${error instanceof Error ? error.message : String(error)}\n\n${HELP}`);
}

const values = parsed.values;
if (values.help) {
  console.log(HELP);
  process.exit(0);
}
if (parsed.positionals.length > 0) {
  fail(`未知参数：${parsed.positionals.join(" ")}\n\n${HELP}`);
}

let limit: number | undefined;
if (values.limit !== undefined) {
  limit = Number(values.limit);
  if (!Number.isInteger(limit) || limit <= 0) fail(`--limit 必须是正整数，收到：${values.limit}`);
}

const options: Partial<BenchOptions> = {
  datasetDir: typeof values.dataset === "string" ? values.dataset : undefined,
  output: typeof values.out === "string" ? values.out : undefined,
  limit,
  write: values["no-write"] ? false : undefined,
};
const paths = resolveBenchPaths(options);

try {
  const report = await runBench(options);
  if (values.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    const m = report.metrics;
    console.log(`数据集：${paths.datasetDir}（${report.totalCases} 例）`);
    console.log(`分类准确率          ${(m.classificationAccuracy * 100).toFixed(1)}%`);
    console.log(`结构完全匹配率      ${(m.structureExactMatch * 100).toFixed(1)}%`);
    console.log(`数值相对误差中位    ${(m.valueRelativeErrorMedian * 100).toFixed(1)}%`);
    console.log(`数值相对误差 P90    ${(m.valueRelativeErrorP90 * 100).toFixed(1)}%`);
    console.log(
      `冲突检出召回        ${
        report.faultCases === 0 ? "不适用（无注入故障）" : `${(m.conflictRecall * 100).toFixed(1)}%`
      }`,
    );
    console.log(`冲突误报率          ${(m.conflictFalsePositiveRate * 100).toFixed(1)}%`);
    console.log(`规则问答准确率      ${(m.qaAccuracy * 100).toFixed(1)}%`);
    console.log(`未通过案例：${report.failingCases ?? report.failures.length} 例`);
    if (values["no-write"]) {
      console.log("未写报告（--no-write）");
    } else {
      console.log(`报告已写入：${relative(process.cwd(), paths.output) || paths.output}`);
    }
  }
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}

import { z } from "zod";

/** 手册 §12：Chart-IR 版本与置信度上限。 */
export const CHART_IR_VERSION = "0.1" as const;
export const CONFIDENCE_MAX = 0.95;

export const ChartTypeSchema = z.enum(["bar", "line", "pie", "unknown"]);
export type ChartType = z.infer<typeof ChartTypeSchema>;

export const TextFieldSchema = z.strictObject({
  text: z.string(),
  source: z.enum(["ocr", "vlm"]),
  confidence: z.number().min(0).max(1),
});
export type TextField = z.infer<typeof TextFieldSchema>;

export const TickSchema = z.strictObject({
  value: z.number(),
  label: z.string(),
  pixel: z.number(),
});
export type Tick = z.infer<typeof TickSchema>;

export const AxisSchema = z.strictObject({
  label: TextFieldSchema.optional(),
  unit: TextFieldSchema.optional(),
  kind: z.enum(["category", "linear", "log", "time"]),
  ticks: z.array(TickSchema),
  calibrated: z.boolean(),
  calibSource: z.enum(["ticks", "gridline", "ocr", "vlm"]).optional(),
});
export type AxisIR = z.infer<typeof AxisSchema>;

export const PixelSchema = z.strictObject({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});

export const PointSchema = z.strictObject({
  index: z.number().int().nonnegative(),
  label: z.string().optional(),
  value: z.number().nullable(),
  valueText: z.string().optional(),
  pixel: PixelSchema,
  source: z.enum(["geometry", "ocr", "vlm", "fused"]),
  confidence: z.number().min(0).max(CONFIDENCE_MAX),
  flags: z.array(z.string()).optional(),
  /** 堆叠柱各段读数（自上而下）；单段柱/折线/饼图无此字段。 */
  segments: z.array(z.strictObject({ value: z.number().nullable() })).optional(),
});
export type PointIR = z.infer<typeof PointSchema>;

export const SeriesSchema = z.strictObject({
  id: z.string(),
  name: z.string().optional(),
  kind: z.enum(["bar", "line", "pie", "point"]),
  points: z.array(PointSchema),
});
export type SeriesIR = z.infer<typeof SeriesSchema>;

export const ConflictKindSchema = z.enum([
  "value_mismatch",
  "tick_irregular",
  "sum_mismatch",
  "pie_sum",
  "ocr_lowconf",
  "no_calibration",
  "vlm_only",
  "dual_axis",
  "stacked_chart",
  "label_missing",
]);

export const ConflictSchema = z.strictObject({
  target: z.strictObject({
    seriesId: z.string().optional(),
    pointIndex: z.number().int().nonnegative().optional(),
  }),
  kind: ConflictKindSchema,
  sources: z.array(
    z.strictObject({
      path: z.string(),
      value: z.union([z.string(), z.number(), z.null()]),
    }),
  ),
  /** 给用户听的一句话，不堆术语。 */
  messageToUser: z.string(),
  /** 系统采信了谁、为什么。 */
  resolution: z.string(),
});
export type Conflict = z.infer<typeof ConflictSchema>;

export const CheckResultSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  passed: z.boolean(),
  detail: z.string(),
});

export const VerificationReportSchema = z.strictObject({
  status: z.enum(["pass", "warn", "fail"]),
  checks: z.array(CheckResultSchema),
  conflicts: z.array(ConflictSchema),
  overallConfidence: z.number().min(0).max(CONFIDENCE_MAX),
});
export type VerificationReport = z.infer<typeof VerificationReportSchema>;
export type CheckResult = z.infer<typeof CheckResultSchema>;

export const PieSliceSchema = z.strictObject({
  /** 角度制：0 = 12 点方向，顺时针递增。 */
  startAngle: z.number(),
  endAngle: z.number(),
});
export type PieSliceIR = z.infer<typeof PieSliceSchema>;

/** 饼图几何（归一化坐标）：供探索器按角度命中扇区、导出与调试使用。 */
export const PieGeometrySchema = z.strictObject({
  center: PixelSchema,
  /** 半径，按图像宽度归一化。 */
  radius: z.number().positive(),
  slices: z.array(PieSliceSchema),
});
export type PieGeometryIR = z.infer<typeof PieGeometrySchema>;

export const ChartIRSchema = z.strictObject({
  version: z.literal(CHART_IR_VERSION),
  id: z.string().min(1),
  source: z.strictObject({
    imageHash: z.string(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
  }),
  chartType: ChartTypeSchema,
  typeConfidence: z.number().min(0).max(1),
  title: TextFieldSchema.optional(),
  xAxis: AxisSchema.optional(),
  yAxis: AxisSchema.optional(),
  /** 双轴图右侧数值轴（从右轴刻度列标定）；无右轴时缺省。 */
  yAxisRight: AxisSchema.optional(),
  pie: PieGeometrySchema.optional(),
  series: z.array(SeriesSchema),
  unsupported: z.array(z.string()).optional(),
  verification: VerificationReportSchema,
});
export type ChartIR = z.infer<typeof ChartIRSchema>;

export interface IrInvariantIssue {
  path: string;
  message: string;
}

/**
 * 手册 §12.4 的语义不变量（zod 之外）：
 * - ticks 必须按 pixel 严格单调（同向）；
 * - 每个 series 的 points[].index 必须从 0 连续递增。
 */
export function checkInvariants(ir: ChartIR): IrInvariantIssue[] {
  const issues: IrInvariantIssue[] = [];

  for (const [axisName, axis] of [
    ["xAxis", ir.xAxis],
    ["yAxis", ir.yAxis],
  ] as const) {
    if (!axis || axis.ticks.length < 2) continue;
    let direction = 0;
    for (let i = 1; i < axis.ticks.length; i += 1) {
      const prev = axis.ticks[i - 1]!;
      const curr = axis.ticks[i]!;
      const delta = curr.pixel - prev.pixel;
      if (delta === 0) {
        issues.push({ path: `${axisName}.ticks[${i}].pixel`, message: "刻度 pixel 不能重复" });
        break;
      }
      const sign = delta > 0 ? 1 : -1;
      if (direction === 0) direction = sign;
      else if (sign !== direction) {
        issues.push({ path: `${axisName}.ticks[${i}].pixel`, message: "刻度 pixel 必须单调" });
        break;
      }
    }
  }

  ir.series.forEach((series, seriesIndex) => {
    series.points.forEach((point, pointIndex) => {
      if (point.index !== pointIndex) {
        issues.push({
          path: `series[${seriesIndex}].points[${pointIndex}].index`,
          message: `index 必须从 0 连续递增，期望 ${pointIndex}`,
        });
      }
    });
  });

  return issues;
}

/** 解析并校验 Chart-IR；不合法抛错（路径 + 原因）。 */
export function parseChartIR(input: unknown): ChartIR {
  const ir = ChartIRSchema.parse(input);
  const issues = checkInvariants(ir);
  if (issues.length > 0) {
    throw new Error(
      `Chart-IR 不变量失败：${issues.map((issue) => `${issue.path}: ${issue.message}`).join("；")}`,
    );
  }
  return ir;
}

export function safeParseChartIR(input: unknown) {
  return ChartIRSchema.safeParse(input);
}

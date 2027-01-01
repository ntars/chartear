import { describe, expect, it } from "vitest";
import {
  extractTitle,
  fillYearLabels,
  fuseLineChart,
  fusePieChart,
  parsePercentLabel,
  resampleLineByCategoryTicks,
  yearsFromTitle,
  type FuseOcrItem,
  type FusePieGeo,
} from "../src/index";

function item(
  text: string,
  value: number | null,
  cx: number,
  cy: number,
  w = 16,
  h = 16,
): FuseOcrItem {
  return {
    text,
    value,
    bbox: { x: cx - w / 2, y: cy - h / 2, width: w, height: h },
    confidence: 0.9,
  };
}

describe("@chartear/ir fuseLineChart", () => {
  it("标定刻度 + 数据标签 + 年份 → fused 点与时间轴", () => {
    const ir = fuseLineChart({
      imageHash: "sha256:line",
      geo: {
        imageWidth: 400,
        imageHeight: 300,
        plotBox: null,
        points: [
          { x: 100, y: 210 },
          { x: 150, y: 160 },
          { x: 200, y: 180 },
        ],
      },
      ocr: [
        item("0", 0, 70, 250),
        item("50", 50, 70, 150),
        item("100", 100, 70, 50),
        item("20", 20, 100, 196),
        item("45", 45, 150, 146),
        item("35", 35, 200, 166),
        item("2020", 2020, 100, 280, 32),
        item("2021", 2021, 150, 280, 32),
        item("2022", 2022, 200, 280, 32),
        item("2020–2022 年营收（亿元）", 2020, 180, 20, 180, 20),
      ],
    });
    expect(ir.chartType).toBe("line");
    expect(ir.title?.text).toContain("营收");
    expect(ir.yAxis?.unit?.text).toBe("亿元");
    expect(ir.yAxis?.calibrated).toBe(true);
    expect(ir.xAxis?.kind).toBe("time");
    const points = ir.series[0]!.points;
    expect(points.map((p) => p.value)).toEqual([20, 45, 35]);
    expect(points.map((p) => p.label)).toEqual(["2020", "2021", "2022"]);
    expect(points.every((p) => p.source === "fused")).toBe(true);
    expect(points[0]!.confidence).toBe(0.95);
  });

  it("间隔年份标签自动补齐，标签冲突 >8% 降置信度", () => {
    const ir = fuseLineChart({
      imageHash: "sha256:line2",
      geo: {
        imageWidth: 400,
        imageHeight: 300,
        plotBox: null,
        points: [
          { x: 100, y: 210 },
          { x: 150, y: 160 },
          { x: 200, y: 180 },
        ],
      },
      ocr: [
        item("0", 0, 70, 250),
        item("100", 100, 70, 50),
        item("20", 20, 100, 196),
        item("90", 90, 150, 146),
        item("35", 35, 200, 166),
        item("2020", 2020, 100, 280, 32),
        item("2022", 2022, 200, 280, 32),
      ],
    });
    const points = ir.series[0]!.points;
    expect(points.map((p) => p.label)).toEqual(["2020", "2021", "2022"]);
    expect(points[1]!.source).toBe("geometry");
    expect(points[1]!.flags).toContain("label_mismatch");
    expect(points[1]!.confidence).toBeLessThan(0.5);
  });

  it("无刻度 → 只用图上标签，置信度 ≤ 0.45", () => {
    const ir = fuseLineChart({
      imageHash: "sha256:line3",
      geo: {
        imageWidth: 400,
        imageHeight: 300,
        plotBox: null,
        points: [
          { x: 100, y: 210 },
          { x: 150, y: 160 },
        ],
      },
      ocr: [item("12", 12, 100, 196), item("18", 18, 150, 146)],
    });
    const points = ir.series[0]!.points;
    expect(points.map((p) => p.value)).toEqual([12, 18]);
    expect(points[0]!.source).toBe("ocr");
    expect(points[0]!.flags).toContain("no_calibration");
    expect(points[0]!.confidence).toBeLessThanOrEqual(0.45);
  });
});

describe("@chartear/ir fusePieChart", () => {
  const geo: FusePieGeo = {
    imageWidth: 640,
    imageHeight: 400,
    cx: 250,
    cy: 200,
    radius: 100,
    slices: [
      { startAngle: 0, endAngle: 144 },
      { startAngle: 144, endAngle: 234 },
      { startAngle: 234, endAngle: 306 },
      { startAngle: 306, endAngle: 360 },
    ],
  };

  it("图例百分比与扇区角度一致 → fused + 名称", () => {
    const ir = fusePieChart({
      imageHash: "sha256:pie",
      geo,
      ocr: [
        item("研发 40%", 40, 500, 150, 80),
        item("市场 25%", 25, 500, 180, 80),
        item("销售 20%", 20, 500, 210, 80),
        item("管理 15%", 15, 500, 240, 80),
        item("2024 年费用结构", null, 320, 25, 160, 20),
      ],
    });
    expect(ir.chartType).toBe("pie");
    expect(ir.pie?.slices).toHaveLength(4);
    expect(ir.title?.text).toBe("2024 年费用结构");
    const points = ir.series[0]!.points;
    expect(points.map((p) => p.value)).toEqual([40, 25, 20, 15]);
    expect(points.map((p) => p.label)).toEqual(["研发", "市场", "销售", "管理"]);
    expect(points.every((p) => p.source === "fused")).toBe(true);
    expect(points.every((p) => p.confidence === 0.95)).toBe(true);
  });

  it("标注与角度冲突 → 采信角度并标记 label_mismatch", () => {
    const ir = fusePieChart({
      imageHash: "sha256:pie2",
      geo,
      ocr: [
        item("研发 55%", 55, 500, 150, 80),
        item("市场 25%", 25, 500, 180, 80),
        item("销售 20%", 20, 500, 210, 80),
        item("管理 15%", 15, 500, 240, 80),
      ],
    });
    const points = ir.series[0]!.points;
    expect(points[0]!.value).toBe(40);
    expect(points[0]!.source).toBe("geometry");
    expect(points[0]!.flags).toContain("label_mismatch");
    expect(points[0]!.confidence).toBeLessThan(0.5);
  });

  it("扇区内百分比标签能对上扇区；无标签时仅角度并标 ocr_missing", () => {
    const ir = fusePieChart({
      imageHash: "sha256:pie3",
      geo,
      ocr: [item("40%", 40, 300, 110), item("25%", 25, 170, 270), item("20%", 20, 170, 150)],
    });
    const points = ir.series[0]!.points;
    expect(points[0]!.value).toBe(40);
    expect(points[0]!.flags).toBeUndefined();
    expect(points[3]!.flags).toContain("ocr_missing");
    expect(points[3]!.value).toBe(15);
  });
});

describe("@chartear/ir 标题、年份与图例拆块", () => {
  it("CJK 字形框高度不一时仍拼出整行标题并抽出单位", () => {
    const parts: [string, number, number, number, number][] = [
      ["2020—2024", 192, 21, 111, 15],
      ["年", 310, 19, 20, 19],
      ["营", 330, 19, 20, 19],
      ["收", 350, 19, 20, 19],
      ["（", 383, 19, 11, 19],
      ["亿", 397, 19, 39, 19],
      ["元", 414, 16, 15, 26],
      ["）", 429, 16, 9, 26],
    ];
    const items: FuseOcrItem[] = parts.map(([text, x, y, width, height]) => ({
      text,
      value: null,
      bbox: { x, y, width, height },
      confidence: 0.9,
    }));
    const { title, unit } = extractTitle(items, 80, 640, 60);
    expect(title?.text).toBe("2020—2024年营收（亿元）");
    expect(unit).toBe("亿元");
  });

  it("年份标签缺尾部时按已标年份外推补齐", () => {
    const labels: (string | undefined)[] = Array.from({ length: 10 }, () => undefined);
    for (const [i, y] of [
      [0, "2015"],
      [2, "2017"],
      [4, "2019"],
      [6, "2021"],
      [8, "2023"],
    ] as const) {
      labels[i] = y;
    }
    fillYearLabels(labels);
    expect(labels[1]).toBe("2016");
    expect(labels[9]).toBe("2024");
  });

  it("百分比标签尾随多余 % 时只保留数值，不把 % 当名称", () => {
    expect(parsePercentLabel("25%%")).toEqual({ percent: 25, label: "" });
  });

  it("图例名称与百分比被 OCR 拆成多个块、色块被读成单字时，按行拼出名称", () => {
    const geo: FusePieGeo = {
      imageWidth: 640,
      imageHeight: 400,
      cx: 250,
      cy: 215,
      radius: 120,
      slices: [
        { startAngle: 0, endAngle: 144 },
        { startAngle: 144, endAngle: 234 },
        { startAngle: 234, endAngle: 306 },
        { startAngle: 306, endAngle: 360 },
      ],
    };
    const ir = fusePieChart({
      imageHash: "sha256:pie-legend-rows",
      geo,
      ocr: [
        item("B", null, 447, 145, 14, 14),
        item("研发", null, 475, 145, 27, 13),
        item("40%", 40, 509, 145, 29, 10),
        item("国", null, 447, 177, 14, 14),
        item("市", null, 476, 177, 26, 13),
        item("场", null, 490, 178, 12, 20),
        item("25%%", 25, 509, 177, 29, 10),
        item("©", null, 447, 209, 14, 14),
        item("销售", null, 475, 209, 27, 14),
        item("20%", 20, 509, 209, 29, 10),
        item("O", null, 447, 241, 14, 14),
        item("管理", null, 476, 241, 27, 14),
        item("15%", 15, 509, 241, 27, 10),
      ],
    });
    const points = ir.series[0]!.points;
    expect(points.map((p) => p.label)).toEqual(["研发", "市场", "销售", "管理"]);
    expect(points.every((p) => p.source === "fused")).toBe(true);
  });
});

describe("@chartear/ir 第十九轮：饼图环绕标注匹配与低置信百分比", () => {
  const geo: FusePieGeo = {
    imageWidth: 500,
    imageHeight: 400,
    cx: 250,
    cy: 200,
    radius: 100,
    slices: [0, 1, 2, 3].map((i) => ({ startAngle: i * 90, endAngle: (i + 1) * 90 })),
  };

  it("饼外环绕标注落在同一水平行时仍按角度配对，不被按行合并丢掉", () => {
    const outside = (text: string, value: number, angleDeg: number): FuseOcrItem => {
      const rad = (angleDeg * Math.PI) / 180;
      return item(text, value, 250 + Math.sin(rad) * 150, 200 - Math.cos(rad) * 150, 30, 14);
    };
    const ir = fusePieChart({
      imageHash: "sha256:pie-around",
      geo,
      ocr: [
        outside("A 40%", 40, 45),
        outside("B 30%", 30, 135),
        outside("C 20%", 20, 225),
        outside("D 10%", 10, 315),
      ],
    });
    const points = ir.series[0]!.points;
    expect(points.map((p) => p.value)).toEqual([25, 25, 25, 25]);
    expect(points.map((p) => p.valueText)).toEqual(["A 40%", "B 30%", "C 20%", "D 10%"]);
    expect(points[0]!.flags).toContain("label_mismatch");
    expect(points[1]!.flags).toContain("label_soft");
    expect(points[2]!.flags).toContain("label_soft");
    expect(points[3]!.flags).toContain("label_mismatch");
  });

  it("单个数字碎片（4/7）不当百分比标注，两位以上裸数字仍按百分比核对", () => {
    const ir = fusePieChart({
      imageHash: "sha256:pie-bare",
      geo,
      ocr: [item("4", 4, 285, 165, 10, 10), item("40", 40, 285, 235, 14, 10)],
    });
    const points = ir.series[0]!.points;
    expect(points[0]!.value).toBe(25);
    expect(points[0]!.flags).toContain("ocr_missing");
    expect(points[0]!.flags).not.toContain("label_mismatch");
    expect(points[1]!.value).toBe(25);
    expect(points[1]!.flags).toContain("label_mismatch");
  });

  it("明确的百分比文字即使 OCR 行置信度为 0 仍作为候选（与几何一致时采信）", () => {
    const lowConf = (text: string, value: number, cx: number, cy: number): FuseOcrItem => ({
      text,
      value,
      bbox: { x: cx - 15, y: cy - 7, width: 30, height: 14 },
      confidence: 0,
    });
    const ir = fusePieChart({
      imageHash: "sha256:pie-lowconf",
      geo: {
        ...geo,
        slices: [
          { startAngle: 0, endAngle: 180 },
          { startAngle: 180, endAngle: 360 },
        ],
      },
      ocr: [lowConf("50%", 50, 250, 290)],
    });
    const points = ir.series[0]!.points;
    expect(points[0]!.value).toBe(50);
    expect(points[0]!.source).toBe("fused");
    expect(points[0]!.flags).toBeUndefined();
    expect(points[1]!.flags).toContain("ocr_missing");
  });
});

describe("@chartear/ir 时间轴修复与饼图图例对齐", () => {
  it("fillYearLabels 清洗标点并稳健修复乱码/误读年份", () => {
    const labels: (string | undefined)[] = ["2010", "zo11", "2012", undefined, "ao14", "2015."];
    fillYearLabels(labels);
    expect(labels).toEqual(["2010", "2011", "2012", "2013", "2014", "2015"]);
    // 非年份类目只做标点清洗
    const cats: (string | undefined)[] = ["A.", "B", "C,", undefined];
    fillYearLabels(cats);
    expect(cats).toEqual(["A", "B", "C", undefined]);
  });

  it("yearsFromTitle 从标题年份区间推断序列（点数必须吻合）", () => {
    expect(yearsFromTitle("2015—2023 年年均气温（℃）", 9)).toEqual([
      "2015",
      "2016",
      "2017",
      "2018",
      "2019",
      "2020",
      "2021",
      "2022",
      "2023",
    ]);
    expect(yearsFromTitle("2015—2023 年营收", 8)).toBeNull();
    expect(yearsFromTitle("年度营收", 9)).toBeNull();
  });

  it("饼图图例按序号对齐：某块标注被放大时不抢相邻扇区的标注", () => {
    const geo: FusePieGeo = {
      imageWidth: 720,
      imageHeight: 480,
      cx: 270,
      cy: 252,
      radius: 130,
      slices: [0, 1, 2, 3].map((i) => ({ startAngle: i * 90 + 0.5, endAngle: (i + 1) * 90 })),
    };
    const legend = [
      ["研发", "25%"],
      ["管理", "26%"],
      ["销售", "24%"],
      ["生产", "37%"],
    ];
    const ocr: FuseOcrItem[] = [];
    legend.forEach(([name, percent], i) => {
      const cy = 170 + i * 36;
      ocr.push(item(name as string, null, 487, cy, 32, 16));
      ocr.push(item(percent as string, 0, 525, cy, 30, 14));
    });
    const ir = fusePieChart({ imageHash: "sha256:pie-order", geo, ocr });
    const points = ir.series[0]!.points;
    expect(points.map((p) => p.label)).toEqual(["研发", "管理", "销售", "生产"]);
    expect(points[3]!.valueText).toBe("37%");
    expect(points[3]!.flags).toContain("label_mismatch");
    expect(points[3]!.value).toBeCloseTo(25, 0);
  });
});

describe("@chartear/ir fuseLineChart 标签位置约束", () => {
  it("点下方的 OCR 数字不当数据标签，点上方的才匹配", () => {
    const ir = fuseLineChart({
      imageHash: "sha256:line-below",
      geo: {
        imageWidth: 400,
        imageHeight: 300,
        plotBox: null,
        points: [
          { x: 100, y: 200 },
          { x: 150, y: 150 },
        ],
      },
      ocr: [
        item("0", 0, 70, 250),
        item("50", 50, 70, 100),
        item("30", 30, 100, 214), // 点 (100,200) 下方 14px：不应被当标签
        item("40", 40, 150, 130), // 点 (150,150) 上方 20px：应匹配
      ],
    });
    const points = ir.series[0]!.points;
    expect(points[0]!.valueText).toBeUndefined();
    expect(points[0]!.flags ?? []).not.toContain("label_mismatch");
    expect(points[1]!.valueText).toBe("40");
  });
});

describe("@chartear/ir 标定可信度与折线刻度放宽回退", () => {
  it("残刻度外推明显超出刻度范围 → 判标定不可信，不标定、数值留空", () => {
    const ir = fuseLineChart({
      imageHash: "sha256:implausible-cal",
      geo: {
        imageWidth: 400,
        imageHeight: 300,
        plotBox: null,
        points: [
          { x: 120, y: 60 },
          { x: 200, y: 40 },
          { x: 280, y: 50 },
        ],
      },
      ocr: [
        // 两个紧挨着的残刻度（10、20 只差 10px），按它外推到点会得到远大于刻度范围的数
        item("10", 10, 70, 150),
        item("20", 20, 70, 140),
      ],
    });
    expect(ir.yAxis?.calibrated).toBe(false);
    expect(ir.series[0]!.points.every((p) => p.value === null)).toBe(true);
    expect(ir.series[0]!.points.every((p) => p.flags?.includes("no_calibration"))).toBe(true);
  });

  it("刻度列紧贴最左点右侧（left-2 之外但 left+12% 之内）→ 放宽回退仍能标定", () => {
    const ir = fuseLineChart({
      imageHash: "sha256:relaxed-ticks",
      geo: {
        imageWidth: 400,
        imageHeight: 300,
        plotBox: null,
        points: [
          { x: 100, y: 110 },
          { x: 200, y: 70 },
          { x: 300, y: 90 },
        ],
      },
      ocr: [
        // cx=105：不在严格刻度列（cx < left-2 = 98）里，但在放宽范围（< left+12%×400 = 148）内
        item("0", 0, 105, 200),
        item("50", 50, 105, 100),
      ],
    });
    expect(ir.yAxis?.calibrated).toBe(true);
    const values = ir.series[0]!.points.map((p) => p.value);
    expect(values[0]).toBeCloseTo(45, 0);
    expect(values[1]).toBeCloseTo(65, 0);
    expect(values[2]).toBeCloseTo(55, 0);
  });
});

describe("@chartear/ir resampleLineByCategoryTicks", () => {
  const trace: { x: number; y: number }[] = [];
  for (let x = 100; x <= 370; x += 1) trace.push({ x, y: 250 - 0.25 * (x - 100) });
  const ticks = (texts: string[], values: (number | null)[], y = 350) =>
    texts.map((t, i) => item(t, values[i] ?? null, 100 + i * 30, y, 20, 14));
  const zigzag = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      x: 100 + (270 * i) / (n - 1),
      y: i % 2 === 0 ? 150 : 200,
    }));
  const years = ["2001", "2002", "2003", "2004", "2005", "2006", "2007", "2008", "2009", "2010"];

  it("几何过切分 + 等距数字类目 → 按类目 x 在 trace 上插值取 y", () => {
    const out = resampleLineByCategoryTicks({
      points: zigzag(20),
      trace,
      ocr: ticks(years, years.map(Number)),
      imageWidth: 500,
      imageHeight: 400,
    });
    expect(out).not.toBeNull();
    expect(out!.map((p) => p.x)).toEqual([100, 130, 160, 190, 220, 250, 280, 310, 340, 370]);
    expect(out![0]!.y).toBeCloseTo(250, 0);
    expect(out![9]!.y).toBeCloseTo(182.5, 0);
  });

  it("刻度被 OCR 稀疏抽样（6 个偶数刻度 vs 21 个几何点）→ 不重采样", () => {
    const out = resampleLineByCategoryTicks({
      points: zigzag(21),
      trace,
      ocr: ticks(["0", "2", "4", "6", "8", "10"], [0, 2, 4, 6, 8, 10]),
      imageWidth: 500,
      imageHeight: 400,
    });
    expect(out).toBeNull();
  });

  it("类目值非单调（年份被误读成 1982/1981/1996/1988）→ 不重采样", () => {
    const vals = [1980, 1982, 1981, 1996, 1988];
    const out = resampleLineByCategoryTicks({
      points: zigzag(8),
      trace,
      ocr: ticks(vals.map(String), vals),
      imageWidth: 500,
      imageHeight: 400,
    });
    expect(out).toBeNull();
  });

  it("非数字类目行（OCR 噪声如 on/PF）→ 不重采样", () => {
    const texts = ["on", "PF", "on", "PF", "on", "PF", "on", "PF", "on", "PF"];
    const out = resampleLineByCategoryTicks({
      points: zigzag(20),
      trace,
      ocr: ticks(
        texts,
        texts.map(() => null),
      ),
      imageWidth: 500,
      imageHeight: 400,
    });
    expect(out).toBeNull();
  });

  it("多系列中文类目行（一分店…八分店）→ 紧贴绘图区时允许按类目重采样", () => {
    const names = ["一分店", "二分店", "三分店", "四分店", "五分店", "六分店", "七分店", "八分店"];
    const cjk = names.map((t, i) => item(t, null, 100 + i * 35, 230, 28, 14));
    const out = resampleLineByCategoryTicks({
      points: zigzag(20),
      trace,
      ocr: cjk,
      imageWidth: 500,
      imageHeight: 400,
      force: true,
      bottom: 200,
    });
    expect(out).not.toBeNull();
    expect(out).toHaveLength(8);
    expect(out!.map((p) => p.x)).toEqual([100, 135, 170, 205, 240, 275, 310, 345]);
  });

  it("中文类目被 OCR 拆成单字（一/分/店…）→ 合并成类目后重采样", () => {
    const names = ["一分店", "二分店", "三分店", "四分店", "五分店", "六分店", "七分店", "八分店"];
    const ocr: FuseOcrItem[] = [];
    names.forEach((name, i) => {
      Array.from(name).forEach((ch, j) => {
        ocr.push(item(ch, null, 100 + i * 35 + (j - 1) * 8, 230, 12, 14));
      });
    });
    const out = resampleLineByCategoryTicks({
      points: zigzag(20),
      trace,
      ocr,
      imageWidth: 500,
      imageHeight: 400,
      force: true,
      bottom: 200,
    });
    expect(out).not.toBeNull();
    expect(out).toHaveLength(8);
    expect(out!.map((p) => p.x)).toEqual([100, 135, 170, 205, 240, 275, 310, 345]);
  });

  it("刻度等距但 OCR 漏读个别类目（间距 2 倍中位）→ 补回缺失刻度并重采样", () => {
    const kept = years.filter((y) => y !== "2005");
    const sparse = kept.map((y) => item(y, Number(y), 100 + (Number(y) - 2001) * 30, 350, 20, 14));
    const out = resampleLineByCategoryTicks({
      points: zigzag(20),
      trace,
      ocr: sparse,
      imageWidth: 500,
      imageHeight: 400,
    });
    expect(out).not.toBeNull();
    expect(out).toHaveLength(10);
    expect(out!.map((p) => p.x)).toEqual([100, 130, 160, 190, 220, 250, 280, 310, 340, 370]);
  });

  it("隔点标注且单个年份被误读（193 而非 1931）→ 仍按 2 年步长展开为逐年类目", () => {
    const vals = [1925, 1927, 1929, 193, 1933, 1935, 1937, 1939, 1941, 1943, 1945];
    const spaced = vals.map((v, i) => item(String(v), v, 100 + i * 25, 350, 20, 14));
    const out = resampleLineByCategoryTicks({
      points: zigzag(20),
      trace,
      ocr: spaced,
      imageWidth: 500,
      imageHeight: 400,
      force: true,
      expandCategories: true,
      bottom: 200,
    });
    expect(out).not.toBeNull();
    expect(out).toHaveLength(21);
    expect(out![0]!.x).toBeCloseTo(100, 1);
    expect(out![1]!.x).toBeCloseTo(112.5, 1);
    expect(out![20]!.x).toBeCloseTo(350, 1);
  });

  it("直接按横轴刻度像素位置采样：端点一个刻度内夹紧、超出不外推", () => {
    const xs = [70, 100, 130, 160, 190, 220, 250, 280, 310, 340, 370, 400];
    const out = resampleLineByCategoryTicks({
      points: zigzag(4),
      trace,
      ocr: [],
      imageWidth: 500,
      imageHeight: 400,
      xTicks: xs,
    });
    expect(out).not.toBeNull();
    expect(out!.map((p) => p.x)).toEqual(xs);
    expect(out![0]!.y).toBeCloseTo(250, 0);
    expect(out![out!.length - 1]!.y).toBeCloseTo(182.5, 0);
    const far = resampleLineByCategoryTicks({
      points: zigzag(4),
      trace,
      ocr: [],
      imageWidth: 500,
      imageHeight: 400,
      xTicks: [10, 100, 130, 160],
    });
    expect(far).toBeNull();
  });

  it("数字类目行与中文类目行同时存在时优先数字行", () => {
    const names = ["一分店", "二分店", "三分店", "四分店", "五分店", "六分店", "七分店", "八分店"];
    const cjk = names.map((t, i) => item(t, null, 100 + i * 35, 230, 28, 14));
    const out = resampleLineByCategoryTicks({
      points: zigzag(20),
      trace,
      ocr: [...cjk, ...ticks(years, years.map(Number))],
      imageWidth: 500,
      imageHeight: 400,
      force: true,
      bottom: 200,
    });
    expect(out).not.toBeNull();
    expect(out!.map((p) => p.x)).toEqual([100, 130, 160, 190, 220, 250, 280, 310, 340, 370]);
  });

  it("中文类目行离绘图区太远（图例/脚注行）→ 不重采样", () => {
    const names = ["一分店", "二分店", "三分店", "四分店", "五分店", "六分店", "七分店", "八分店"];
    const far = names.map((t, i) => item(t, null, 100 + i * 35, 350, 28, 14));
    const out = resampleLineByCategoryTicks({
      points: zigzag(20),
      trace,
      ocr: far,
      imageWidth: 500,
      imageHeight: 400,
      force: true,
      bottom: 200,
    });
    expect(out).toBeNull();
  });

  it("点数与类目数接近（相差 ≤1.5 倍）或缺少 trace → 不重采样", () => {
    const same = resampleLineByCategoryTicks({
      points: zigzag(10),
      trace,
      ocr: ticks(years, years.map(Number)),
      imageWidth: 500,
      imageHeight: 400,
    });
    expect(same).toBeNull();
    const noTrace = resampleLineByCategoryTicks({
      points: zigzag(20),
      ocr: ticks(years, years.map(Number)),
      imageWidth: 500,
      imageHeight: 400,
    });
    expect(noTrace).toBeNull();
  });
});

describe("@chartear/ir fuseLineChart 双轴右轴标定", () => {
  it("右轴刻度列可标定：按图上标签归属右轴并标 right_axis，写入 yAxisRight", () => {
    const ir = fuseLineChart({
      imageHash: "sha256:line-dual",
      geo: {
        imageWidth: 400,
        imageHeight: 300,
        plotBox: null,
        points: [
          { x: 100, y: 210 },
          { x: 150, y: 160 },
          { x: 200, y: 180 },
        ],
      },
      ocr: [
        // 左轴 0/300/600（x=70）
        item("0", 0, 70, 250),
        item("300", 300, 70, 150),
        item("600", 600, 70, 50),
        // 右轴 0/30/60（x=330）
        item("0", 0, 330, 250),
        item("30", 30, 330, 150),
        item("60", 60, 330, 50),
        // 图上标签：12、21 与右轴读数一致；中间点无标签
        item("12", 12, 100, 196),
        item("21", 21, 200, 166),
      ],
    });
    expect(ir.yAxis?.calibrated).toBe(true);
    expect(ir.yAxisRight?.calibrated).toBe(true);
    expect(ir.unsupported ?? []).not.toContain("dual-axis");
    const points = ir.series[0]!.points;
    expect(points[0]!.value).toBe(12);
    expect(points[0]!.flags).toContain("right_axis");
    expect(points[1]!.value).toBe(270);
    expect(points[1]!.flags ?? []).not.toContain("right_axis");
    expect(points[2]!.value).toBe(21);
    expect(points[2]!.flags).toContain("right_axis");
  });

  it("检测到右轴但刻度不足以标定时仍明示 dual-axis", () => {
    const ir = fuseLineChart({
      imageHash: "sha256:line-dual-fail",
      geo: {
        imageWidth: 400,
        imageHeight: 300,
        plotBox: null,
        points: [
          { x: 100, y: 210 },
          { x: 150, y: 160 },
          { x: 200, y: 180 },
        ],
      },
      ocr: [
        item("0", 0, 70, 250),
        item("600", 600, 70, 50),
        item("10", 10, 330, 250),
        item("60", 60, 330, 50),
      ],
    });
    // 右轴只有 2 个刻度但能拟合 → 应标定成功；这里构造右轴刻度缺失（只有 1 个）时明示不支持
    const ir2 = fuseLineChart({
      imageHash: "sha256:line-dual-fail2",
      geo: {
        imageWidth: 400,
        imageHeight: 300,
        plotBox: null,
        points: [
          { x: 100, y: 210 },
          { x: 150, y: 160 },
          { x: 200, y: 180 },
        ],
      },
      ocr: [
        item("0", 0, 70, 250),
        item("600", 600, 70, 50),
        item("60", 60, 330, 60),
        item("120", 120, 330, 120),
      ],
    });
    expect(ir.yAxis?.calibrated).toBe(true);
    expect(ir2.unsupported ?? []).toContain("dual-axis");
  });
});

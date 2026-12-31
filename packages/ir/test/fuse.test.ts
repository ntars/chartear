import { describe, expect, it } from "vitest";
import { fuseBarChart, type FuseOcrItem } from "../src/index";

function ocrItem(text: string, value: number | null, cx: number, cy: number): FuseOcrItem {
  return {
    text,
    value,
    bbox: { x: cx - 8, y: cy - 8, width: 16, height: 16 },
    confidence: 0.9,
  };
}

describe("@chartear/ir fuseBarChart", () => {
  it("标定 + 标签一致 → fused；标签冲突 → geometry + label_mismatch", () => {
    const ir = fuseBarChart({
      imageHash: "sha256:demo",
      geo: {
        imageWidth: 400,
        imageHeight: 400,
        plotBox: null,
        bars: [
          { x0: 60, x1: 110, yTop: 130, yBottom: 330 },
          { x0: 160, x1: 210, yTop: 180, yBottom: 330 },
          { x0: 260, x1: 310, yTop: 80, yBottom: 330 },
        ],
      },
      ocr: [
        ocrItem("0", 0, 30, 330),
        ocrItem("50", 50, 30, 80),
        ocrItem("40", 40, 85, 114),
        ocrItem("25", 25, 185, 164),
        ocrItem("50", 50, 285, 64),
        ocrItem("2020", 2020, 85, 350),
        ocrItem("2021", 2021, 185, 350),
        ocrItem("2022", 2022, 285, 350),
      ],
    });

    expect(ir.chartType).toBe("bar");
    expect(ir.yAxis?.calibrated).toBe(true);
    expect(ir.yAxis?.ticks).toHaveLength(2);
    const points = ir.series[0]!.points;
    expect(points).toHaveLength(3);
    expect(points[0]!.value).toBe(40);
    expect(points[0]!.source).toBe("fused");
    expect(points[0]!.confidence).toBe(0.95);
    expect(points[0]!.label).toBe("2020");

    expect(points[1]!.value).toBe(30);
    expect(points[1]!.source).toBe("geometry");
    expect(points[1]!.flags).toContain("label_mismatch");
    expect(points[1]!.confidence).toBeLessThan(0.5);

    expect(points[2]!.value).toBe(50);
    expect(points[2]!.source).toBe("fused");
  });
});

describe("@chartear/ir fuseBarChart 刻度误读", () => {
  it("单个刻度被 OCR 误读（20 → 7）时剔除离群刻度，不产出非单调 IR", () => {
    const ocr: FuseOcrItem[] = [
      ocrItem("0", 0, 30, 330),
      ocrItem("10", 10, 30, 280),
      ocrItem("7", 7, 30, 230),
      ocrItem("30", 30, 30, 180),
      ocrItem("40", 40, 30, 130),
      ocrItem("50", 50, 30, 80),
      ocrItem("2020", 2020, 85, 350),
      ocrItem("2021", 2021, 185, 350),
    ];
    const ir = fuseBarChart({
      imageHash: "sha256:outlier-tick",
      geo: {
        imageWidth: 400,
        imageHeight: 400,
        plotBox: null,
        bars: [
          { x0: 60, x1: 110, yTop: 230, yBottom: 330 },
          { x0: 160, x1: 210, yTop: 130, yBottom: 330 },
        ],
      },
      ocr,
    });
    const ticks = ir.yAxis?.ticks ?? [];
    expect(ticks.map((t) => t.value)).toEqual([0, 10, 30, 40, 50]);
    const pixels = ticks.map((t) => t.pixel);
    for (let i = 1; i < pixels.length; i += 1) expect(pixels[i]!).toBeLessThan(pixels[i - 1]!);
  });
});

describe("@chartear/ir fuseBarChart 刻度框高度异常", () => {
  it("单个刻度框被撑高导致中心偏移时按像素残差剔除，柱值不被拉偏", () => {
    const ticks: FuseOcrItem[] = [
      ocrItem("0", 0, 30, 330),
      ocrItem("10", 10, 30, 280),
      ocrItem("20", 20, 30, 230),
      ocrItem("30", 30, 30, 180),
      ocrItem("40", 40, 30, 130),
      ocrItem("50", 50, 30, 80),
    ];
    // 20 的框与上方网格/杂点粘连：顶边不动、高度翻倍 → 中心下移 8px
    const inflated: FuseOcrItem = {
      ...ticks[2]!,
      bbox: { x: 22, y: 222, width: 16, height: 32 },
    };
    const ir = fuseBarChart({
      imageHash: "sha256:tick-box-outlier",
      geo: {
        imageWidth: 400,
        imageHeight: 400,
        plotBox: null,
        bars: [
          { x0: 120, x1: 170, yTop: 180, yBottom: 330 },
          { x0: 220, x1: 270, yTop: 130, yBottom: 330 },
        ],
      },
      ocr: [
        ticks[0]!,
        ticks[1]!,
        inflated,
        ticks[3]!,
        ticks[4]!,
        ticks[5]!,
        ocrItem("2020", 2020, 145, 350),
        ocrItem("2021", 2021, 245, 350),
      ],
    });
    const points = ir.series[0]!.points;
    expect(points[0]!.value).toBe(30);
    expect(points[1]!.value).toBe(40);
    expect(ir.yAxis?.ticks.map((t) => t.value)).not.toContain(20);
  });
});

describe("@chartear/ir fuseBarChart 标签末位精度", () => {
  it("几何比标签大 1 个量化单位 → 采信印刷标签（fused），不报 label_mismatch", () => {
    const ir = fuseBarChart({
      imageHash: "sha256:precision",
      geo: {
        imageWidth: 400,
        imageHeight: 400,
        plotBox: null,
        bars: [
          { x0: 60, x1: 110, yTop: 250, yBottom: 330 }, // 刻度 0@330、50@80 → 几何读数 16
          { x0: 160, x1: 210, yTop: 80, yBottom: 330 }, // 几何读数 50
        ],
      },
      ocr: [
        ocrItem("0", 0, 30, 330),
        ocrItem("50", 50, 30, 80),
        ocrItem("15", 15, 85, 236),
        ocrItem("50", 50, 185, 64),
      ],
    });
    const points = ir.series[0]!.points;
    expect(points[0]!.value).toBe(15);
    expect(points[0]!.source).toBe("fused");
    expect(points[0]!.flags ?? []).not.toContain("label_mismatch");
    expect(points[0]!.confidence).toBe(0.95);
    expect(points[1]!.value).toBe(50);
  });
});

describe("@chartear/ir 双轴检测与堆叠标注", () => {
  const baseGeo = {
    imageWidth: 500,
    imageHeight: 400,
    plotBox: null,
    bars: [
      { x0: 60, x1: 110, yTop: 130, yBottom: 330 },
      { x0: 160, x1: 210, yTop: 180, yBottom: 330 },
      { x0: 260, x1: 310, yTop: 80, yBottom: 330 },
    ],
  };
  const baseOcr: FuseOcrItem[] = [
    ocrItem("0", 0, 30, 330),
    ocrItem("50", 50, 30, 80),
    ocrItem("40", 40, 85, 114),
    ocrItem("30", 30, 185, 164),
    ocrItem("50", 50, 285, 64),
    ocrItem("2020", 2020, 85, 350),
    ocrItem("2021", 2021, 185, 350),
    ocrItem("2022", 2022, 285, 350),
  ];

  it("绘图区右侧另有一列可标定的纵轴刻度 → yAxisRight 写入、不再标 dual-axis", () => {
    const ir = fuseBarChart({
      imageHash: "sha256:dual",
      geo: baseGeo,
      ocr: [
        ...baseOcr,
        ocrItem("0", 0, 420, 330),
        ocrItem("100", 100, 420, 200),
        ocrItem("200", 200, 420, 70),
      ],
    });
    expect(ir.unsupported ?? []).not.toContain("dual-axis");
    expect(ir.yAxisRight?.calibrated).toBe(true);
    expect(ir.yAxisRight?.ticks.map((t) => t.value)).toEqual([0, 100, 200]);
    // 标签更接近左轴 → 仍按左轴读数
    expect(ir.series[0]!.points[0]!.value).toBe(40);
    expect(ir.series[0]!.points[0]!.flags ?? []).not.toContain("right_axis");
  });

  it("右轴读数与标签吻合（左轴不吻合）→ 该点按右轴标定并标 right_axis", () => {
    const ir = fuseBarChart({
      imageHash: "sha256:dual-right",
      geo: baseGeo,
      ocr: [
        ocrItem("0", 0, 30, 330),
        ocrItem("50", 50, 30, 80),
        ocrItem("0", 0, 420, 330),
        ocrItem("100", 100, 420, 80),
        ocrItem("80", 80, 85, 120), // 柱 0 yTop=130：左轴 40，右轴 80
        ocrItem("30", 30, 185, 170), // 柱 1 yTop=180：左轴 30，右轴 60
        ocrItem("50", 50, 285, 70), // 柱 2 yTop=80：左轴 50，右轴 100
        ocrItem("2020", 2020, 85, 350),
        ocrItem("2021", 2021, 185, 350),
        ocrItem("2022", 2022, 285, 350),
      ],
    });
    const points = ir.series[0]!.points;
    expect(points[0]!.value).toBe(80);
    expect(points[0]!.flags).toContain("right_axis");
    expect(points[0]!.source).toBe("fused");
    expect(points[1]!.value).toBe(30);
    expect(points[1]!.flags ?? []).not.toContain("right_axis");
    expect(points[2]!.value).toBe(50);
    expect(ir.yAxisRight?.calibrated).toBe(true);
  });

  it("右侧只有单个数字/纵向跨度不足 → 不误标 dual-axis", () => {
    const ir = fuseBarChart({
      imageHash: "sha256:single",
      geo: baseGeo,
      ocr: [...baseOcr, ocrItem("100", 100, 420, 200)],
    });
    expect(ir.unsupported ?? []).not.toContain("dual-axis");
  });

  it("几何标出 stacked → unsupported 含 stacked", () => {
    const ir = fuseBarChart({
      imageHash: "sha256:stacked",
      geo: { ...baseGeo, stacked: true },
      ocr: baseOcr,
    });
    expect(ir.unsupported).toEqual(["stacked"]);
  });

  it("堆叠柱每根带各段 → 拆出 segments、不再标 stacked；段值之和等于整柱", () => {
    const ir = fuseBarChart({
      imageHash: "sha256:seg",
      geo: {
        ...baseGeo,
        stacked: true,
        bars: [
          {
            x0: 60,
            x1: 110,
            yTop: 80,
            yBottom: 330,
            segments: [
              { yTop: 80, yBottom: 180 },
              { yTop: 180, yBottom: 330 },
            ],
          },
          {
            x0: 160,
            x1: 210,
            yTop: 130,
            yBottom: 330,
            segments: [
              { yTop: 130, yBottom: 230 },
              { yTop: 230, yBottom: 330 },
            ],
          },
          {
            x0: 260,
            x1: 310,
            yTop: 80,
            yBottom: 330,
            segments: [
              { yTop: 80, yBottom: 130 },
              { yTop: 130, yBottom: 330 },
            ],
          },
        ],
      },
      ocr: baseOcr,
    });
    expect(ir.unsupported ?? []).not.toContain("stacked");
    const p0 = ir.series[0]!.points[0]!;
    // 刻度 0@330、50@80 → 每像素 0.2：段 50→30 = 20，段 30→0 = 30，整柱 50
    expect(p0.value).toBe(50);
    expect(p0.segments).toEqual([{ value: 20 }, { value: 30 }]);
  });
});

describe("@chartear/ir fuseBarChart 横向条形图", () => {
  it("x 轴刻度标定 + 条端标签一致 → fused；标签冲突 → label_mismatch；类目标签取条左侧", () => {
    const ir = fuseBarChart({
      imageHash: "sha256:hbar",
      geo: {
        imageWidth: 400,
        imageHeight: 300,
        plotBox: null,
        horizontal: true,
        bars: [
          { x0: 60, x1: 160, yTop: 40, yBottom: 60 },
          { x0: 60, x1: 210, yTop: 90, yBottom: 110 },
          { x0: 60, x1: 110, yTop: 140, yBottom: 160 },
        ],
      },
      ocr: [
        ocrItem("0", 0, 60, 190),
        ocrItem("50", 50, 160, 190),
        ocrItem("100", 100, 260, 190),
        ocrItem("50", 50, 170, 50),
        ocrItem("70", 70, 220, 100),
        ocrItem("A", null, 30, 50),
        ocrItem("B", null, 30, 100),
        ocrItem("C", null, 30, 150),
      ],
    });
    expect(ir.chartType).toBe("bar");
    expect(ir.yAxis?.calibrated).toBe(true);
    expect(ir.yAxis?.ticks).toHaveLength(3);
    const points = ir.series[0]!.points;
    expect(points).toHaveLength(3);
    expect(points[0]!.label).toBe("A");
    expect(points[0]!.value).toBe(50);
    expect(points[0]!.source).toBe("fused");
    expect(points[1]!.label).toBe("B");
    expect(points[1]!.value).toBe(75);
    expect(points[1]!.flags).toContain("label_mismatch");
    expect(points[2]!.label).toBe("C");
    expect(points[2]!.value).toBe(25);
    expect(points[2]!.source).toBe("geometry");
  });

  it("负值条从右基线向左伸出：按左端像素读出负值并与标签融合", () => {
    const ir = fuseBarChart({
      imageHash: "sha256:hbar-neg",
      geo: {
        imageWidth: 400,
        imageHeight: 300,
        plotBox: null,
        horizontal: true,
        bars: [
          { x0: 100, x1: 200, yTop: 60, yBottom: 80 },
          { x0: 200, x1: 300, yTop: 110, yBottom: 130 },
        ],
      },
      ocr: [
        ocrItem("-50", -50, 100, 180),
        ocrItem("0", 0, 200, 180),
        ocrItem("50", 50, 300, 180),
        ocrItem("-50", -50, 90, 70),
        ocrItem("50", 50, 310, 120),
      ],
    });
    expect(ir.chartType).toBe("bar");
    const points = ir.series[0]!.points;
    expect(points).toHaveLength(2);
    expect(points[0]!.value).toBe(-50);
    expect(points[0]!.source).toBe("fused");
    expect(points[1]!.value).toBe(50);
    expect(points[1]!.source).toBe("fused");
  });
});

describe("@chartear/ir fuseBarChart 刻度列聚类", () => {
  it("同一列刻度右边缘抖动 10px 仍归为一簇（不被固定分桶边界劈开）→ 正常标定", () => {
    // 0 的框右边缘 35、50 的框右边缘 45：旧固定桶（/12）分别落在 2 与 3 桶，各只剩 1 个刻度
    const t0: FuseOcrItem = {
      text: "0",
      value: 0,
      bbox: { x: 25, y: 322, width: 10, height: 16 },
      confidence: 0.9,
    };
    const t50: FuseOcrItem = {
      text: "50",
      value: 50,
      bbox: { x: 29, y: 72, width: 16, height: 16 },
      confidence: 0.9,
    };
    const ir = fuseBarChart({
      imageHash: "sha256:tick-column-jitter",
      geo: {
        imageWidth: 400,
        imageHeight: 400,
        plotBox: null,
        bars: [
          { x0: 60, x1: 110, yTop: 130, yBottom: 330 },
          { x0: 160, x1: 210, yTop: 80, yBottom: 330 },
        ],
      },
      ocr: [t0, t50],
    });
    expect(ir.yAxis?.calibrated).toBe(true);
    expect(ir.series[0]!.points[0]!.value).toBeCloseTo(40, 1);
    expect(ir.series[0]!.points[1]!.value).toBeCloseTo(50, 1);
  });
});

describe("@chartear/ir fuseBarChart 第十六轮标定补强", () => {
  it("同一像素槽位重复刻度（误读 26 与真刻度 20 重合）保留高置信度那个", () => {
    const dup: FuseOcrItem = {
      text: "26",
      value: 26,
      bbox: { x: 22, y: 222, width: 16, height: 16 },
      confidence: 0.5,
    };
    const ir = fuseBarChart({
      imageHash: "sha256:same-slot-dedupe",
      geo: {
        imageWidth: 400,
        imageHeight: 400,
        plotBox: null,
        bars: [
          { x0: 60, x1: 110, yTop: 130, yBottom: 330 },
          { x0: 160, x1: 210, yTop: 80, yBottom: 330 },
        ],
      },
      ocr: [
        ocrItem("0", 0, 30, 330),
        ocrItem("10", 10, 30, 280),
        ocrItem("20", 20, 30, 230),
        dup,
        ocrItem("30", 30, 30, 180),
        ocrItem("40", 40, 30, 130),
        ocrItem("50", 50, 30, 80),
        ocrItem("2020", 2020, 85, 350),
        ocrItem("2021", 2021, 185, 350),
      ],
    });
    expect(ir.yAxis?.calibrated).toBe(true);
    expect(ir.yAxis?.ticks.map((t) => t.value)).toEqual([0, 10, 20, 30, 40, 50]);
    expect(ir.series[0]!.points.map((p) => p.value)).toEqual([40, 50]);
  });

  it("最低刻度在 0 之上、柱底落在 0 线（下侧多外推一跨）仍可标定", () => {
    const ir = fuseBarChart({
      imageHash: "sha256:low-extrapolate",
      geo: {
        imageWidth: 400,
        imageHeight: 400,
        plotBox: null,
        bars: [
          { x0: 60, x1: 110, yTop: 80, yBottom: 280 },
          { x0: 160, x1: 210, yTop: 130, yBottom: 280 },
        ],
      },
      ocr: [
        ocrItem("20", 20, 30, 180),
        ocrItem("30", 30, 30, 130),
        ocrItem("40", 40, 30, 80),
        ocrItem("2020", 2020, 85, 350),
        ocrItem("2021", 2021, 185, 350),
      ],
    });
    expect(ir.yAxis?.calibrated).toBe(true);
    const values = ir.series[0]!.points.map((p) => p.value);
    expect(values[0]).toBeCloseTo(40, 0);
    expect(values[1]).toBeCloseTo(30, 0);
  });
});

describe("@chartear/ir fuseBarChart 手绘柱纵轴刻度栏", () => {
  it("柱顶上方（超过 60px）的刻度数字也进入标定候选", () => {
    const ir = fuseBarChart({
      imageHash: "sha256:bar-tall-ticks",
      geo: {
        imageWidth: 400,
        imageHeight: 300,
        plotBox: { x: 100, y: 240, width: 120, height: 10 },
        bars: [
          { x0: 100, x1: 120, yTop: 240, yBottom: 250 },
          { x0: 150, x1: 170, yTop: 240, yBottom: 250 },
        ],
      },
      ocr: [
        { text: "0", value: 0, bbox: { x: 62, y: 242, width: 16, height: 16 }, confidence: 0.9 },
        { text: "50", value: 50, bbox: { x: 58, y: 142, width: 24, height: 16 }, confidence: 0.9 },
        {
          text: "100",
          value: 100,
          bbox: { x: 54, y: 42, width: 32, height: 16 },
          confidence: 0.9,
        },
      ],
    });
    expect(ir.yAxis?.calibrated).toBe(true);
    expect(ir.yAxis?.ticks.map((t) => t.value)).toEqual([0, 50]);
    expect(ir.series[0]!.points[0]!.value).toBe(5);
  });
});

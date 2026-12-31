/**
 * 透视校正：手机翻拍常把矩形绘图区拍成梯形/斜四边形（俯拍上窄下宽、侧拍一侧高一侧低）。
 * 这类变形不是整体旋转，剪切投影纠偏（deskew）处理不了，需要估计单应再做反向重采样。
 *
 * 做法：
 *  1. 取中性深色墨迹（轴、网格线、文字）做霍夫直线检测，PCA 精修；
 *  2. 以最长的水平线为锚，按跨度/右端点一致性选出水平网格线族（4–8 条），
 *     跨度阈值与「跨度 ≥ 0.22×长边」过滤标题文字产生的短伪线；
 *  3. 水平线族最小二乘求水平消失点；在锚线左端附近找竖直轴；
 *  4. 水平线与竖轴交点沿竖轴应满足 1D 投影 s_k=(q0+k·q1)/(1+k·p1)，连续子序列最小二乘拟合；
 *  5. 由右端点约束定出单应 Hom=[c1 c2 c3]，把理想坐标 (1,k,1) 映到观测坐标；
 *  6. 仅当四边形明显非仿射（顶/底或左/右边长比偏离 1 超过阈值）时才重采样，
 *     已方正的图与纯旋转倾斜一律返回 null（交给 deskew）。
 */

interface InkPoint {
  x: number;
  y: number;
}

export interface HoughLine {
  /** 直线方向角（度，x 向右为正，规范到 (-90, 90]）。 */
  theta: number;
  a: number;
  b: number;
  c: number;
  support: number;
  span: number;
  coverage: number;
  xmin: number;
  ymin: number;
  xmax: number;
  ymax: number;
}

export interface PerspectiveEstimate {
  /** 行主序 3×3：理想坐标 (u, v, 1) → 观测坐标（工作尺度像素）。 */
  hom: number[];
  /** 参与拟合的水平线数。 */
  m: number;
  /** 1D 投影拟合最大残差（像素）。 */
  residual: number;
  /** 非仿射强度（顶/底、左/右边长比偏离 1 的最大值）。 */
  strength: number;
}

const RAD = Math.PI / 180;
const MAX_ESTIMATE_SIDE = 720;
const MAX_OUTPUT_SIDE = 1920;
const HOUGH_THETA_COUNT = 360;
const HOUGH_THETA_STEP = 0.5;
const HOUGH_MIN_COUNT = 55;
const HOUGH_MAX_POINTS = 14000;
const HOUGH_MAX_CANDIDATES = 40;
const LINE_MIN_SPAN_RATIO = 0.22;
const HORIZ_MAX_DEG = 22;
const VERT_MIN_DEG = 68;
const MIN_HLINES = 4;
const MAX_HLINES = 8;
const FIT_MAX_RESIDUAL = 2.5;
/**
 * 低于此强度视为已方正/纯旋转（或扫描/翻拍带来的 <2% 边缘误差，属测量噪声），不做重采样。
 * 0.012 时 17c79247 这类扫描印刷折线（实测强度 0.0128、m=4）会被误拉正，
 * 拍平后细线颜色/图例色点被重采样冲淡，14 条系列掉到 9 条；提到 0.02 后回到原图直接提取。
 */
const MIN_STRENGTH = 0.02;

function lineAtX(l: HoughLine, x: number): number | null {
  if (Math.abs(l.b) < 1e-6) return null;
  return -(l.a * x + l.c) / l.b;
}

function lineAtY(l: HoughLine, y: number): number | null {
  if (Math.abs(l.a) < 1e-6) return null;
  return -(l.b * y + l.c) / l.a;
}

function intersect(l1: HoughLine, l2: HoughLine): { x: number; y: number } | null {
  const p0 = l1.b * l2.c - l1.c * l2.b;
  const p1 = l1.c * l2.a - l1.a * l2.c;
  const p2 = l1.a * l2.b - l1.b * l2.a;
  if (Math.abs(p2) < 1e-9) return null;
  return { x: p0 / p2, y: p1 / p2 };
}

/** 3×3 对称矩阵最小特征值对应的单位特征向量（Jacobi 旋转）。 */
function smallestEigenvector3(m: number[]): [number, number, number] | null {
  const a = [
    [m[0]!, m[1]!, m[2]!],
    [m[3]!, m[4]!, m[5]!],
    [m[6]!, m[7]!, m[8]!],
  ];
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let sweep = 0; sweep < 24; sweep += 1) {
    let off = 0;
    for (let p = 0; p < 3; p += 1) {
      for (let q = p + 1; q < 3; q += 1) off += a[p]![q]! * a[p]![q]!;
    }
    if (off < 1e-18) break;
    for (let p = 0; p < 3; p += 1) {
      for (let q = p + 1; q < 3; q += 1) {
        const apq = a[p]![q]!;
        if (Math.abs(apq) < 1e-15) continue;
        const app = a[p]![p]!;
        const aqq = a[q]![q]!;
        const theta = 0.5 * Math.atan2(2 * apq, aqq - app);
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        for (let k = 0; k < 3; k += 1) {
          const akp = a[k]![p]!;
          const akq = a[k]![q]!;
          a[k]![p] = c * akp - s * akq;
          a[k]![q] = s * akp + c * akq;
        }
        for (let k = 0; k < 3; k += 1) {
          const apk = a[p]![k]!;
          const aqk = a[q]![k]!;
          a[p]![k] = c * apk - s * aqk;
          a[q]![k] = s * apk + c * aqk;
        }
        for (let k = 0; k < 3; k += 1) {
          const vkp = v[k]![p]!;
          const vkq = v[k]![q]!;
          v[k]![p] = c * vkp - s * vkq;
          v[k]![q] = s * vkp + c * vkq;
        }
      }
    }
  }
  let best = 0;
  for (let i = 1; i < 3; i += 1) if (a[i]![i]! < a[best]![best]!) best = i;
  const vec: [number, number, number] = [v[0]![best]!, v[1]![best]!, v[2]![best]!];
  const norm = Math.hypot(vec[0], vec[1], vec[2]);
  if (!(norm > 0)) return null;
  return [vec[0] / norm, vec[1] / norm, vec[2] / norm];
}

function solve3(m: number[], rhs: number[]): [number, number, number] | null {
  const a = [
    [m[0]!, m[1]!, m[2]!, rhs[0]!],
    [m[3]!, m[4]!, m[5]!, rhs[1]!],
    [m[6]!, m[7]!, m[8]!, rhs[2]!],
  ];
  for (let col = 0; col < 3; col += 1) {
    let piv = col;
    for (let r = col + 1; r < 3; r += 1) {
      if (Math.abs(a[r]![col]!) > Math.abs(a[piv]![col]!)) piv = r;
    }
    if (Math.abs(a[piv]![col]!) < 1e-12) return null;
    if (piv !== col) {
      const tmp = a[piv]!;
      a[piv] = a[col]!;
      a[col] = tmp;
    }
    const diagVal = a[col]![col]!;
    for (let r = col + 1; r < 3; r += 1) {
      const factor = a[r]![col]! / diagVal;
      if (factor === 0) continue;
      for (let k = col; k < 4; k += 1) a[r]![k] = a[r]![k]! - factor * a[col]![k]!;
    }
  }
  const x = [0, 0, 0];
  for (let r = 2; r >= 0; r -= 1) {
    let sum = a[r]![3]!;
    for (let k = r + 1; k < 3; k += 1) sum -= a[r]![k]! * x[k]!;
    x[r] = sum / a[r]![r]!;
  }
  if (!x.every((v) => Number.isFinite(v))) return null;
  return [x[0]!, x[1]!, x[2]!];
}

/** 拟合 s_k=(q0+k·q1)/(1+k·p1)，返回参数与最大绝对残差。 */
function fit1d(
  s: readonly number[],
): { q0: number; q1: number; p1: number; residual: number } | null {
  const n = s.length;
  let sk = 0;
  let skk = 0;
  let ss = 0;
  let sks = 0;
  let sks2 = 0;
  let kks = 0;
  let k2s2 = 0;
  for (let i = 0; i < n; i += 1) {
    const k = i;
    const v = s[i]!;
    const k2 = k * k;
    sk += k;
    skk += k2;
    ss += v;
    sks += k * v;
    sks2 += k * v * v;
    kks += k2 * v;
    k2s2 += k2 * v * v;
  }
  // D 列 = [1, k, -k·s]
  const sol = solve3([n, sk, -sks, sk, skk, -kks, -sks, -kks, k2s2], [ss, sks, -sks2]);
  if (!sol) return null;
  const [q0, q1, p1] = sol;
  let residual = 0;
  for (let i = 0; i < n; i += 1) {
    const den = 1 + i * p1;
    if (Math.abs(den) < 1e-9) return null;
    const pred = (q0 + i * q1) / den;
    residual = Math.max(residual, Math.abs(pred - s[i]!));
  }
  return { q0, q1, p1, residual };
}

/** 中性深色墨迹掩码（轴/网格线/文字），返回点坐标列表。 */
export function inkPoints(data: Uint8ClampedArray, w: number, h: number): InkPoint[] {
  const n = w * h;
  const lum = new Float32Array(n);
  const hist = new Float64Array(256);
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    const r = data[o]!;
    const g = data[o + 1]!;
    const b = data[o + 2]!;
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    lum[i] = l;
    hist[Math.min(255, Math.max(0, Math.round(l)))]! += 1;
  }
  let acc = 0;
  let bg = 255;
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v]!;
    if (acc >= 0.95 * n) {
      bg = v;
      break;
    }
  }
  const thresh = bg - 8;
  const pts: InkPoint[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      const o = i * 4;
      const r = data[o]!;
      const g = data[o + 1]!;
      const b = data[o + 2]!;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      if (chroma < 60 && lum[i]! < thresh) pts.push({ x, y });
    }
  }
  return pts;
}

/** 霍夫直线 + PCA 精修 + 强线过滤。 */
export function detectLines(
  xs: ArrayLike<number>,
  ys: ArrayLike<number>,
  w: number,
  h: number,
): HoughLine[] {
  const n = xs.length;
  if (n < 40) return [];
  const diag = Math.ceil(Math.hypot(w, h)) + 2;
  const rhoSize = 2 * diag + 1;
  const acc = new Int32Array(HOUGH_THETA_COUNT * rhoSize);

  // 累加器用子采样点（确定性 LCG 部分洗牌），PCA 用全部点
  let sn = n;
  let sampleIdx: Int32Array | null = null;
  if (n > HOUGH_MAX_POINTS) {
    const idx = new Int32Array(n);
    for (let i = 0; i < n; i += 1) idx[i] = i;
    let seed = 7;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < HOUGH_MAX_POINTS; i += 1) {
      const j = i + Math.floor(rand() * (n - i));
      const tmp = idx[i]!;
      idx[i] = idx[j]!;
      idx[j] = tmp;
    }
    sampleIdx = idx;
    sn = HOUGH_MAX_POINTS;
  }

  for (let ti = 0; ti < HOUGH_THETA_COUNT; ti += 1) {
    const th = ti * HOUGH_THETA_STEP * RAD;
    const c = Math.cos(th);
    const s = Math.sin(th);
    const row = ti * rhoSize;
    for (let k = 0; k < sn; k += 1) {
      const p = sampleIdx ? sampleIdx[k]! : k;
      const rho = Math.round(xs[p]! * c + ys[p]! * s) + diag;
      if (rho >= 0 && rho < rhoSize) acc[row + rho]! += 1;
    }
  }

  interface Peak {
    c: number;
    th: number;
    rho: number;
  }
  const peaks: Peak[] = [];
  for (let ti = 0; ti < HOUGH_THETA_COUNT; ti += 1) {
    const row = ti * rhoSize;
    const prevRow = ((ti - 1 + HOUGH_THETA_COUNT) % HOUGH_THETA_COUNT) * rhoSize;
    const nextRow = ((ti + 1) % HOUGH_THETA_COUNT) * rhoSize;
    for (let ri = 1; ri < rhoSize - 1; ri += 1) {
      const c = acc[row + ri]!;
      if (c < HOUGH_MIN_COUNT) continue;
      if (
        c >= acc[row + ri - 1]! &&
        c >= acc[row + ri + 1]! &&
        c >= acc[prevRow + ri]! &&
        c >= acc[nextRow + ri]! &&
        c >= acc[prevRow + ri - 1]! &&
        c >= acc[prevRow + ri + 1]! &&
        c >= acc[nextRow + ri - 1]! &&
        c >= acc[nextRow + ri + 1]!
      ) {
        peaks.push({ c, th: ti * HOUGH_THETA_STEP, rho: ri - diag });
      }
    }
  }
  peaks.sort((p, q) => q.c - p.c);
  const cand: Peak[] = [];
  for (const pk of peaks) {
    let dup = false;
    for (const q of cand) {
      if (Math.abs(pk.th - q.th) < 2.5 && Math.abs(pk.rho - q.rho) < 4) {
        dup = true;
        break;
      }
    }
    if (dup) continue;
    cand.push(pk);
    if (cand.length >= HOUGH_MAX_CANDIDATES) break;
  }

  const px = new Float64Array(n);
  const py = new Float64Array(n);
  const lines: HoughLine[] = [];
  for (const pk of cand) {
    let th = pk.th * RAD;
    let rho = pk.rho;
    for (let it = 0; it < 3; it += 1) {
      const band = 2.5 * 0.85 ** it;
      const nx = Math.cos(th);
      const ny = Math.sin(th);
      let cnt = 0;
      let sx = 0;
      let sy = 0;
      let sxx = 0;
      let syy = 0;
      let sxy = 0;
      for (let k = 0; k < n; k += 1) {
        const x = xs[k]!;
        const y = ys[k]!;
        const d = x * nx + y * ny - rho;
        if (Math.abs(d) < band) {
          cnt += 1;
          sx += x;
          sy += y;
          sxx += x * x;
          syy += y * y;
          sxy += x * y;
        }
      }
      if (cnt < 40) break;
      const mx = sx / cnt;
      const my = sy / cnt;
      const vxx = sxx / cnt - mx * mx;
      const vyy = syy / cnt - my * my;
      const vxy = sxy / cnt - mx * my;
      const ang = 0.5 * Math.atan2(2 * vxy, vxx - vyy);
      const angX = Math.cos(ang);
      const angY = Math.sin(ang);
      th = Math.atan2(angX, -angY);
      rho = mx * Math.cos(th) + my * Math.sin(th);
    }
    const nx = Math.cos(th);
    const ny = Math.sin(th);
    let cnt = 0;
    for (let k = 0; k < n; k += 1) {
      const x = xs[k]!;
      const y = ys[k]!;
      if (Math.abs(x * nx + y * ny - rho) < 1.6) {
        px[cnt] = x;
        py[cnt] = y;
        cnt += 1;
      }
    }
    if (cnt < 40) continue;
    let ux = -ny;
    let uy = nx;
    if (ux < -1e-6 || (Math.abs(ux) <= 1e-6 && uy < 0)) {
      ux = -ux;
      uy = -uy;
    }
    let tmin = Infinity;
    let tmax = -Infinity;
    let imin = 0;
    let imax = 0;
    for (let k = 0; k < cnt; k += 1) {
      const t = px[k]! * ux + py[k]! * uy;
      if (t < tmin) {
        tmin = t;
        imin = k;
      }
      if (t > tmax) {
        tmax = t;
        imax = k;
      }
    }
    const span = tmax - tmin;
    const binCount = Math.max(1, Math.trunc(span) + 2);
    const bins = new Uint8Array(binCount);
    let covered = 0;
    for (let k = 0; k < cnt; k += 1) {
      const t = px[k]! * ux + py[k]! * uy;
      const bi = Math.min(binCount - 1, Math.max(0, Math.trunc(t - tmin)));
      if (bins[bi] === 0) {
        bins[bi] = 1;
        covered += 1;
      }
    }
    const coverage = covered / Math.max(1, span);
    const theta = Math.atan2(uy, ux) / RAD;
    const norm = Math.hypot(nx, ny);
    lines.push({
      theta,
      a: nx / norm,
      b: ny / norm,
      c: -rho / norm,
      support: cnt,
      span,
      coverage,
      xmin: px[imin]!,
      ymin: py[imin]!,
      xmax: px[imax]!,
      ymax: py[imax]!,
    });
  }

  // 过滤：短伪线（标题文字）、低覆盖、过密填充（文字带）
  const minSpan = LINE_MIN_SPAN_RATIO * Math.max(w, h);
  const strong: HoughLine[] = [];
  for (const l of lines) {
    if (l.span < minSpan) continue;
    const fill = l.support / Math.max(1, l.span);
    if (Math.abs(l.theta) <= HORIZ_MAX_DEG) {
      if (l.coverage >= 0.42 && fill <= 2.4) strong.push(l);
    } else if (l.coverage >= 0.45 && fill <= 3.5) {
      strong.push(l);
    }
  }
  // 同类去重（按支撑点降序保留）
  strong.sort((p, q) => q.support - p.support);
  const out: HoughLine[] = [];
  for (const l of strong) {
    let dup = false;
    for (const q of out) {
      let da = Math.abs(l.theta - q.theta);
      da = Math.min(da, 180 - da);
      if (da < 1.5) {
        const mx = (l.xmin + l.xmax) / 2;
        const my = (l.ymin + l.ymax) / 2;
        const dist = Math.abs(q.a * mx + q.b * my + q.c);
        if (dist < 6) {
          dup = true;
          break;
        }
      }
    }
    if (!dup) out.push(l);
  }
  return out;
}

/** 从直线集合估计单应；不含非仿射门限之外的重采样。 */
export function estimateHomography(
  lines: readonly HoughLine[],
  w: number,
  h: number,
): PerspectiveEstimate | null {
  const horiz = lines.filter((l) => Math.abs(l.theta) <= HORIZ_MAX_DEG);
  const vert = lines.filter((l) => Math.abs(l.theta) >= VERT_MIN_DEG);
  if (horiz.length === 0) return null;
  let anchor = horiz[0]!;
  for (const l of horiz) if (l.span > anchor.span) anchor = l;
  const xr = anchor.xmax;

  const hc = horiz.filter(
    (l) =>
      Math.abs(l.theta - anchor.theta) <= 20 &&
      l.span >= 0.62 * anchor.span &&
      l.span <= 1.35 * anchor.span &&
      Math.abs(l.xmax - anchor.xmax) <= 0.08 * w,
  );
  hc.sort((p, q) => q.support - p.support);
  const kept: HoughLine[] = [];
  for (const l of hc) {
    const y = lineAtX(l, xr);
    if (y === null) continue;
    let dup = false;
    for (const k of kept) {
      const yk = lineAtX(k, xr);
      if (yk !== null && Math.abs(y - yk) < 12) {
        dup = true;
        break;
      }
    }
    if (!dup) kept.push(l);
  }
  kept.sort((p, q) => (lineAtX(p, xr) ?? 0) - (lineAtX(q, xr) ?? 0));
  const hfam = kept.slice(0, MAX_HLINES);
  if (hfam.length < MIN_HLINES) return null;

  // 水平消失点：Σ l̂l̂ᵀ 最小特征向量
  const m = new Array<number>(9).fill(0);
  for (const l of hfam) {
    const nrm = Math.hypot(l.a, l.b, l.c);
    if (!(nrm > 0)) return null;
    const v = [l.a / nrm, l.b / nrm, l.c / nrm];
    for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) m[i * 3 + j]! += v[i]! * v[j]!;
  }
  const vh = smallestEigenvector3(m);
  if (!vh) return null;
  const ytop = lineAtX(hfam[0]!, xr);
  const ybot = lineAtX(hfam[hfam.length - 1]!, xr);
  if (ytop === null || ybot === null) return null;
  const yext = ybot - ytop;
  if (!(yext > 0)) return null;

  let vl: HoughLine | null = null;
  for (const l of vert) {
    const mid = lineAtY(l, (l.ymin + l.ymax) / 2);
    if (mid === null) continue;
    if (mid < anchor.xmin - 0.08 * w || mid > anchor.xmin + 0.12 * w) continue;
    if (l.span < 0.5 * yext) continue;
    if (!vl || l.span > vl.span) vl = l;
  }
  if (!vl) return null;

  const vvecX = vl.b;
  const vvecY = -vl.a;
  const vnorm = Math.hypot(vvecX, vvecY);
  if (!(vnorm > 0)) return null;
  let vx = vvecX / vnorm;
  let vy = vvecY / vnorm;
  if (vy < 0) {
    vx = -vx;
    vy = -vy;
  }
  const ax0 = Math.abs(vl.a) > 1e-6 ? -vl.c / vl.a : 0;

  interface Fit {
    m: number;
    q0: number;
    q1: number;
    p1: number;
    res: number;
    sub: HoughLine[];
  }
  let best: Fit | null = null;
  for (let i = 0; i < hfam.length; i += 1) {
    for (let j = hfam.length; j > i + 3; j -= 1) {
      const sub = hfam.slice(i, j);
      const qs: { x: number; y: number }[] = [];
      let ok = true;
      for (const l of sub) {
        const q = intersect(l, vl);
        if (!q) {
          ok = false;
          break;
        }
        qs.push(q);
      }
      if (!ok) continue;
      qs.sort((p, q) => p.y - q.y);
      const s = qs.map((q) => (q.x - ax0) * vx + q.y * vy);
      const fit = fit1d(s);
      if (!fit || fit.residual > FIT_MAX_RESIDUAL) continue;
      if (!best || sub.length > best.m) {
        best = { m: sub.length, q0: fit.q0, q1: fit.q1, p1: fit.p1, res: fit.residual, sub };
      }
    }
  }
  if (!best) return null;

  // c3 = A + q0·vvec，c2 = p1·A + q1·vvec（A=[ax0,0,1]）
  const c3 = [ax0 + best.q0 * vx, best.q0 * vy, 1];
  const c2 = [best.p1 * ax0 + best.q1 * vx, best.q1 * vy, best.p1];

  const alphas: number[] = [];
  for (let k = 0; k < best.sub.length; k += 1) {
    const l = best.sub[k]!;
    const wk = [k * c2[0]! + c3[0]!, k * c2[1]! + c3[1]!];
    const den = vh[0] * l.ymax - vh[1] * l.xmax;
    const num = wk[0]! * l.ymax - wk[1]! * l.xmax;
    if (Math.abs(den) > 1e-9) alphas.push(-num / den);
  }
  if (alphas.length === 0) return null;
  alphas.sort((p, q) => p - q);
  const midA = Math.floor(alphas.length / 2);
  const alpha = alphas.length % 2 === 1 ? alphas[midA]! : (alphas[midA - 1]! + alphas[midA]!) / 2;
  const c1 = [alpha * vh[0], alpha * vh[1], alpha * vh[2]];
  const hom = [c1[0]!, c2[0]!, c3[0]!, c1[1]!, c2[1]!, c3[1]!, c1[2]!, c2[2]!, c3[2]!];
  if (!hom.every((v) => Number.isFinite(v))) return null;

  // 端点校验：Hom·(1,k,1) 应落在第 k 条水平线的右端点
  let maxChk = 0;
  for (let k = 0; k < best.sub.length; k += 1) {
    const l = best.sub[k]!;
    const px = hom[0]! + hom[1]! * k + hom[2]!;
    const py = hom[3]! + hom[4]! * k + hom[5]!;
    const pz = hom[6]! + hom[7]! * k + hom[8]!;
    if (Math.abs(pz) < 1e-9) return null;
    maxChk = Math.max(maxChk, Math.hypot(px / pz - l.xmax, py / pz - l.ymax));
  }
  if (maxChk > 12 * (Math.max(w, h) / 720)) return null;

  // 非仿射强度：理想矩形四角 (0,0),(1,0),(1,m-1),(0,m-1) 的成像四边形对边比
  const mm = best.m;
  const mapIdeal = (u: number, v: number): [number, number] => {
    const px = hom[0]! * u + hom[1]! * v + hom[2]!;
    const py = hom[3]! * u + hom[4]! * v + hom[5]!;
    const pz = hom[6]! * u + hom[7]! * v + hom[8]!;
    return [px / pz, py / pz];
  };
  const q0 = mapIdeal(0, 0);
  const q1 = mapIdeal(1, 0);
  const q2 = mapIdeal(1, mm - 1);
  const q3 = mapIdeal(0, mm - 1);
  const topW = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]);
  const botW = Math.hypot(q2[0] - q3[0], q2[1] - q3[1]);
  const leftH = Math.hypot(q3[0] - q0[0], q3[1] - q0[1]);
  const rightH = Math.hypot(q2[0] - q1[0], q2[1] - q1[1]);
  if (!(topW > 0 && botW > 0 && leftH > 0 && rightH > 0)) return null;
  const strength = Math.max(Math.abs(topW / botW - 1), Math.abs(leftH / rightH - 1));
  if (!(strength >= MIN_STRENGTH)) return null;

  return { hom, m: mm, residual: best.res, strength };
}

/**
 * 对位图做透视校正。返回拉正后的新位图；未检出足够直线、已是方正图或环境不支持时返回 null。
 * 调用方负责在不再使用时 close() 返回的位图（原始 bitmap 不受影响）。
 */
export async function rectifyPerspective(bitmap: ImageBitmap): Promise<ImageBitmap | null> {
  if (typeof document === "undefined") return null;
  const bw = bitmap.width;
  const bh = bitmap.height;
  if (bw < 64 || bh < 64) return null;

  const estScale = Math.min(1, MAX_ESTIMATE_SIDE / Math.max(bw, bh));
  const w = Math.max(2, Math.round(bw * estScale));
  const h = Math.max(2, Math.round(bh * estScale));
  const work = document.createElement("canvas");
  work.width = w;
  work.height = h;
  const wctx = work.getContext("2d", { willReadFrequently: true });
  if (!wctx) return null;
  wctx.fillStyle = "#ffffff";
  wctx.fillRect(0, 0, w, h);
  wctx.drawImage(bitmap, 0, 0, w, h);
  const workData = wctx.getImageData(0, 0, w, h).data;

  const pts = inkPoints(workData, w, h);
  if (pts.length < 80) return null;
  const xs = new Float64Array(pts.length);
  const ys = new Float64Array(pts.length);
  for (let i = 0; i < pts.length; i += 1) {
    xs[i] = pts[i]!.x;
    ys[i] = pts[i]!.y;
  }
  const lines = detectLines(xs, ys, w, h);
  const est = estimateHomography(lines, w, h);
  if (!est) return null;

  // 输出映射：理想坐标 (u,v) → 勒正后的输出像素 (xo,yo)
  //   xo = xA + u·(xB-xA)，yo = yA + v·syl
  const xA = 0.135 * w;
  const xB = 0.955 * w;
  const yA = 0.19 * h;
  const yB = 0.83 * h;
  const sx = xB - xA;
  const syl = (yB - yA) / (est.m - 1);
  if (!(sx > 0 && syl > 0)) return null;
  const hom = est.hom;
  // K = Hom · Maff⁻¹，Maff = [[sx,0,xA],[0,syl,yA],[0,0,1]]
  const k = new Array<number>(9);
  for (let r = 0; r < 3; r += 1) {
    k[r * 3] = hom[r * 3]! / sx;
    k[r * 3 + 1] = hom[r * 3 + 1]! / syl;
    k[r * 3 + 2] = hom[r * 3 + 2]! - (hom[r * 3]! * xA) / sx - (hom[r * 3 + 1]! * yA) / syl;
  }

  // 源采样图（≤ MAX_OUTPUT_SIDE，避免大图逐像素读取原图）
  const outScale = Math.min(1, MAX_OUTPUT_SIDE / Math.max(bw, bh));
  const srcW = Math.max(2, Math.round(bw * outScale));
  const srcH = Math.max(2, Math.round(bh * outScale));
  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const sctx = srcCanvas.getContext("2d", { willReadFrequently: true });
  if (!sctx) return null;
  sctx.fillStyle = "#ffffff";
  sctx.fillRect(0, 0, srcW, srcH);
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = "high";
  sctx.drawImage(bitmap, 0, 0, srcW, srcH);
  const src = sctx.getImageData(0, 0, srcW, srcH).data;

  const outW = srcW;
  const outH = srcH;
  const out = new ImageData(outW, outH);
  const od = out.data;
  const wToOutX = w / outW;
  const wToOutY = h / outH;
  const outToSrcX = srcW / w;
  const outToSrcY = srcH / h;
  const k20 = k[6]!;
  const k21 = k[7]!;
  const k22 = k[8]!;
  for (let y = 0; y < outH; y += 1) {
    const yo = (y + 0.5) * wToOutY - 0.5;
    for (let x = 0; x < outW; x += 1) {
      const xo = (x + 0.5) * wToOutX - 0.5;
      const den = k20 * xo + k21 * yo + k22;
      const oOff = (y * outW + x) * 4;
      if (Math.abs(den) < 1e-9) {
        od[oOff] = 255;
        od[oOff + 1] = 255;
        od[oOff + 2] = 255;
        od[oOff + 3] = 255;
        continue;
      }
      const ox = (k[0]! * xo + k[1]! * yo + k[2]!) / den;
      const oy = (k[3]! * xo + k[4]! * yo + k[5]!) / den;
      const sxf = (ox + 0.5) * outToSrcX - 0.5;
      const syf = (oy + 0.5) * outToSrcY - 0.5;
      const x0 = Math.floor(sxf);
      const y0 = Math.floor(syf);
      if (x0 < 0 || x0 >= srcW - 1 || y0 < 0 || y0 >= srcH - 1) {
        od[oOff] = 255;
        od[oOff + 1] = 255;
        od[oOff + 2] = 255;
        od[oOff + 3] = 255;
        continue;
      }
      const tx = sxf - x0;
      const ty = syf - y0;
      const i00 = (y0 * srcW + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + srcW * 4;
      const i11 = i01 + 4;
      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;
      od[oOff] = src[i00]! * w00 + src[i10]! * w10 + src[i01]! * w01 + src[i11]! * w11;
      od[oOff + 1] =
        src[i00 + 1]! * w00 + src[i10 + 1]! * w10 + src[i01 + 1]! * w01 + src[i11 + 1]! * w11;
      od[oOff + 2] =
        src[i00 + 2]! * w00 + src[i10 + 2]! * w10 + src[i01 + 2]! * w01 + src[i11 + 2]! * w11;
      od[oOff + 3] = 255;
    }
  }
  const outCanvas = document.createElement("canvas");
  outCanvas.width = outW;
  outCanvas.height = outH;
  const octx = outCanvas.getContext("2d");
  if (!octx) return null;
  octx.putImageData(out, 0, 0);
  return createImageBitmap(outCanvas);
}

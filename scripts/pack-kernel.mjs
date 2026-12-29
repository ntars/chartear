#!/usr/bin/env node
/**
 * 内核发布打包：把 packages/* 的 8 个 @chartear/* 包编成 ESM JS + d.ts，
 * 生成可独立安装的 npm tarball（dist-npm/*.tgz）。
 *
 * 为什么单独写脚本：源码包 main/exports 指向 .ts（workspace 内由 Vite/Vitest 直接消费），
 * 第三方 `npm install` 拿到 .ts 无法在 Node 里直接 import；这里在暂存目录改写
 * package.json 指向 dist，且 workspace:* 依赖替换为 1.0.0，不改动仓库内的包配置。
 */
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(ROOT, "build", "kernel-pack");
const OUT = join(ROOT, "dist-npm");

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: "utf8", ...opts });
  if (r.status !== 0) {
    process.stderr.write(r.stdout ?? "");
    process.stderr.write(r.stderr ?? "");
    throw new Error(`${cmd} ${args.join(" ")} failed (${r.status})`);
  }
  return r.stdout ?? "";
}

/** 给相对导入补 .js 扩展名：TS 的 bundler 解析不要求扩展名，Node ESM 要求。 */
function addJsExtensions(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      addJsExtensions(full);
      continue;
    }
    if (!/\.(js|d\.ts)$/.test(entry.name)) continue;
    const before = readFileSync(full, "utf8");
    const fix = (spec) => (/\.(js|mjs|cjs|json|css)$/.test(spec) ? spec : `${spec}.js`);
    const after = before
      .replace(
        /(\bfrom\s*)(["'])(\.\.?\/[^"']+)\2/g,
        (m, pre, q, spec) => `${pre}${q}${fix(spec)}${q}`,
      )
      .replace(
        /(\bimport\s*)(["'])(\.\.?\/[^"']+)\2/g,
        (m, pre, q, spec) => `${pre}${q}${fix(spec)}${q}`,
      )
      .replace(
        /(\bimport\s*\(\s*)(["'])(\.\.?\/[^"']+)\2/g,
        (m, pre, q, spec) => `${pre}${q}${fix(spec)}${q}`,
      );
    if (after !== before) writeFileSync(full, after);
  }
}

rmSync(BUILD, { recursive: true, force: true });
rmSync(OUT, { recursive: true, force: true });
mkdirSync(BUILD, { recursive: true });
mkdirSync(OUT, { recursive: true });

const names = readdirSync(join(ROOT, "packages"), { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(ROOT, "packages", d.name, "package.json")))
  .map((d) => d.name)
  .sort()
  // 先编 @chartear/ir：其它包以它的 dist/index.d.ts 作为类型来源，避免把上游 src 拉进 rootDir
  .sort((a, b) => (a === "ir" ? -1 : b === "ir" ? 1 : 0));

const tarballs = [];
for (const dir of names) {
  const pkgDir = join(ROOT, "packages", dir);
  const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
  if (!pkg.name?.startsWith("@chartear/")) throw new Error(`unexpected package ${pkg.name}`);
  const pkgBuild = join(BUILD, "build", dir);
  mkdirSync(pkgBuild, { recursive: true });
  const distDir = join(pkgDir, "dist");
  rmSync(distDir, { recursive: true, force: true });

  const wsDeps = Object.keys(pkg.dependencies ?? {}).filter((d) =>
    String(pkg.dependencies[d]).startsWith("workspace:"),
  );
  const paths = Object.fromEntries(
    wsDeps.map((d) => [
      d,
      [
        relative(
          pkgBuild,
          join(ROOT, "packages", d.replace("@chartear/", ""), "dist", "index.d.ts"),
        ),
      ],
    ]),
  );
  const tsconfig = {
    extends: relative(pkgBuild, join(ROOT, "tsconfig.base.json")),
    compilerOptions: {
      noEmit: false,
      declaration: true,
      outDir: relative(pkgBuild, distDir),
      rootDir: relative(pkgBuild, join(pkgDir, "src")),
      module: "ESNext",
      moduleResolution: "bundler",
      types: ["node"],
      paths,
    },
    include: [relative(pkgBuild, join(pkgDir, "src")) + "/**/*.ts"],
  };
  const tsconfigPath = join(pkgBuild, "tsconfig.json");
  writeFileSync(tsconfigPath, JSON.stringify(tsconfig, null, 2));
  run("pnpm", ["exec", "tsc", "-p", tsconfigPath]);
  if (!existsSync(join(distDir, "index.js"))) throw new Error(`${pkg.name}: dist/index.js missing`);
  addJsExtensions(distDir);

  const staged = join(BUILD, "stage", dir);
  mkdirSync(staged, { recursive: true });
  cpSync(distDir, join(staged, "dist"), { recursive: true });
  const deps = Object.fromEntries(
    Object.entries(pkg.dependencies ?? {}).map(([dep, ver]) => [
      dep,
      String(ver).startsWith("workspace:") ? pkg.version : ver,
    ]),
  );
  writeFileSync(
    join(staged, "package.json"),
    JSON.stringify(
      {
        name: pkg.name,
        version: pkg.version,
        description: pkg.description,
        license: pkg.license ?? "MIT",
        type: "module",
        main: "./dist/index.js",
        types: "./dist/index.d.ts",
        exports: {
          ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
        },
        files: ["dist"],
        dependencies: deps,
      },
      null,
      2,
    ) + "\n",
  );
  const packed = run("npm", ["pack", "--pack-destination", OUT, "--silent"], {
    cwd: staged,
  }).trim();
  tarballs.push(packed.split("\n").pop());
  process.stdout.write(`✓ ${pkg.name}@${pkg.version} → ${tarballs[tarballs.length - 1]}\n`);
}
process.stdout.write(`\n${tarballs.length} 个 tarball 在 dist-npm/\n`);

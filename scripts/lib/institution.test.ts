import { describe, expect, it } from "vitest";
import {
  MANIFEST_FILE,
  SHA256SUMS_FILE,
  buildInstitutionReadme,
  buildManifest,
  buildSha256Sums,
  digestFile,
  parseManifest,
  parseSha256Sums,
  sha256Hex,
  verifyInstitutionPackage,
  type BuildManifestOptions,
  type InstitutionModelsInfo,
  type PackageFile,
} from "./institution";

const encoder = new TextEncoder();

const models: InstitutionModelsInfo = {
  tier0Ocr: {
    engine: "Tesseract.js 7.0.0",
    bundled: true,
    languageModels: { eng: "4.0.0_fast", chi_sim: "4.0.0_fast" },
    files: ["ocr/worker.min.js"],
    note: "随包提供",
  },
  tier1Vlm: {
    bundled: false,
    optional: true,
    model: "SmolVLM-500M-Instruct（q4）",
    defaultHost: "https://hf-mirror.com/",
    fallback: "断网静默回退 Tier 0",
    note: "仅补缺参考",
  },
};

function baseOptions(files: readonly PackageFile[]): BuildManifestOptions {
  return {
    version: "1.0.0",
    builtAt: "2027-01-01T00:00:00.000Z",
    files,
    kernel: {
      chartIrSchema: "0.1",
      runtime: "静态单文件",
      tier0: "几何 + OCR + 核验 + 播报",
      tier1: "可选 VLM",
    },
    models,
    privacy: ["图片不出设备"],
    usage: ["通过 HTTP 打开"],
    limits: ["不是人工读屏走查"],
  };
}

function fixture() {
  const payloadFiles: PackageFile[] = [
    { path: "chartear.html", data: encoder.encode("<html>chartear</html>") },
    { path: "README.txt", data: encoder.encode("机构说明") },
    { path: "ocr/worker.min.js", data: encoder.encode("worker") },
    { path: "ocr/tessdata/eng.traineddata.gz", data: new Uint8Array([0x1f, 0x8b, 1]) },
    { path: "ocr/tessdata/chi_sim.traineddata.gz", data: new Uint8Array([0x1f, 0x8b, 2]) },
    { path: "samples/bar.svg", data: encoder.encode("<svg/>") },
  ];
  const manifest = buildManifest(baseOptions(payloadFiles));
  const manifestBytes = encoder.encode(`${JSON.stringify(manifest, null, 2)}\n`);
  const sumsText = buildSha256Sums([...manifest.files, digestFile(MANIFEST_FILE, manifestBytes)]);
  const files: PackageFile[] = [
    ...payloadFiles,
    { path: MANIFEST_FILE, data: manifestBytes },
    { path: SHA256SUMS_FILE, data: encoder.encode(sumsText) },
  ];
  return { files, manifest, payloadFiles, manifestBytes, sumsText };
}

describe("机构离线包清单与校验", () => {
  it("sha256Hex 与已知向量一致", () => {
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("buildManifest 按路径排序记录大小与 SHA-256，并排除保留文件", () => {
    const { manifest, payloadFiles } = fixture();
    expect(manifest.schema).toBe("chartear.institution.manifest/v1");
    expect(manifest.version).toBe("1.0.0");
    expect(manifest.entry).toBe("chartear.html");
    expect(manifest.fileCount).toBe(payloadFiles.length);
    expect(manifest.totalBytes).toBe(payloadFiles.reduce((sum, file) => sum + file.data.length, 0));
    const paths = manifest.files.map((file) => file.path);
    expect(paths).toEqual([...paths].sort());
    expect(paths).not.toContain(MANIFEST_FILE);
    expect(paths).not.toContain(SHA256SUMS_FILE);
    const html = manifest.files.find((file) => file.path === "chartear.html");
    expect(html?.size).toBe(encoder.encode("<html>chartear</html>").length);
    expect(html?.sha256).toBe(sha256Hex("<html>chartear</html>"));

    expect(() =>
      buildManifest(
        baseOptions([...payloadFiles, { path: MANIFEST_FILE, data: new Uint8Array() }]),
      ),
    ).toThrow(/保留名/);
    expect(() =>
      buildManifest(
        baseOptions([...payloadFiles, { path: "../evil.txt", data: new Uint8Array() }]),
      ),
    ).toThrow(/非法路径/);
    expect(() =>
      buildManifest(
        baseOptions([...payloadFiles, { path: "chartear.html", data: new Uint8Array() }]),
      ),
    ).toThrow(/重复/);
    expect(() => buildManifest({ ...baseOptions(payloadFiles), version: " " })).toThrow(/版本号/);
    expect(() => buildManifest({ ...baseOptions(payloadFiles), builtAt: "not-a-date" })).toThrow(
      /builtAt/,
    );
  });

  it("SHA256SUMS 生成与解析往返一致，并拒绝格式错误/重复/自身", () => {
    const { manifest, manifestBytes, sumsText } = fixture();
    const lines = sumsText.trimEnd().split("\n");
    expect(lines).toHaveLength(manifest.files.length + 1);
    for (const line of lines) expect(line).toMatch(/^[0-9a-f]{64} {2}\S/);
    expect(sumsText).toContain(
      `${digestFile(MANIFEST_FILE, manifestBytes).sha256}  ${MANIFEST_FILE}`,
    );
    expect(sumsText).not.toContain(`  ${SHA256SUMS_FILE}`);
    const parsed = parseSha256Sums(sumsText);
    expect(parsed.errors).toEqual([]);
    expect(parsed.entries).toHaveLength(manifest.files.length + 1);

    expect(parseSha256Sums("deadbeef  chartear.html\n").errors[0]).toMatch(/格式无效/);
    expect(parseSha256Sums(`${"0".repeat(64)}  x\n${"0".repeat(64)}  x\n`).errors).toContain(
      "SHA256SUMS 路径重复：x",
    );
    expect(parseSha256Sums(`${"0".repeat(64)}  ${SHA256SUMS_FILE}\n`).errors).toContain(
      "SHA256SUMS 不应列出自身",
    );
    expect(parseSha256Sums("").errors).toContain("SHA256SUMS 为空");
    expect(parseSha256Sums(`${"0".repeat(64)}  ../x\n`).errors[0]).toMatch(/路径非法/);
  });

  it("verifyInstitutionPackage 通过完整包，并检出篡改/缺失/多余/版本不一致", () => {
    const { files, manifest } = fixture();
    const ok = verifyInstitutionPackage({ files, packageVersion: "1.0.0" });
    expect(ok.errors).toEqual([]);
    expect(ok.manifest?.version).toBe("1.0.0");

    const tampered = files.map((file) =>
      file.path === "chartear.html"
        ? { ...file, data: encoder.encode("<html>tampered-longer</html>") }
        : file,
    );
    const tamperedResult = verifyInstitutionPackage({
      files: tampered,
      packageVersion: "1.0.0",
    });
    expect(tamperedResult.errors.join("\n")).toMatch(/文件大小不一致：chartear\.html/);
    expect(tamperedResult.errors.join("\n")).toMatch(/文件 SHA-256 不一致：chartear\.html/);

    const missing = files.filter((file) => file.path !== "samples/bar.svg");
    expect(
      verifyInstitutionPackage({ files: missing, packageVersion: "1.0.0" }).errors.join("\n"),
    ).toMatch(/manifest 列出的文件缺失：samples\/bar\.svg/);

    const extra = [...files, { path: "extra.txt", data: encoder.encode("extra") }];
    expect(
      verifyInstitutionPackage({ files: extra, packageVersion: "1.0.0" }).errors.join("\n"),
    ).toMatch(/manifest 未列出文件：extra\.txt/);

    expect(verifyInstitutionPackage({ files, packageVersion: "2.0.0" }).errors.join("\n")).toMatch(
      /与 package\.json 版本/,
    );

    const badSums = files.map((file) =>
      file.path === SHA256SUMS_FILE ? { ...file, data: encoder.encode("bad\n") } : file,
    );
    expect(
      verifyInstitutionPackage({ files: badSums, packageVersion: "1.0.0" }).errors.join("\n"),
    ).toMatch(/SHA256SUMS/);

    expect(manifest.files.some((file) => file.path === "README.txt")).toBe(true);
  });

  it("parseManifest 拒绝错误 schema、非法路径与缺失元数据", () => {
    const { manifestBytes } = fixture();
    const manifestText = new TextDecoder().decode(manifestBytes);
    const parsed = parseManifest(manifestText);
    expect(parsed.errors).toEqual([]);
    expect(parsed.manifest?.fileCount).toBe(6);

    expect(parseManifest("{").errors[0]).toMatch(/不是有效 JSON/);
    const wrongSchema = JSON.parse(manifestText) as Record<string, unknown>;
    wrongSchema.schema = "other";
    expect(parseManifest(JSON.stringify(wrongSchema)).errors).toContain(
      "manifest.schema 应为 chartear.institution.manifest/v1",
    );
    const badFile = JSON.parse(manifestText) as {
      files: { path: string; size: number; sha256: string }[];
    };
    badFile.files[0]!.path = "../evil";
    expect(parseManifest(JSON.stringify(badFile)).errors.join("\n")).toMatch(/路径非法/);
    const noLimits = JSON.parse(manifestText) as Record<string, unknown>;
    noLimits.limits = [];
    expect(parseManifest(JSON.stringify(noLimits)).errors).toContain("manifest.limits 不能为空");
  });

  it("机构 README 如实写明离线限制、Tier 1 静默回退与人工走查边界", () => {
    const readme = buildInstitutionReadme({
      version: "1.0.0",
      builtAt: "2027-01-01T00:00:00.000Z",
      chiSimModel: "4.0.0_fast",
    });
    expect(readme).toContain("版本 1.0.0");
    expect(readme).toContain("不要直接双击");
    expect(readme).toContain("file://");
    expect(readme).toContain("静默回退 Tier 0");
    expect(readme).toContain("VoiceOver / TalkBack");
    expect(readme).toContain("自动化检查");
    expect(readme).toContain("图片不出设备");
    expect(readme).toContain("无账号、无服务器、无 API Key");
    expect(readme).toContain("shasum -a 256 -c SHA256SUMS");
    expect(readme).toContain("Get-FileHash");
    expect(readme).toContain("不宣称未验证能力");
    expect(readme).toContain("当前 chi_sim 模型 4.0.0_fast");
  });
});

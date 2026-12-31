import { describe, expect, it } from "vitest";
import { buildZip, crc32, readZip } from "./zip";

describe("buildZip", () => {
  it("crc32 与标准向量一致", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("写出可解析的存储型 zip：文件内容、名称与中央目录一致", () => {
    const encoder = new TextEncoder();
    const zip = buildZip([
      { name: "chartear.html", data: encoder.encode("<html>hi</html>") },
      { name: "ocr/tessdata/eng.traineddata.gz", data: new Uint8Array([0x1f, 0x8b, 1, 2, 3]) },
    ]);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    const eocd = zip.length - 22;
    expect(view.getUint32(eocd, true)).toBe(0x06054b50);
    expect(view.getUint16(eocd + 10, true)).toBe(2);
    const central = view.getUint32(eocd + 16, true);
    expect(view.getUint32(central, true)).toBe(0x02014b50);
    // 第一项本地头后紧跟 UTF-8 文件名与数据
    const nameLen = view.getUint16(26, true);
    expect(new TextDecoder().decode(zip.slice(30, 30 + nameLen))).toBe("chartear.html");
    const size = view.getUint32(18, true);
    const data = zip.slice(30 + nameLen, 30 + nameLen + size);
    expect(new TextDecoder().decode(data)).toBe("<html>hi</html>");
    expect(view.getUint32(14, true)).toBe(crc32(data));
  });

  it("readZip 往返读取存储型 zip，内容/名称逐字节一致", () => {
    const encoder = new TextEncoder();
    const entries = [
      { name: "README.txt", data: encoder.encode("说明") },
      { name: "chartear.html", data: encoder.encode("<html>hi</html>") },
      { name: "ocr/tessdata/chi_sim.traineddata.gz", data: new Uint8Array([0x1f, 0x8b, 1, 2]) },
    ];
    const parsed = readZip(buildZip(entries));
    expect(parsed.map((entry) => entry.name)).toEqual(entries.map((entry) => entry.name));
    for (let index = 0; index < entries.length; index += 1) {
      expect(parsed[index]!.data).toEqual(entries[index]!.data);
    }
  });

  it("readZip 拒绝数据被篡改、截断或不支持的压缩方式", () => {
    const encoder = new TextEncoder();
    const zip = buildZip([{ name: "a.txt", data: encoder.encode("hello") }]);
    const dataStart = 30 + encoder.encode("a.txt").length;
    const tampered = zip.slice();
    tampered[dataStart] = 0x68 ^ 0xff;
    expect(() => readZip(tampered)).toThrow(/CRC 不一致/);
    expect(() => readZip(zip.slice(0, zip.length - 1))).toThrow(/EOCD/);

    // 把中央目录与本地头的压缩方式改为 deflate(8)，应明确拒绝
    const deflated = zip.slice();
    const view = new DataView(deflated.buffer, deflated.byteOffset, deflated.byteLength);
    view.setUint16(8, 8, true);
    const centralOffset = view.getUint32(zip.length - 22 + 16, true);
    view.setUint16(centralOffset + 10, 8, true);
    expect(() => readZip(deflated)).toThrow(/压缩方式/);
  });
});

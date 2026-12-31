/** 极简 ZIP（仅存储，不压缩）：用于把离线包打成单文件 zip，不引入额外依赖。 */

export interface ZipEntry {
  /** 归档内路径，使用 `/` 分隔。 */
  name: string;
  data: Uint8Array;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc = (CRC_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8)) >>> 0;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** 固定 DOS 时间（1980-01-01 00:00），保证同一输入产出字节一致。 */
const DOS_TIME = 0;
const DOS_DATE = 0x21;

export function buildZip(entries: readonly ZipEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const data = entry.data;
    const crc = crc32(data);

    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 文件名
    lv.setUint16(8, 0, true); // store
    lv.setUint16(10, DOS_TIME, true);
    lv.setUint16(12, DOS_DATE, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);
    chunks.push(local, data);

    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, DOS_TIME, true);
    cv.setUint16(14, DOS_DATE, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint16(30, 0, true); // extra
    cv.setUint16(32, 0, true); // comment
    cv.setUint16(34, 0, true); // disk
    cv.setUint16(36, 0, true); // internal attrs
    cv.setUint32(38, 0, true); // external attrs
    cv.setUint32(42, offset, true);
    cen.set(name, 46);
    central.push(cen);

    offset += local.length + data.length;
  }

  const centralSize = central.reduce((sum, item) => sum + item.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const chunk of [...chunks, ...central, eocd]) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

export interface ReadZipEntry {
  name: string;
  data: Uint8Array;
}

/**
 * 解析存储型 ZIP（与 buildZip 对应）：按中央目录逐项读取，校验本地头、大小与 CRC-32。
 * 不支持的压缩方式（deflate 等）会直接抛错，避免把不一致的 zip 当成通过。
 */
export function readZip(zip: Uint8Array): ReadZipEntry[] {
  const view = new DataView(zip.buffer as ArrayBuffer, zip.byteOffset, zip.byteLength);
  let eocd = -1;
  const minEocd = Math.max(0, zip.length - 22 - 0xffff);
  for (let i = zip.length - 22; i >= minEocd; i -= 1) {
    if (view.getUint32(i, true) !== 0x06054b50) continue;
    const commentLen = view.getUint16(i + 20, true);
    if (i + 22 + commentLen === zip.length) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("zip 缺少有效的 EOCD 结束记录");

  const totalEntries = view.getUint16(eocd + 10, true);
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  if (centralOffset + centralSize > eocd) throw new Error("zip 中央目录越界");

  const decoder = new TextDecoder();
  const entries: ReadZipEntry[] = [];
  const seen = new Set<string>();
  let pos = centralOffset;
  for (let index = 0; index < totalEntries; index += 1) {
    if (pos + 46 > eocd || view.getUint32(pos, true) !== 0x02014b50) {
      throw new Error(`zip 中央目录第 ${index + 1} 项损坏`);
    }
    const method = view.getUint16(pos + 10, true);
    if (method !== 0) throw new Error(`zip 第 ${index + 1} 项使用了不支持的压缩方式：${method}`);
    const crc = view.getUint32(pos + 16, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const uncompressedSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const nameStart = pos + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd + extraLen + commentLen > eocd) throw new Error("zip 中央目录条目越界");
    const name = decoder.decode(zip.slice(nameStart, nameEnd));
    if (!name || seen.has(name)) throw new Error(`zip 条目名非法或重复：${name}`);
    if (compressedSize !== uncompressedSize) {
      throw new Error(`zip 条目大小不一致：${name}`);
    }

    if (localOffset + 30 > zip.length || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error(`zip 本地文件头损坏：${name}`);
    }
    const localMethod = view.getUint16(localOffset + 8, true);
    if (localMethod !== 0) throw new Error(`zip 本地文件头压缩方式不支持：${name}`);
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const localNameStart = localOffset + 30;
    const localNameEnd = localNameStart + localNameLen;
    if (localNameEnd > zip.length) throw new Error(`zip 本地文件头名称越界：${name}`);
    const localName = decoder.decode(zip.slice(localNameStart, localNameEnd));
    if (localName !== name) throw new Error(`zip 本地文件名与中央目录不一致：${name}`);

    const dataStart = localNameEnd + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zip.length) throw new Error(`zip 条目数据越界：${name}`);
    const data = zip.slice(dataStart, dataEnd);
    if (crc32(data) !== crc) throw new Error(`zip 条目 CRC 不一致：${name}`);
    const localCrc = view.getUint32(localOffset + 14, true);
    if (localCrc !== crc) throw new Error(`zip 本地 CRC 与中央目录不一致：${name}`);

    entries.push({ name, data });
    seen.add(name);
    pos = nameEnd + extraLen + commentLen;
  }
  if (pos !== centralOffset + centralSize) throw new Error("zip 中央目录长度不一致");
  return entries;
}

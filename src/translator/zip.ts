import { fail } from './errors';

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

function u16(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function u32(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

function findEocd(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const min = Math.max(0, bytes.length - 22 - 65535);
  for (let i = bytes.length - 22; i >= min; i--) {
    if (u32(view, i) === EOCD) return i;
  }
  return -1;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    fail('This browser cannot unpack compressed MusicXML.');
  }
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

async function readEntry(
  bytes: Uint8Array,
  localOffset: number,
  method: number,
  compressedSize: number,
): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (u32(view, localOffset) !== LOCAL) fail('Compressed MusicXML archive is unreadable.');
  const nameLen = u16(view, localOffset + 26);
  const extraLen = u16(view, localOffset + 28);
  const dataStart = localOffset + 30 + nameLen + extraLen;
  const slice = bytes.subarray(dataStart, dataStart + compressedSize);
  if (method === 0) return slice;
  if (method === 8) {
    try {
      return await inflateRaw(slice);
    } catch {
      fail('Compressed MusicXML archive is unreadable.');
    }
  }
  fail('Compressed MusicXML uses an unsupported ZIP compression method.');
}

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

/** Read a ZIP archive (stored or deflated entries) without a third-party library. */
export async function readZip(bytes: Uint8Array): Promise<ZipEntry[]> {
  if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    fail('Compressed MusicXML archive is unreadable.');
  }
  const eocd = findEocd(bytes);
  if (eocd < 0) fail('Compressed MusicXML archive is unreadable.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = u16(view, eocd + 10);
  let offset = u32(view, eocd + 16);
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (offset + 46 > bytes.length || u32(view, offset) !== CENTRAL) {
      fail('Compressed MusicXML archive is unreadable.');
    }
    const method = u16(view, offset + 10);
    const compressedSize = u32(view, offset + 20);
    const nameLen = u16(view, offset + 28);
    const extraLen = u16(view, offset + 30);
    const commentLen = u16(view, offset + 32);
    const localOffset = u32(view, offset + 42);
    const nameBytes = bytes.subarray(offset + 46, offset + 46 + nameLen);
    const name = new TextDecoder().decode(nameBytes);
    const data = await readEntry(bytes, localOffset, method, compressedSize);
    entries.push({ name, data });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function decodeUtf8(data: Uint8Array): string {
  return new TextDecoder('utf-8').decode(data);
}

/** Unpack a .mxl container and return the root MusicXML document. */
export async function unpackMxl(bytes: Uint8Array): Promise<string> {
  const entries = await readZip(bytes);
  const container = entries.find((entry) => entry.name.replace(/\\/g, '/').endsWith('META-INF/container.xml'));
  if (container) {
    try {
      const xml = decodeUtf8(container.data);
      const match = /full-path\s*=\s*["']([^"']+)["']/.exec(xml);
      const path = match?.[1];
      if (path) {
        const root = entries.find((entry) => entry.name.replace(/\\/g, '/') === path);
        if (root) return decodeUtf8(root.data);
      }
    } catch {
      fail('Compressed MusicXML archive is unreadable.');
    }
  }
  const xml = entries.find((entry) => {
    const name = entry.name.toLowerCase();
    return name.endsWith('.xml') && !name.includes('container') && !name.endsWith('.xml.sig');
  });
  if (!xml) fail('Compressed MusicXML archive has no score.');
  return decodeUtf8(xml.data);
}

/** Build a stored (uncompressed) ZIP. Used by tests and example packaging. */
export function writeStoredZip(files: { name: string; data: Uint8Array | string }[]): Uint8Array {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = typeof file.data === 'string' ? encoder.encode(file.data) : file.data;
    const local = new Uint8Array(30 + name.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, LOCAL, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(data, 30 + name.length);
    locals.push(local);

    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, CENTRAL, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, EOCD, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22);
  let cursor = 0;
  for (const part of locals) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centrals) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);
  return out;
}

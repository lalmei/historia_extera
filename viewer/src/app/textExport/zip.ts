import type { TextFile } from './markdown.ts';

/** The checksum a ZIP keeps of each file. */
const TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

export function crc32(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) value = TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

// The oldest date the format has. A real one would make two exports of the same world differ.
const DATE = (1 << 5) | 1;
/** Names are in UTF-8. */
const FLAGS = 0x0800;

/** A ZIP that keeps its files as they are. Text files of this size do not need more, and no library is needed. */
export function zipOf(files: readonly TextFile[]): Uint8Array<ArrayBuffer> {
  if (files.length > 0xfffe) throw new Error('too many files for one ZIP');
  const encoder = new TextEncoder();
  const entries = files.map(({ path, text }) => {
    const data = encoder.encode(text);
    return { name: encoder.encode(path), data, crc: crc32(data), at: 0 };
  });
  const directory = entries.reduce((sum, { name }) => sum + 46 + name.length, 0);
  const contents = entries.reduce((sum, { name, data }) => sum + 30 + name.length + data.length, 0);
  const out = new Uint8Array(contents + directory + 22);
  const view = new DataView(out.buffer);
  let at = 0;
  const u16 = (value: number) => { view.setUint16(at, value, true); at += 2; };
  const u32 = (value: number) => { view.setUint32(at, value, true); at += 4; };
  const bytes = (value: Uint8Array) => { out.set(value, at); at += value.length; };
  // Version needed, flags, method 0 (stored), time, date, checksum, both sizes, length of the name, no extra field.
  const common = ({ name, data, crc }: (typeof entries)[number]) => {
    u16(20); u16(FLAGS); u16(0); u16(0); u16(DATE); u32(crc); u32(data.length); u32(data.length); u16(name.length); u16(0);
  };

  for (const entry of entries) {
    entry.at = at;
    u32(0x04034b50); common(entry); bytes(entry.name); bytes(entry.data);
  }
  for (const entry of entries) {
    u32(0x02014b50); u16(20); common(entry);
    // No comment, first disk, no attributes, and where the file starts.
    u16(0); u16(0); u16(0); u32(0); u32(entry.at); bytes(entry.name);
  }
  u32(0x06054b50); u16(0); u16(0); u16(entries.length); u16(entries.length); u32(directory); u32(contents); u16(0);
  return out;
}

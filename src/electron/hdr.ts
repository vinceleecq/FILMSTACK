import { open, type FileHandle } from 'node:fs/promises';

const isHdrTransfer = (transfer: number) => transfer === 16 || transfer === 18; // PQ or HLG (ITU-T H.273)

async function readAt(file: FileHandle, length: number, offset: number) {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await file.read(buffer, 0, length, offset);
  return buffer.subarray(0, bytesRead);
}

async function pngHdr(file: FileHandle) {
  let offset = 8; // PNG signature
  for (let index = 0; index < 512; index++) {
    const header = await readAt(file, 8, offset);
    if (header.length !== 8) return false;
    const length = header.readUInt32BE(0);
    const type = header.toString('ascii', 4, 8);
    if (type === 'IDAT' || type === 'IEND') return false;
    if (type === 'cICP' && length === 4) {
      const color = await readAt(file, 4, offset + 8);
      return color.length === 4 && color[2] === 0 && isHdrTransfer(color[1]);
    }
    offset += length + 12; // length, type and CRC
  }
  return false;
}

interface Box {
  type: string;
  body: Buffer;
}

function* boxes(buffer: Buffer): Generator<Box> {
  for (let offset = 0; offset + 8 <= buffer.length;) {
    const header = buffer.subarray(offset, offset + 16);
    const { length, headerSize } = boxLength(header, buffer.length - offset);
    if (length < headerSize || length > buffer.length - offset) return;
    yield { type: header.toString('ascii', 4, 8), body: buffer.subarray(offset + headerSize, offset + length) };
    offset += length;
  }
}

function boxLength(header: Buffer, available: number) {
  const size = header.readUInt32BE(0);
  if (size === 1) return { length: header.length < 16 ? 0 : Number(header.readBigUInt64BE(8)), headerSize: 16 };
  return { length: size || available, headerSize: 8 };
}

function avifMetaHdr(meta: Buffer) {
  // Only color properties associated with the primary image count. An auxiliary image can have different colorimetry.
  const items = [...boxes(meta.subarray(4))];
  const primary = items.find(box => box.type === 'pitm')?.body;
  const properties = items.find(box => box.type === 'iprp')?.body;
  if (!primary || primary.length < 6 || !properties) return false;
  const primaryIdSize = primary[0] === 0 ? 2 : 4;
  if (primary.length < 4 + primaryIdSize) return false;
  const primaryId = primary.readUIntBE(4, primaryIdSize);
  const propertyBoxes = [...boxes(properties)];
  const container = propertyBoxes.find(box => box.type === 'ipco');
  if (!container) return false;
  const hdrProperties = new Set<number>();
  let position = 0;
  for (const property of boxes(container.body)) {
    position++;
    if (property.type === 'colr' && property.body.length >= 11 &&
        property.body.toString('ascii', 0, 4) === 'nclx' && isHdrTransfer(property.body.readUInt16BE(6))) {
      hdrProperties.add(position);
    }
  }
  if (!hdrProperties.size) return false;

  for (const box of propertyBoxes.filter(item => item.type === 'ipma')) {
    const data = box.body;
    if (data.length < 8) continue;
    const idSize = data[0] === 0 ? 2 : 4;
    const associationSize = (data[3] & 1) ? 2 : 1;
    const mask = associationSize === 2 ? 0x7fff : 0x7f;
    const count = data.readUInt32BE(4);
    let offset = 8;
    for (let item = 0; item < count && offset + idSize + 1 <= data.length; item++) {
      const id = data.readUIntBE(offset, idSize);
      const associations = data[offset + idSize];
      offset += idSize + 1;
      const end = offset + associations * associationSize;
      if (end > data.length) break;
      if (id === primaryId) {
        for (; offset < end; offset += associationSize) {
          if (hdrProperties.has(data.readUIntBE(offset, associationSize) & mask)) return true;
        }
      }
      offset = end;
    }
  }
  return false;
}

async function avifHdr(file: FileHandle) {
  const { size } = await file.stat();
  for (let offset = 0; offset + 8 <= size;) {
    const header = await readAt(file, 16, offset);
    if (header.length < 8) return false;
    const { length, headerSize } = boxLength(header, size - offset);
    if (length < headerSize || length > size - offset) return false;
    if (header.toString('ascii', 4, 8) === 'meta') {
      if (length > 16 * 1024 * 1024) return false;
      return avifMetaHdr(await readAt(file, length - headerSize, offset + headerSize));
    }
    offset += length;
  }
  return false;
}

export async function hasHdrColor(source: string, format: 'png' | 'avif') {
  try {
    const file = await open(source, 'r');
    try {
      return await (format === 'png' ? pngHdr(file) : avifHdr(file));
    } finally {
      await file.close();
    }
  } catch {
    return false;
  }
}

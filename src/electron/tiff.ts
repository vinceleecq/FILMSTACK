import { mkdtemp, open, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import sharp, { type Metadata } from 'sharp';

export const photoPixelLimit = 160_000_000;

export function losslessTiffDepth(info: Metadata) {
  if (info.format !== 'tiff') return undefined;
  if (info.depth === 'ushort' && (info.space === 'rgb16' || info.space === 'grey16')) return 16;
  if (info.depth === 'uchar' && (info.space === 'srgb' || info.space === 'b-w')) return 8;
  return 'unsupported';
}

// One full-resolution TIFF decode at a time. The PNG is only a transport to the viewer.
let tiffQueue = Promise.resolve();

export function readLosslessTiff(source: string, signal: AbortSignal) {
  const job = tiffQueue.then(() => renderTiff(source, signal));
  tiffQueue = job.then(() => {}, () => {});
  return job;
}

async function renderTiff(source: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const input = sharp(source, { limitInputPixels: photoPixelLimit, ignoreIcc: true });
  const info = await input.metadata();
  const bitDepth = losslessTiffDepth(info);
  if (bitDepth !== 8 && bitDepth !== 16) return null;
  signal.throwIfAborted();

  const directory = await mkdtemp(path.join(tmpdir(), 'filmstack-tiff-'));
  const file = path.join(directory, 'image.png');
  const cleanup = async () => {
    await unlink(file).catch(() => {});
    await rmdir(directory).catch(() => {});
  };
  try {
    await input.autoOrient().toColourspace(info.space).keepIccProfile()
      .png({ compressionLevel: 1, adaptiveFiltering: true }).toFile(file);
    signal.throwIfAborted();
    const handle = await open(file, 'r');
    const stream = handle.createReadStream({ signal });
    stream.once('close', () => { void cleanup(); });
    // Electron's Response accepts the Node web stream at runtime.
    return Readable.toWeb(stream, {
      strategy: { highWaterMark: stream.readableHighWaterMark, size: (chunk: Uint8Array) => chunk.byteLength },
    }) as unknown as ReadableStream<Uint8Array>;
  } catch (error) {
    await cleanup();
    throw error;
  }
}

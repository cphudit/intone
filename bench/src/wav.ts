import { readFileSync, writeFileSync } from 'node:fs';

/** Write mono 16-bit PCM. Samples are clipped to [-1, 1]. */
export function writeWav(path: string, samples: Float64Array, sampleRate: number): void {
  const bytes = samples.length * 2;
  const buffer = Buffer.alloc(44 + bytes);
  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + bytes, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(bytes, 40);
  for (let i = 0; i < samples.length; i++) {
    const clipped = Math.max(-1, Math.min(1, samples[i]!));
    buffer.writeInt16LE(Math.round(clipped * 32767), 44 + 2 * i);
  }
  writeFileSync(path, buffer);
}

export interface WavData {
  samples: Float32Array;
  sampleRate: number;
}

/** Read 16/24/32-bit PCM or 32-bit float WAV; multi-channel files are averaged to mono. */
export function readWav(path: string): WavData {
  const buffer = readFileSync(path);
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`${path}: not a RIFF/WAVE file`);
  }
  let format = 0;
  let channels = 0;
  let sampleRate = 0;
  let bits = 0;
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      format = buffer.readUInt16LE(body);
      channels = buffer.readUInt16LE(body + 2);
      sampleRate = buffer.readUInt32LE(body + 4);
      bits = buffer.readUInt16LE(body + 14);
      if (format === 0xfffe) format = buffer.readUInt16LE(body + 24); // WAVE_FORMAT_EXTENSIBLE
    } else if (id === 'data') {
      const bytesPerSample = bits / 8;
      const frames = Math.floor(Math.min(size, buffer.length - body) / (bytesPerSample * channels));
      const samples = new Float32Array(frames);
      for (let n = 0; n < frames; n++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) {
          const at = body + (n * channels + c) * bytesPerSample;
          if (format === 1 && bits === 16) sum += buffer.readInt16LE(at) / 32768;
          else if (format === 1 && bits === 24) sum += buffer.readIntLE(at, 3) / 8388608;
          else if (format === 1 && bits === 32) sum += buffer.readInt32LE(at) / 2147483648;
          else if (format === 3 && bits === 32) sum += buffer.readFloatLE(at);
          else throw new Error(`${path}: unsupported WAV format ${format} / ${bits} bit`);
        }
        samples[n] = sum / channels;
      }
      return { samples, sampleRate };
    }
    offset = body + size + (size % 2);
  }
  throw new Error(`${path}: no data chunk`);
}

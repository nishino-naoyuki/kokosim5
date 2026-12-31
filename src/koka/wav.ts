import { SAMPLE_RATE } from './types';

/**
 * Apply anti-clipping soft limiter, peak normalization, and smooth edge fades
 * to prevent clicks and sudden volume jumps.
 */
export function masterBuffer(raw: Float32Array, drive = 0.25, targetPeak = 0.91): Float32Array {
  const out = new Float32Array(raw.length);
  let peak = 0.01;
  for (let i = 0; i < raw.length; i++) {
    const v = Math.tanh(raw[i] * drive);
    out[i] = v;
    const abs = Math.abs(v);
    if (abs > peak) peak = abs;
  }

  const gain = targetPeak / peak;
  const fadeIn = Math.min(240, out.length);
  const fadeOut = Math.min(1200, out.length);

  for (let i = 0; i < out.length; i++) {
    let env = 1;
    if (i < fadeIn) env *= i / fadeIn;
    if (out.length - 1 - i < fadeOut) env *= (out.length - 1 - i) / fadeOut;
    out[i] *= gain * env;
  }

  return out;
}

/**
 * Encode a mono Float32Array (-1..1) as PCM 16-bit WAV (ArrayBuffer).
 * Sample rate defaults to 24000Hz (meets >= 24000Hz PCM 16bit spec).
 */
export function encodeWavBuffer(samples: Float32Array, sampleRate = SAMPLE_RATE): ArrayBuffer {
  const numSamples = samples.length;
  const byteLength = 44 + numSamples * 2;
  const buf = new ArrayBuffer(byteLength);
  const view = new DataView(buf);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, byteLength - 8, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono (1 channel)
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  return buf;
}

/** Encode a Float32Array into a downloadable WAV Blob. */
export function encodeWavBlob(samples: Float32Array, sampleRate = SAMPLE_RATE): Blob {
  return new Blob([encodeWavBuffer(samples, sampleRate)], { type: 'audio/wav' });
}

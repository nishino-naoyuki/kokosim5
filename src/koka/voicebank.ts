import { SAMPLE_RATE, type FxBankData, type VoicebankData, type VoicebankEntry } from './types';

export interface KokaAssets {
  voicebank: VoicebankData;
  fx: FxBankData;
}

interface FxManifestEntry {
  byteOffset: number;
  byteLength: number;
}

interface FxManifest {
  sampleRate: number;
  barks: FxManifestEntry[];
  extras: FxManifestEntry[];
  laughs: FxManifestEntry[];
}

let cachedAssets: KokaAssets | null = null;
let pendingPromise: Promise<KokaAssets> | null = null;

function decodeNormalizedClip(buffer: ArrayBuffer, entry: FxManifestEntry): Float32Array {
  const int16 = new Int16Array(buffer, entry.byteOffset, entry.byteLength / 2);
  let peak = 1;
  for (let i = 0; i < int16.length; i++) {
    const abs = Math.abs(int16[i]);
    if (abs > peak) peak = abs;
  }
  const out = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    out[i] = int16[i] / peak;
  }
  return out;
}

/**
 * Load voicebank and FX audio assets from static files under `baseUrl` (default `/koka`).
 * Cached in memory after the first load.
 */
export async function loadKokaAssets(baseUrl = '/koka'): Promise<KokaAssets> {
  if (cachedAssets) return cachedAssets;
  if (pendingPromise) return pendingPromise;

  const cleanBase = baseUrl.replace(/\/$/, '');
  pendingPromise = (async () => {
    const [dictRes, pcmRes, fxJsonRes, fxPcmRes] = await Promise.all([
      fetch(`${cleanBase}/voicebank.json`),
      fetch(`${cleanBase}/voicebank.pcm`),
      fetch(`${cleanBase}/fx.json`),
      fetch(`${cleanBase}/fx.pcm`),
    ]);

    if (!dictRes.ok || !pcmRes.ok || !fxJsonRes.ok || !fxPcmRes.ok) {
      throw new Error('音源ファイルの読み込みに失敗しました。サーバー設定と public/koka を確認してください。');
    }

    const [dict, pcmBuf, fxManifest, fxPcmBuf] = await Promise.all([
      dictRes.json() as Promise<Record<string, VoicebankEntry>>,
      pcmRes.arrayBuffer(),
      fxJsonRes.json() as Promise<FxManifest>,
      fxPcmRes.arrayBuffer(),
    ]);

    const voicebank: VoicebankData = {
      dict,
      pcm: new Int16Array(pcmBuf),
      sampleRate: SAMPLE_RATE,
    };

    const fx: FxBankData = {
      sampleRate: fxManifest.sampleRate || SAMPLE_RATE,
      barks: fxManifest.barks.map((e) => decodeNormalizedClip(fxPcmBuf, e)),
      extras: fxManifest.extras.map((e) => decodeNormalizedClip(fxPcmBuf, e)),
      laughs: fxManifest.laughs.map((e) => decodeNormalizedClip(fxPcmBuf, e)),
    };

    cachedAssets = { voicebank, fx };
    return cachedAssets;
  })();

  try {
    return await pendingPromise;
  } catch (err) {
    pendingPromise = null;
    throw err;
  }
}

/** Construct KokaAssets directly from raw buffers (useful for Node/Vitest tests). */
export function createKokaAssetsFromBuffers(
  dict: Record<string, VoicebankEntry>,
  voicePcmBuffer: ArrayBuffer,
  fxManifest: FxManifest,
  fxPcmBuffer: ArrayBuffer
): KokaAssets {
  return {
    voicebank: {
      dict,
      pcm: new Int16Array(voicePcmBuffer),
      sampleRate: SAMPLE_RATE,
    },
    fx: {
      sampleRate: fxManifest.sampleRate || SAMPLE_RATE,
      barks: fxManifest.barks.map((e) => decodeNormalizedClip(fxPcmBuffer, e)),
      extras: fxManifest.extras.map((e) => decodeNormalizedClip(fxPcmBuffer, e)),
      laughs: fxManifest.laughs.map((e) => decodeNormalizedClip(fxPcmBuffer, e)),
    },
  };
}

export const YOON_GROUPS = ['き', 'ぎ', 'し', 'じ', 'ち', 'に', 'ひ', 'び', 'み', 'り', 'ぴ'] as const;
export const YOON_SUFFIXES = ['ゃ', 'ゅ', 'ょ'] as const;

export function clearCachedAssets(): void {
  cachedAssets = null;
  pendingPromise = null;
}

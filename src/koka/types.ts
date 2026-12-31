export const SAMPLE_RATE = 24000;

/** C3(48) D3(50) E3(52) F3(53) G3(55) A3(57) B3(59) C4(60) D4(62) E4(64) */
export const MIDI_SCALE = [48, 50, 52, 53, 55, 57, 59, 60, 62, 64] as const;

export const NOTE_NAMES = ['ド', 'レ', 'ミ', 'ファ', 'ソ', 'ラ', 'シ', 'ド′', 'レ′', 'ミ′'] as const;

export type SectionPart = 'Aメロ' | 'Bメロ' | 'サビ';

export type BaseChord = 'C' | 'D' | 'E' | 'F' | 'G' | 'A';

export type KeyMode = 'major' | 'minor';

export interface KokaStyleDef {
  /** 0-based index (0..14) */
  index: number;
  /** Display ID ("01".."15") */
  id: string;
  /** Display name */
  name: string;
  /** Short feature description */
  description: string;
  /** Tempo in BPM */
  bpm: number;
  /** Primary key mode */
  keyMode: KeyMode;
  /** Whether to use 7th chord voicings */
  useSevenths: boolean;
  /** 8-bar chord progression patterns */
  chordForms: readonly string[];
  /** Melody generation character */
  melodyProfile: {
    /** Register offset in scale degrees */
    registerOffset: number;
    /** Weight for allowing passing tones on weak beats (0..1) */
    passingToneBias: number;
    /** Penalty for repeating the same pitch (negative encourages chant/rap) */
    repeatPenalty: number;
    /** Leap penalty multiplier */
    leapWeight: number;
    /** Syncopation tendency */
    syncopate: boolean;
    /** Emphasize rhythmic accents */
    accentPattern: 'standard' | 'march' | 'ballad' | 'rock' | 'enka' | 'rap' | 'bossa' | 'metal' | 'pop' | 'ragtime';
  };
  /** Vocal expression character */
  vocalProfile: {
    vibratoDepth: number;
    vibratoRate: number;
    attackBend: number;
    kobushi: boolean;
    rapCadence: boolean;
    staccatoShort: boolean;
    softAttack: boolean;
  };
}

export interface LyricToken {
  /** Hiragana syllable, 'っ', or '_' for rest */
  c: string;
  /** Initial length in half-beats (1 = 0.5 beat, 2 = 1 beat, etc.) */
  n: number;
}

export interface ParsedLine {
  part: SectionPart;
  tokens: LyricToken[];
  label: string;
}

export interface KokaNote {
  /** Hiragana syllable, 'っ', or '_' for rest */
  c: string;
  /** Duration in beats (in 0.5-beat increments) */
  l: number;
  /** Bar index (-1 for intro, 0..N-1 for song bars, N for outro) */
  b: number;
  /** Scale degree 0..9 (undefined for rests and 'っ') */
  p?: number;
  /** Active chord symbol in this bar */
  chord?: BaseChord;
  /** Section part */
  part?: SectionPart | '';
  /** Beat position from start of song (including 4-beat intro) */
  beat?: number;
  /** Index in sequence array */
  idx?: number;
}

export interface BarInfo {
  part: SectionPart | '';
  chord: BaseChord;
}

export interface KokaScore {
  styleIndex: number;
  tempo: number;
  seed: number;
  /** 2 entries per 4-beat bar (each entry = 2 beats), including intro (2) and outro (2) */
  plan: BaseChord[];
  /** Fixed bar chords (length = N song bars) */
  barChords: BaseChord[];
  /** Bar metadata */
  barInfo: BarInfo[];
  /** Full note sequence including intro rest and outro rest */
  sequence: KokaNote[];
  /** Singable notes only (references into sequence) */
  marks: KokaNote[];
  /** Line start times in seconds (for lyric highlighting) */
  timings: number[];
  /** Display labels per line */
  lineLabels: string[];
}

/**
 * Serializable JSON format for saving/loading songs and integrating into KokoSim 5.
 */
export interface KokaSongData {
  version: 1;
  styleIndex: number;
  styleId: string;
  styleName: string;
  tempo: number;
  lyrics: string;
  chordProgression: BaseChord[];
  notes: Array<{
    c: string;
    l: number;
    b: number;
    p?: number;
  }>;
  voiceCount: number;
  fxMask: number;
  seed: number;
}

/** [sampleOffset, consonantLeadSamples, pitchMarkPositions[]] */
export type VoicebankEntry = [number, number, number[]];

export interface VoicebankData {
  dict: Record<string, VoicebankEntry>;
  pcm: Int16Array;
  sampleRate: number;
}

export interface FxBankData {
  sampleRate: number;
  /** [dogBark0, dogBark1, catMeow] */
  barks: Float32Array[];
  /** [templeBell, cuica1, cuica2, oi1, oi2, oi3] */
  extras: Float32Array[];
  /** [boysLaugh, girlsLaugh, coachLaugh] */
  laughs: Float32Array[];
}

export interface FxOptionDef {
  bit: number;
  id: string;
  name: string;
  icon: string;
}

export const FX_OPTIONS: readonly FxOptionDef[] = [
  { bit: 0, id: '01', name: '犬の合いの手', icon: '🐕' },
  { bit: 1, id: '02', name: '猫の合いの手', icon: '🐈' },
  { bit: 2, id: '03', name: '応援席の手拍子', icon: '👏' },
  { bit: 3, id: '04', name: '先生の笛', icon: '📣' },
  { bit: 4, id: '05', name: '最後にワンワン', icon: '🐾' },
  { bit: 5, id: '06', name: 'お寺の鐘', icon: '🔔' },
  { bit: 6, id: '07', name: 'クイーカ', icon: '🪘' },
  { bit: 7, id: '08', name: 'オイ！オイ！オイ！', icon: '✊' },
  { bit: 8, id: '09', name: '男子の笑い声', icon: '😄' },
  { bit: 9, id: '10', name: '女子の笑い声', icon: '😆' },
  { bit: 10, id: '11', name: '監督の笑い声', icon: '🧔' },
] as const;

export const ALL_FX_MASK = (1 << FX_OPTIONS.length) - 1; // 2047

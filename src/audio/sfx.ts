/**
 * Web Audio API による高校野球効果音エンジン
 *
 * - デフォルトでは外部ファイル不要の自前合成音（Web Audio API）をゼロ遅延で再生
 * - `public/sound/sound_config.json` に音声ファイル名を設定すると、
 *   `public/sound/` に配置したカスタム音声（.mp3 / .wav / .ogg 等）を優先再生
 * - 未設定や読み込み失敗時は自動的にデフォルト合成音へフォールバック
 */

import { mittKeyOf, type BatContactQuality, type CallVoiceKey, type MittKey, type UiSoundKey } from './soundRules';
import { CHEER_SONGS, type SongKey } from './cheerSongs';

/** 長い音。鳴り終わりを待たずに試合が進み、試合を離れるときは消していく */
export type LongSoundKey = 'siren' | 'crowd';
/** くり返し流す音。消音や、別のタブへ移っている間は止め、戻ったら続ける */
export type LoopSoundKey = 'crowd_ambient' | 'cheer_drum' | 'cheer_chance' | 'cicada' | 'footsteps' | 'march' | SongKey;
export type SoundKey =
  | MittKey
  | LongSoundKey
  | LoopSoundKey
  | CallVoiceKey
  | UiSoundKey
  | 'ball_bounce' | 'swing' | 'slide' | 'base_step' | 'hit_by_pitch' | 'net_hit' | 'glove_miss' | 'high_five'
  | 'crowd_short' | 'applause' | 'crowd_sigh' | 'crowd_gasp' | 'victory_shout'
  | 'ump_play' | 'ump_game' | 'voice_mine' | 'voice_backhome' | 'voice_thanks' | 'voice_onegai' | 'voice_hai' | 'voice_roar'
  | 'whistle' | 'card' | 'camera_shutter'
  | 'day_next' | 'level_up' | 'trait_get' | 'buy' | 'money_in' | 'event' | 'jingle_win' | 'jingle_lose'
  | 'fielder_catch'
  | 'bat_just_meet'
  | 'bat_normal'
  | 'bat_weak'
  | 'crowd_oh'
  | 'fence_hit';

/** 音量を分けて決める単位。音声（審判・選手の声）、効果音、応援（歓声・鳴り物・校歌） */
export const VOLUME_KINDS = ['VOICE', 'EFFECT', 'CHEER'] as const;
export type VolumeKind = (typeof VOLUME_KINDS)[number];
const CHEER_KEYS: ReadonlySet<SoundKey> = new Set<SoundKey>([
  'crowd', 'crowd_oh', 'crowd_short', 'crowd_sigh', 'crowd_gasp', 'crowd_ambient', 'applause', 'cheer_drum', 'cheer_chance', ...CHEER_SONGS.map((s) => s.key),
]);
/** その音が、どの音量で鳴るか */
export const volumeKindOf = (key: SoundKey): VolumeKind =>
  CHEER_KEYS.has(key) ? 'CHEER' : /^(ump|voice)_|^victory_shout$/.test(key) ? 'VOICE' : 'EFFECT';

/** start は、ファイルの頭の無音をとばす秒。loop は、くり返す所の［始まりの秒, 長さの秒］（scripts/compress_sounds.mjs が書く） */
export type SoundConfigEntry = string | { file: string; volume?: number; start?: number; loop?: [number, number] };
export type SoundConfigMap = Partial<Record<SoundKey, SoundConfigEntry>>;

interface Playing { src: AudioBufferSourceNode; gain: GainNode }

/** 流している校歌 */
export interface MusicHandle {
  /** 曲の頭からの秒。曲が終わったあとも進み続ける。音を出せないときも、時計だけは進む */
  time: () => number;
  /** 音が鳴り終わったか、止めた */
  ended: () => boolean;
  stop: (fadeSec?: number) => void;
}

interface LoadedCustomSound {
  buffer: AudioBuffer;
  volume: number;
  start: number;
  loop?: [number, number];
}

export interface PlayOptions {
  /** 設定の音量にかける大きさ */
  gain?: number;
  /** 鳴らすまでの秒 */
  delaySec?: number;
  /** まだ読めていないとき、待つ限度 (ms)。これより遅れたら、場面とずれるので鳴らさない */
  waitMs?: number;
  /** 同じ口の音は重ねず、前の音を止めてから鳴らす（審判の声など） */
  channel?: 'CALL' | 'UI' | 'CHEER';
}

/** 最初に押したときに、先に読んでおく音。ほかは、使う画面に入ってから読む（スマホのメモリーと通信を抑える） */
const SOUND_KEYS: readonly SoundKey[] = [
  'siren', 'crowd', 'mitt_lt100', 'mitt_100_139', 'mitt_140_149', 'mitt_150_179', 'fielder_catch', 'bat_just_meet', 'bat_normal', 'bat_weak', 'crowd_oh', 'fence_hit',
  'ui_ok', 'ui_back', 'ui_error', 'ui_page', 'day_next', 'event', 'level_up',
];
/** 試合の画面に入ったら読む音 */
const MATCH_KEYS: readonly SoundKey[] = [
  'crowd_ambient', 'cheer_drum', 'cheer_chance', 'crowd_short', 'applause', 'crowd_sigh', 'crowd_gasp', 'ball_bounce', 'swing', 'slide', 'base_step', 'footsteps', 'hit_by_pitch',
  'net_hit', 'glove_miss', 'high_five', 'ump_play', 'ump_strike', 'ump_strikeout', 'ump_ball', 'ump_foul', 'ump_out', 'ump_safe', 'ump_game', 'voice_mine', 'voice_backhome', 'voice_thanks', 'voice_onegai', 'voice_roar',
];
/** 使い終えたら手放す、大きな音 */
const HEAVY_KEYS: readonly SoundKey[] = ['crowd_ambient', 'cheer_drum', 'cheer_chance', 'cicada', 'march', ...CHEER_SONGS.map((s) => s.key)];
/** 読んだまま残しておく応援歌の数。10曲を全部残すと、スマホのメモリーを50MBほど使う */
const SONGS_KEPT = 3;
/** 大きさを変えるとき・消すときの長さ (s) */
const LOOP_FADE_SEC = 0.6;
/** 長い音の読み込みを待つ限度 (ms)。これより遅れたら、場面とずれるので鳴らさない */
const LONG_WAIT_MS = 2500;
const FADE_SEC = 0.5;
/** 会心の打球の接触から、スタンドがどよめくまで (s) */
export const OH_DELAY_SEC = 0.18;
/** 大歓声に切り替わるとき、どよめきを消す長さ (s) */
const OH_FADE_SEC = 0.12;

const SOUND_CONFIG_URL = '/sound/sound_config.json';
const SOUND_SETTINGS_KEY = 'kokosim5.sound.v1';

function normalizeSoundUrl(file: string): string {
  const trimmed = file.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) {
    return trimmed;
  }
  if (trimmed.startsWith('sound/')) {
    return `/${trimmed}`;
  }
  return `/sound/${trimmed}`;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  /** 種類ごとの音量 0〜1 */
  private volumes: Record<VolumeKind, number> = { VOICE: 1, EFFECT: 1, CHEER: 1 };
  private masters: Partial<Record<VolumeKind, GainNode>> = {};
  private configLoaded = false;
  private configLoadingPromise: Promise<void> | null = null;
  private customConfig: SoundConfigMap = {};
  private customBuffers: Partial<Record<SoundKey, LoadedCustomSound>> = {};
  private loadingKeys = new Set<SoundKey>();
  /** いま鳴っている長い音 */
  private playing = new Map<LongSoundKey, Playing>();
  /** 会心の打球の音とどよめき（始まる前の予約も含む） */
  private just: { bat?: Playing; oh?: Playing } = {};
  /** 打球の音を止めた回数。音声の再開を待っている間に次のプレーへ移ったら、鳴らさない */
  private justStops = 0;
  /** いま流している校歌。同時に2つは流さない */
  private music: (MusicHandle & { hide: (hidden: boolean) => void; mute: () => void }) | null = null;
  /** 長い音を止めた回数。読み込みを待っている間に止められたら、鳴らさない */
  private stops = 0;
  /** 読んでおく音 */
  private wanted = new Set<SoundKey>(SOUND_KEYS);
  /** 読めなかった音。何度も取りに行かない */
  private failed = new Set<SoundKey>();
  /** くり返し流している音。now は、実際に鳴っているもの */
  private loops = new Map<LoopSoundKey, { gain: number; now?: Playing }>();
  /** 読んである応援歌。新しい順 */
  private songs: SongKey[] = [];
  /** 試合・式典で鳴らした1回だけの音。場面を離れるときに消していく */
  private shots = new Set<Playing>();
  private channels: Partial<Record<'CALL' | 'UI' | 'CHEER', { turn: number; now?: Playing }>> = {};

  constructor() {
    this.loadSettings();
    if (typeof window !== 'undefined') {
      if (typeof fetch === 'function') {
        void this.loadSoundConfig();
      }
      // ブラウザのオートプレイ制限対策：初回クリック／キー押下と同期して AudioContext を確実にアンロックする
      const onGesture = () => {
        this.unlock();
      };
      window.addEventListener('pointerdown', onGesture, { passive: true });
      window.addEventListener('keydown', onGesture, { passive: true });
      window.addEventListener('touchstart', onGesture, { passive: true });
      // ほかのアプリやタブへ移ったら、サイレンや歓声だけが残らないようにする
      document.addEventListener?.('visibilitychange', () => {
        if (document.hidden) this.silence();
        else this.wakeLoops();
        this.music?.hide(document.hidden);
      });
    }
  }

  /**
   * ユーザージェスチャー内で同期的に AudioContext を生成・resume してアンロックする。
   * これにより、投球アニメ完了後（1〜2秒後の requestAnimationFrame 内）でも確実に音が鳴る。
   */
  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    try {
      // 極小無音バッファを1フレーム再生して一部ブラウザの音声ロックを確実に解除
      const silent = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const src = this.ctx.createBufferSource();
      src.buffer = silent;
      src.connect(this.ctx.destination);
      src.start(0);
    } catch {
      // ignore
    }
    if (this.configLoaded) {
      this.preloadConfiguredBuffers();
    }
  }

  private getContext(): AudioContext | null {
    if (this.isMuted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && this.configLoaded) {
      this.preloadConfiguredBuffers();
    }
    return this.ctx;
  }

  /** AudioContext が suspended の場合でも resume 完了後に再生する安全ラッパー */
  private runWithContext(fn: (ctx: AudioContext) => void): void {
    const ctx = this.getContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          if (!this.isMuted) fn(ctx);
        })
        .catch(() => {});
      return;
    }
    fn(ctx);
  }

  /** `public/sound/sound_config.json` を読み込み、カスタム音声をプリロードする */
  public async loadSoundConfig(): Promise<void> {
    if (this.configLoadingPromise) return this.configLoadingPromise;
    this.configLoadingPromise = (async () => {
      try {
        const res = await fetch(`${SOUND_CONFIG_URL}?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const json = (await res.json()) as SoundConfigMap;
        if (json && typeof json === 'object') {
          this.customConfig = json;
        }
      } catch {
        // sound_config.json が存在しない・Node環境などの場合はデフォルト音のみ使用
      } finally {
        this.configLoaded = true;
        if (this.ctx) {
          this.preloadConfiguredBuffers();
        }
      }
    })();
    return this.configLoadingPromise;
  }

  /** 設定ファイルを再読み込みし、カスタム音声キャッシュを更新する */
  public async reloadCustomSounds(): Promise<void> {
    this.configLoaded = false;
    this.configLoadingPromise = null;
    this.customConfig = {};
    this.customBuffers = {};
    this.loadingKeys.clear();
    this.failed.clear();
    await this.loadSoundConfig();
  }

  private preloadConfiguredBuffers(): void {
    for (const key of this.wanted) {
      if (this.customBuffers[key] || this.loadingKeys.has(key) || this.failed.has(key)) continue;
      const entry = this.customConfig[key];
      const file = typeof entry === 'string' ? entry : entry?.file ?? '';
      const url = normalizeSoundUrl(file);
      if (!url) continue;
      const volume = typeof entry === 'object' && typeof entry.volume === 'number' ? Math.max(0, Math.min(2, entry.volume)) : 1.0;
      const start = typeof entry === 'object' && typeof entry.start === 'number' ? Math.max(0, entry.start) : 0;
      void this.fetchAndDecode(key, url, volume, start, typeof entry === 'object' ? entry.loop : undefined);
    }
  }

  private async fetchAndDecode(key: SoundKey, url: string, volume: number, start: number, loop?: [number, number]): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    this.loadingKeys.add(key);
    try {
      // 音声ファイルを差し替えたとき、前の音が残らないよう、変わっていないかを確かめてから使う
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) {
        this.failed.add(key);
        return;
      }
      const arrBuf = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrBuf.slice(0));
      if (this.wanted.has(key)) this.customBuffers[key] = { buffer: decoded, volume, start, loop };
    } catch {
      this.failed.add(key);
      // デコード失敗時はデフォルト合成音へフォールバック
    } finally {
      this.loadingKeys.delete(key);
    }
  }

  /** カスタム音声がロード済みなら再生して true を返す */
  private playCustomIfReady(ctx: AudioContext, key: SoundKey, level = 1): boolean {
    return this.startCustom(ctx, key, ctx.currentTime, level) !== null;
  }

  /** カスタム音声を、音声の時計の at 秒に鳴らす。まだ読めていなければ null */
  private startCustom(ctx: AudioContext, key: SoundKey, at: number, level = 1, loop = false): Playing | null {
    const loaded = this.customBuffers[key];
    if (!loaded) {
      // 未ロードだが設定がある場合は次回以降のためロードを開始
      this.wanted.add(key);
      if (this.configLoaded) {
        this.preloadConfiguredBuffers();
      }
      return null;
    }
    const src = ctx.createBufferSource();
    src.buffer = loaded.buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(loaded.volume * level, ctx.currentTime);
    src.connect(gain);
    gain.connect(this.output(ctx, volumeKindOf(key)));
    if (loop) src.loop = true;
    if (loop && loaded.loop) {
      const [from, sec] = loaded.loop;
      src.loopStart = from;
      src.loopEnd = from + sec;
      src.start(at, from);
    } else if (loaded.start) src.start(at, loaded.start);
    else src.start(at);
    return { src, gain };
  }

  /** その種類の音がすべて通る、音量のつまみ */
  private output(ctx: AudioContext, kind: VolumeKind = 'EFFECT'): AudioNode {
    let node = this.masters[kind];
    if (!node) {
      node = this.masters[kind] = ctx.createGain();
      node.gain.value = this.volumes[kind];
      node.connect(ctx.destination);
    }
    return node;
  }

  private loadSettings(): void {
    try {
      const v = JSON.parse(localStorage.getItem(SOUND_SETTINGS_KEY) ?? '{}') as { volume?: unknown; volumes?: Partial<Record<VolumeKind, unknown>>; muted?: unknown };
      for (const k of VOLUME_KINDS) {
        // 音量が1つだった前のバージョンの設定は、3つとも同じ音量にして引き継ぐ
        const n = v.volumes?.[k] ?? v.volume;
        if (typeof n === 'number') this.volumes[k] = Math.max(0, Math.min(1, n));
      }
      this.isMuted = v.muted === true;
    } catch {
      // 読めない環境では、既定の音量で始める
    }
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(SOUND_SETTINGS_KEY, JSON.stringify({ volumes: this.volumes, muted: this.isMuted }));
    } catch {
      // 保存できない環境では、その場の設定だけ使う
    }
  }

  public getVolume(kind: VolumeKind): number {
    return this.volumes[kind];
  }

  /** 種類ごとの音量を 0〜1 で変える。次回も同じ音量で始まる */
  public setVolume(kind: VolumeKind, volume: number): void {
    this.volumes[kind] = Math.max(0, Math.min(1, volume));
    const node = this.masters[kind];
    if (node) node.gain.value = this.volumes[kind];
    this.saveSettings();
  }

  /** 音量を確かめるために、その種類の音を1つ鳴らす */
  public playSample(kind: VolumeKind): void {
    this.unlock();
    if (kind === 'VOICE') this.play('ump_strike', { channel: 'CALL', waitMs: 1500 });
    else if (kind === 'CHEER') this.play('applause', { channel: 'CHEER', waitMs: 1500 });
    else this.playMittCatch(145);
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (muted) this.silence(0.03);
    else this.wakeLoops();
    this.music?.mute();
    this.saveSettings();
  }

  public toggleMute(): boolean {
    this.setMuted(!this.isMuted);
    return this.isMuted;
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  /** 設定にファイルがあり、読めなかったものではないか */
  private hasFile(key: SoundKey): boolean {
    return !this.configLoaded || (!this.failed.has(key) && !!this.customConfig[key]);
  }

  private load(keys: readonly SoundKey[]): void {
    for (const k of keys) this.wanted.add(k);
    if (this.ctx && this.configLoaded) this.preloadConfiguredBuffers();
  }

  /** 試合の画面に入った。試合で使う音を読んでおく */
  enterMatch(): void {
    this.load(MATCH_KEYS);
  }

  /** 試合や式典の画面を離れた。音を消していき、大きな音のメモリーを空ける */
  leaveScene(): void {
    this.stopLong();
    this.songs = [];
    for (const k of HEAVY_KEYS) {
      this.wanted.delete(k);
      delete this.customBuffers[k];
    }
  }

  /** 1回だけ鳴らす。ファイルがなければ鳴らさない */
  play(key: SoundKey, { gain = 1, delaySec = 0, waitMs = 350, channel }: PlayOptions = {}): void {
    const [asked, stops] = [performance.now(), this.stops];
    const line = channel && (this.channels[channel] ??= { turn: 0 });
    const turn = line ? ++line.turn : 0;
    const start = (ctx: AudioContext) => {
      // 画面の音は、試合の音を消すときも残す
      if (this.isMuted || (channel !== 'UI' && stops !== this.stops) || (line && line.turn !== turn) || !this.hasFile(key)) return;
      if (!this.customBuffers[key]) {
        this.load([key]);
        if (performance.now() - asked < waitMs) setTimeout(() => start(ctx), 50);
        return;
      }
      if (line?.now) this.fadeOut(line.now, 0.04);
      const now = this.startCustom(ctx, key, ctx.currentTime + delaySec, gain);
      if (!now) return;
      if (line) line.now = now;
      if (channel !== 'UI') this.shots.add(now);
      now.src.onended = () => {
        this.shots.delete(now);
        if (line?.now === now) line.now = undefined;
      };
    };
    this.runWithContext(start);
  }

  /** いま流す応援歌。null なら止める。前に流した曲は、いくつかだけ残して手放す */
  setSong(song: SongKey | null, gain = 1): void {
    for (const { key } of CHEER_SONGS) if (key !== song) this.setLoop(key, 0);
    if (!song) return;
    if (this.songs[0] !== song) {
      this.songs = [song, ...this.songs.filter((k) => k !== song)];
      for (const old of this.songs.splice(SONGS_KEPT)) {
        this.wanted.delete(old);
        delete this.customBuffers[old];
      }
    }
    this.setLoop(song, gain);
  }

  /** くり返す音の大きさを決める。0 で消していく。同じ大きさで何度呼んでもよい */
  setLoop(key: LoopSoundKey, gain: number, fadeSec = LOOP_FADE_SEC): void {
    const loop = this.loops.get(key);
    if (gain <= 0) {
      if (!loop) return;
      this.loops.delete(key);
      if (loop.now) this.fadeOut(loop.now, fadeSec);
      return;
    }
    if (!loop) {
      this.loops.set(key, { gain });
      this.startLoop(key);
      return;
    }
    if (Math.abs(loop.gain - gain) < 0.01) return;
    loop.gain = gain;
    const loaded = this.customBuffers[key];
    if (loop.now && loaded && this.ctx) {
      const g = loop.now.gain.gain;
      g.setValueAtTime(g.value, this.ctx.currentTime);
      g.linearRampToValueAtTime(loaded.volume * gain, this.ctx.currentTime + fadeSec);
    }
  }

  private startLoop(key: LoopSoundKey): void {
    const loop = this.loops.get(key);
    if (!loop) return;
    const start = (ctx: AudioContext) => {
      if (this.loops.get(key) !== loop || loop.now || this.isMuted || (typeof document !== 'undefined' && document.hidden) || !this.hasFile(key)) return;
      const loaded = this.customBuffers[key];
      if (!loaded) {
        this.load([key]);
        setTimeout(() => start(ctx), 200);
        return;
      }
      const now = this.startCustom(ctx, key, ctx.currentTime, 0, true)!;
      now.gain.gain.linearRampToValueAtTime(loaded.volume * loop.gain, ctx.currentTime + LOOP_FADE_SEC);
      loop.now = now;
    };
    this.runWithContext(start);
  }

  private wakeLoops(): void {
    for (const key of this.loops.keys()) this.startLoop(key);
  }

  private fadeOut({ src, gain }: Playing, fadeSec: number): void {
    if (!this.ctx) return;
    try {
      const at = this.ctx.currentTime;
      gain.gain.setValueAtTime(gain.gain.value, at);
      gain.gain.linearRampToValueAtTime(0, at + fadeSec);
      src.stop(at + fadeSec);
    } catch {
      // 止められなくても、試合は続ける
    }
  }

  /** 審判の声。ファイルがまだなければ、今までの短い音 */
  playCall(key: CallVoiceKey, chime: 'STRIKE' | 'BALL' | 'OUT' | 'HIT'): void {
    if (this.customBuffers[key]) this.play(key, { channel: 'CALL' });
    else {
      this.load([key]);
      this.playCallChime(chime);
    }
  }

  /**
   * 長い音（試合開始のサイレン・大歓声）。1回だけ鳴らし、鳴っている間に呼ばれても重ねない
   */
  playLong(key: LongSoundKey): void {
    const [asked, stops] = [performance.now(), this.stops];
    const start = (ctx: AudioContext) => {
      if (this.isMuted || stops !== this.stops || this.playing.has(key)) return;
      const loaded = this.customBuffers[key];
      if (!loaded) {
        if (this.configLoaded && !this.loadingKeys.has(key) && !this.customConfig[key]) return;
        if (performance.now() - asked < LONG_WAIT_MS) setTimeout(() => start(ctx), 100);
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = loaded.buffer;
      const gain = ctx.createGain();
      gain.gain.value = loaded.volume;
      src.connect(gain);
      gain.connect(this.output(ctx, volumeKindOf(key)));
      const now = { src, gain };
      this.playing.set(key, now);
      // 同じ打球で大歓声になったら、どよめきは引っこめる
      if (key === 'crowd') this.stopPart('oh', OH_FADE_SEC);
      src.onended = () => { if (this.playing.get(key) === now) this.playing.delete(key); };
      src.start();
    };
    this.runWithContext(start);
  }

  isLongPlaying(key: LongSoundKey): boolean {
    return this.playing.has(key);
  }

  /**
   * 会心の打球。「カツッ」と、その 180 ミリ秒後のスタンドのどよめきを、同じ時計で予約する。
   * withOh=false なら打球の音だけ（練習試合・高速）。どよめきが読めていなければ、打球の音だけにする
   */
  playJustMeet(withOh: boolean): void {
    this.stopJust();
    const stops = this.justStops;
    this.runWithContext((ctx) => {
      if (stops !== this.justStops) return;
      const at = ctx.currentTime;
      const bat = this.startCustom(ctx, 'bat_just_meet', at);
      if (!bat) this.playBatHit('JUST');
      const oh = withOh ? this.startCustom(ctx, 'crowd_oh', at + OH_DELAY_SEC) : null;
      const now: { bat?: Playing; oh?: Playing } = { bat: bat ?? undefined, oh: oh ?? undefined };
      this.just = now;
      for (const part of ['bat', 'oh'] as const) {
        const p = now[part];
        if (p) p.src.onended = () => { if (now[part] === p) now[part] = undefined; };
      }
    });
  }

  /** 会心の打球の音とどよめきを、予約も含めて止める。次のプレーが始まるとき・飛ばしたとき・消音・試合を離れるとき */
  stopJust(fadeSec = 0.02): void {
    this.justStops++;
    this.stopPart('bat', fadeSec);
    this.stopPart('oh', fadeSec);
  }

  private stopPart(part: 'bat' | 'oh', fadeSec: number): void {
    const p = this.just[part];
    this.just[part] = undefined;
    if (!p || !this.ctx) return;
    try {
      const at = this.ctx.currentTime;
      p.gain.gain.setValueAtTime(p.gain.gain.value, at);
      p.gain.gain.linearRampToValueAtTime(0, at + fadeSec);
      // 始まる前に止めると、予約ごと取り消される
      p.src.stop(at + fadeSec);
    } catch {
      // 止められなくても、試合は続ける
    }
  }

  /**
   * 校歌を流す。歓声とサイレンは消していく。
   * 消音のときは音量0で流し、アプリを離れている間は止めて、戻ったら続きから流す。
   * ブラウザがまだ音を許していないときは時計だけを進め、許されたら、その所から鳴らす
   */
  playMusic(samples: Float32Array, sampleRate: number): MusicHandle {
    this.stopMusic(0.1);
    this.stopLong(0.8);
    this.unlock();
    const ctx = this.ctx;
    const sec = samples.length / sampleRate;
    const wall = () => performance.now() / 1000;
    let buffer: AudioBuffer | null = null;
    let now: Playing | null = null;
    /** 曲の頭にあたる時刻。audio なら音声の時計、そうでなければ実時間 */
    let zero = wall();
    let audio = false;
    let held: number | null = null;
    let over = false;
    const time = () => held ?? (audio ? ctx!.currentTime : wall()) - zero;
    const cut = (fadeSec: number) => {
      if (!now || !ctx) return;
      const { src, gain } = now;
      now = null;
      gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + fadeSec);
      src.stop(ctx.currentTime + fadeSec);
    };
    const run = (from: number) => {
      held = null;
      audio = ctx?.state === 'running';
      zero = (audio ? ctx!.currentTime : wall()) - from;
      if (!audio || from >= sec) return;
      if (!buffer) {
        buffer = ctx!.createBuffer(1, samples.length, sampleRate);
        buffer.getChannelData(0).set(samples);
      }
      const src = ctx!.createBufferSource();
      src.buffer = buffer;
      const gain = ctx!.createGain();
      gain.gain.value = this.isMuted ? 0 : 1;
      src.connect(gain);
      gain.connect(this.output(ctx!, 'CHEER'));
      src.start(0, Math.max(0, from));
      now = { src, gain };
    };
    const wake = () => {
      if (over || audio || held !== null || ctx?.state !== 'running') return;
      run(time());
    };
    ctx?.addEventListener('statechange', wake);
    const handle = {
      time,
      ended: () => over || time() >= sec,
      stop: (fadeSec = 0.4) => {
        if (over) return;
        held = time();
        over = true;
        ctx?.removeEventListener('statechange', wake);
        cut(fadeSec);
        if (this.music === handle) this.music = null;
      },
      hide: (hidden: boolean) => {
        if (over) return;
        if (hidden) {
          held = time();
          cut(0.03);
        } else if (held !== null) run(held);
      },
      mute: () => { if (now) now.gain.gain.value = this.isMuted ? 0 : 1; },
    };
    this.music = handle;
    run(0);
    return handle;
  }

  stopMusic(fadeSec = 0.4): void {
    this.music?.stop(fadeSec);
  }

  /** 長い音とくり返しの音を、短く小さくしながら止める */
  stopLong(fadeSec = FADE_SEC): void {
    this.silence(fadeSec);
    this.loops.clear();
  }

  /** いま鳴っている音を止める。くり返しの音は、あとで wakeLoops で続けられる */
  private silence(fadeSec = FADE_SEC): void {
    for (const loop of this.loops.values()) {
      if (loop.now) this.fadeOut(loop.now, fadeSec);
      loop.now = undefined;
    }
    for (const s of this.shots) this.fadeOut(s, fadeSec);
    this.shots.clear();
    this.stops++;
    this.stopJust(Math.min(fadeSec, OH_FADE_SEC));
    if (!this.ctx) return;
    const at = this.ctx.currentTime;
    for (const { src, gain } of this.playing.values()) {
      gain.gain.setValueAtTime(gain.gain.value, at);
      gain.gain.linearRampToValueAtTime(0, at + fadeSec);
      src.stop(at + fadeSec);
    }
    this.playing.clear();
  }

  /**
   * 1. キャッチャーミットに収まる音。球速（km/h）で4種類を使い分ける。音が読めないときは合成音
   */
  playMittCatch(speedKmh: number): void {
    const key = mittKeyOf(speedKmh);
    if (!key) return;
    this.runWithContext((ctx) => {
      if (this.playCustomIfReady(ctx, key)) return;
      const now = ctx.currentTime;

    // ミットの革破裂音（帯域制限ホワイトノイズ）
    const bufSize = Math.floor(ctx.sampleRate * 0.08);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.22));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(850, now);
    filter.Q.setValueAtTime(3.2, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.75, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    // ボールがミット芯に届いた衝撃の低域 thump
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(35, now + 0.07);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.45, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.output(ctx));

    osc.connect(oscGain);
    oscGain.connect(this.output(ctx));

    noise.start(now);
    osc.start(now);
    osc.stop(now + 0.08);
    });
  }

  /**
   * 2. ミート音（3種: ジャストミート / 普通 / 当たり損ね）
   *    カスタムキー: `bat_just_meet` / `bat_normal` / `bat_weak`
   */
  playBatHit(resolved: BatContactQuality): void {
    this.runWithContext((ctx) => {
      const key: SoundKey =
        resolved === 'JUST' ? 'bat_just_meet' : resolved === 'WEAK' ? 'bat_weak' : 'bat_normal';
      if (this.playCustomIfReady(ctx, key)) return;

      const now = ctx.currentTime;

    if (resolved === 'WEAK') {
      // 当たり損ね：詰まった鈍い金属・グリップ寄りの短い音（ゴツッ／コツン）
      const osc1 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(640, now);
      osc1.frequency.exponentialRampToValueAtTime(240, now + 0.11);

      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(1320, now);
      osc2.frequency.exponentialRampToValueAtTime(880, now + 0.09);

      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.52, now);
      g1.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.22, now);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

      const bufSize = Math.floor(ctx.sampleRate * 0.035);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.22));
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1100, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.45, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);

      osc1.connect(g1);
      g1.connect(this.output(ctx));
      osc2.connect(g2);
      g2.connect(this.output(ctx));
      noise.connect(lp);
      lp.connect(nGain);
      nGain.connect(this.output(ctx));

      osc1.start(now);
      osc2.start(now);
      noise.start(now);
      osc1.stop(now + 0.12);
      osc2.stop(now + 0.10);
      return;
    }

    // JUST（ジャストミート）vs NORMAL（普通）の金属バット快音
    const isJust = resolved === 'JUST';
    const ringDur = isJust ? 0.52 : 0.30;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(isJust ? 2480 : 2160, now);
    osc1.frequency.exponentialRampToValueAtTime(isJust ? 2260 : 1940, now + ringDur);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(isJust ? 1240 : 1080, now);
    osc2.frequency.exponentialRampToValueAtTime(isJust ? 1090 : 920, now + ringDur * 0.78);

    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(isJust ? 0.96 : 0.68, now);
    g1.gain.exponentialRampToValueAtTime(0.001, now + ringDur);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(isJust ? 0.62 : 0.40, now);
    g2.gain.exponentialRampToValueAtTime(0.001, now + ringDur * 0.78);

    // インパクトのアタックノイズ
    const bufSize = Math.floor(ctx.sampleRate * 0.045);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.15));
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(isJust ? 0.65 : 0.48, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    osc1.connect(g1);
    g1.connect(this.output(ctx));
    osc2.connect(g2);
    g2.connect(this.output(ctx));
    noise.connect(nGain);
    nGain.connect(this.output(ctx));

    osc1.start(now);
    osc2.start(now);
    noise.start(now);
    osc1.stop(now + ringDur + 0.02);
    osc2.stop(now + ringDur * 0.8 + 0.02);
    });
  }

  /**
   * 3. 野手グラブ捕球音（フライ捕球「パシッ！」／ゴロ捕球「バシッ」／送球捕球）
   *    カスタムキー: `fielder_catch`
   */
  playFielderGlove(isGrounder = false): void {
    this.runWithContext((ctx) => {
      if (this.playCustomIfReady(ctx, 'fielder_catch')) return;
      const now = ctx.currentTime;

    const dur = isGrounder ? 0.065 : 0.075;
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.25));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isGrounder ? 520 : 720, now);
    filter.Q.setValueAtTime(2.6, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(isGrounder ? 0.45 : 0.58, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isGrounder ? 98 : 124, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.06);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.32, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.output(ctx));
    osc.connect(oscGain);
    oscGain.connect(this.output(ctx));

    noise.start(now);
    osc.start(now);
    osc.stop(now + dur);
    });
  }

  /** 点が入ったときのスタンドの歓声。level が大きいほど、長く大きい */
  playCheer(level: number, speed = 1): void {
    if (this.customBuffers.crowd_short) return this.play('crowd_short', { gain: Math.min(1.2, 0.55 + level * 0.3) });
    this.load(['crowd_short']);
    this.runWithContext((ctx) => {
      const now = ctx.currentTime;
      const dur = (1.4 + level * 1.2) / Math.max(1, speed);
      const size = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, size, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < size; i++) {
        const t = i / ctx.sampleRate;
        // 大勢の声と拍手が重なって、大きさが細かくゆれる
        data[i] = (Math.random() * 2 - 1) * (0.75 + 0.15 * Math.sin(t * 23) + 0.1 * Math.sin(t * 37.7));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const voice = ctx.createBiquadFilter();
      voice.type = 'bandpass';
      voice.frequency.setValueAtTime(620, now);
      voice.frequency.linearRampToValueAtTime(980, now + dur * 0.25);
      voice.frequency.linearRampToValueAtTime(700, now + dur);
      voice.Q.setValueAtTime(0.7, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.09 + level * 0.05, now + dur * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      noise.connect(voice);
      voice.connect(gain);
      gain.connect(this.output(ctx, 'CHEER'));
      noise.start(now);
    });
  }

  /**
   * 4. 空振りスイング風切り音（ブォン！）
   */
  playSwingWhoosh(): void {
    this.runWithContext((ctx) => {
      if (this.playCustomIfReady(ctx, 'swing')) return;
      const now = ctx.currentTime;

    const dur = 0.11;
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      const env = Math.sin((i / bufSize) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.exponentialRampToValueAtTime(190, now + dur);
    filter.Q.setValueAtTime(1.8, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.output(ctx));
    noise.start(now);
    });
  }

  /**
   * 5. フェンス直撃音（isWall=true: カスタムキー `fence_hit`）／芝バウンド音（isWall=false: `ball_bounce`）
   */
  playFenceOrBounce(isWall = true): void {
    this.runWithContext((ctx) => {
      if (this.playCustomIfReady(ctx, isWall ? 'fence_hit' : 'ball_bounce')) return;
      const now = ctx.currentTime;

    if (isWall) {
      // フェンス直撃：ドゴン！というラバー・金網の打撃音＋低域の響き
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(175, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.16);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(740, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.42, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

      // 金網・ボードの衝撃ノイズ
      const bufSize = Math.floor(ctx.sampleRate * 0.12);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.28));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420, now);
      bp.Q.setValueAtTime(1.6, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.45, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.output(ctx));
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.output(ctx));

      osc.start(now);
      noise.start(now);
      osc.stop(now + 0.17);
      return;
    }

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.07);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.20, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.output(ctx));
    osc.start(now);
    osc.stop(now + 0.08);
    });
  }

  /**
   * 6. 審判・判定コール（テレビ中継風の控えめなアタックトーン）
   */
  playCallChime(kind: 'STRIKE' | 'BALL' | 'OUT' | 'HIT'): void {
    this.runWithContext((ctx) => {
      const now = ctx.currentTime;

    const freq = kind === 'HIT' ? 659.25 : kind === 'STRIKE' ? 587.33 : kind === 'OUT' ? 440 : 349.23;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(g);
    g.connect(this.output(ctx));
    osc.start(now);
    osc.stop(now + 0.28);
    });
  }
}

export const sfx = new SoundEngine();

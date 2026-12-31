/**
 * Web Audio API による高校野球効果音エンジン
 *
 * - デフォルトでは外部ファイル不要の自前合成音（Web Audio API）をゼロ遅延で再生
 * - `public/sound/sound_config.json` に音声ファイル名を設定すると、
 *   `public/sound/` に配置したカスタム音声（.mp3 / .wav / .ogg 等）を優先再生
 * - 未設定や読み込み失敗時は自動的にデフォルト合成音へフォールバック
 */

import { mittKeyOf, type BatContactQuality, type MittKey } from './soundRules';

/** 長い音。鳴り終わりを待たずに試合が進み、試合を離れるときは消していく */
export type LongSoundKey = 'siren' | 'crowd';
export type SoundKey =
  | MittKey
  | LongSoundKey
  | 'fielder_catch'
  | 'bat_just_meet'
  | 'bat_normal'
  | 'bat_weak'
  | 'crowd_oh'
  | 'fence_hit';

export type SoundConfigEntry = string | { file: string; volume?: number };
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
}

const SOUND_KEYS: readonly SoundKey[] = [
  'siren', 'crowd', 'mitt_lt100', 'mitt_100_139', 'mitt_140_149', 'mitt_150_179', 'fielder_catch', 'bat_just_meet', 'bat_normal', 'bat_weak', 'crowd_oh', 'fence_hit',
];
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
  /** 全体の音量 0〜1 */
  private volume = 1;
  private master: GainNode | null = null;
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
        if (document.hidden) this.stopLong();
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
    await this.loadSoundConfig();
  }

  private preloadConfiguredBuffers(): void {
    for (const key of SOUND_KEYS) {
      if (this.customBuffers[key] || this.loadingKeys.has(key)) continue;
      const entry = this.customConfig[key];
      const file = typeof entry === 'string' ? entry : entry?.file ?? '';
      const url = normalizeSoundUrl(file);
      if (!url) continue;
      const volume = typeof entry === 'object' && typeof entry.volume === 'number' ? Math.max(0, Math.min(2, entry.volume)) : 1.0;
      void this.fetchAndDecode(key, url, volume);
    }
  }

  private async fetchAndDecode(key: SoundKey, url: string, volume: number): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    this.loadingKeys.add(key);
    try {
      // 音声ファイルを差し替えたとき、前の音が残らないよう、変わっていないかを確かめてから使う
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) return;
      const arrBuf = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrBuf.slice(0));
      this.customBuffers[key] = { buffer: decoded, volume };
    } catch {
      // デコード失敗時はデフォルト合成音へフォールバック
    } finally {
      this.loadingKeys.delete(key);
    }
  }

  /** カスタム音声がロード済みなら再生して true を返す */
  private playCustomIfReady(ctx: AudioContext, key: SoundKey): boolean {
    return this.startCustom(ctx, key, ctx.currentTime) !== null;
  }

  /** カスタム音声を、音声の時計の at 秒に鳴らす。まだ読めていなければ null */
  private startCustom(ctx: AudioContext, key: SoundKey, at: number): Playing | null {
    const loaded = this.customBuffers[key];
    if (!loaded) {
      // 未ロードだが設定がある場合は次回以降のためロードを開始
      if (this.configLoaded) {
        this.preloadConfiguredBuffers();
      }
      return null;
    }
    const src = ctx.createBufferSource();
    src.buffer = loaded.buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(loaded.volume, ctx.currentTime);
    src.connect(gain);
    gain.connect(this.output(ctx));
    src.start(at);
    return { src, gain };
  }

  /** すべての音が通る、全体の音量のつまみ */
  private output(ctx: AudioContext): AudioNode {
    if (!this.master) {
      this.master = ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(ctx.destination);
    }
    return this.master;
  }

  private loadSettings(): void {
    try {
      const v = JSON.parse(localStorage.getItem(SOUND_SETTINGS_KEY) ?? '{}') as { volume?: unknown; muted?: unknown };
      if (typeof v.volume === 'number') this.volume = Math.max(0, Math.min(1, v.volume));
      this.isMuted = v.muted === true;
    } catch {
      // 読めない環境では、既定の音量で始める
    }
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(SOUND_SETTINGS_KEY, JSON.stringify({ volume: this.volume, muted: this.isMuted }));
    } catch {
      // 保存できない環境では、その場の設定だけ使う
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  /** 全体の音量を 0〜1 で変える。次回も同じ音量で始まる */
  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.master) this.master.gain.value = this.volume;
    this.saveSettings();
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (muted) this.stopLong(0.03);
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
      gain.connect(this.output(ctx));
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
      gain.connect(this.output(ctx!));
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

  /** 長い音を、短く小さくしながら止める */
  stopLong(fadeSec = FADE_SEC): void {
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
      gain.connect(this.output(ctx));
      noise.start(now);
    });
  }

  /**
   * 4. 空振りスイング風切り音（ブォン！）
   */
  playSwingWhoosh(): void {
    this.runWithContext((ctx) => {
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
   * 5. フェンス直撃音（isWall=true: カスタムキー `fence_hit`）／芝バウンド音（isWall=false）
   */
  playFenceOrBounce(isWall = true): void {
    this.runWithContext((ctx) => {
      if (isWall && this.playCustomIfReady(ctx, 'fence_hit')) return;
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

  /** 場内アナウンスの前の、4つの音 */
  playAnnounceChime(): void {
    this.runWithContext((ctx) => {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const at = ctx.currentTime + i * 0.17;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, at);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.13, at + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.6);
        osc.connect(g);
        g.connect(this.output(ctx));
        osc.start(at);
        osc.stop(at + 0.62);
      });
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

/**
 * Web Audio API による高校野球効果音エンジン
 *
 * - デフォルトでは外部ファイル不要の自前合成音（Web Audio API）をゼロ遅延で再生
 * - `public/sound/sound_config.json` に音声ファイル名を設定すると、
 *   `public/sound/` に配置したカスタム音声（.mp3 / .wav / .ogg 等）を優先再生
 * - 未設定や読み込み失敗時は自動的にデフォルト合成音へフォールバック
 */

export type SoundKey =
  | 'catcher_mitt'
  | 'fielder_catch'
  | 'bat_just_meet'
  | 'bat_normal'
  | 'bat_weak'
  | 'fence_hit';

export type BatContactQuality = 'JUST' | 'NORMAL' | 'WEAK';

export type SoundConfigEntry = string | { file: string; volume?: number };
export type SoundConfigMap = Partial<Record<SoundKey, SoundConfigEntry>>;

interface LoadedCustomSound {
  buffer: AudioBuffer;
  volume: number;
}

const SOUND_CONFIG_URL = '/sound/sound_config.json';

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
  private configLoaded = false;
  private configLoadingPromise: Promise<void> | null = null;
  private customConfig: SoundConfigMap = {};
  private customBuffers: Partial<Record<SoundKey, LoadedCustomSound>> = {};
  private loadingKeys = new Set<SoundKey>();

  constructor() {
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
    const keys: SoundKey[] = [
      'catcher_mitt',
      'fielder_catch',
      'bat_just_meet',
      'bat_normal',
      'bat_weak',
      'fence_hit',
    ];
    for (const key of keys) {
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
      const res = await fetch(url);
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
    const loaded = this.customBuffers[key];
    if (!loaded) {
      // 未ロードだが設定がある場合は次回以降のためロードを開始
      if (this.configLoaded) {
        this.preloadConfiguredBuffers();
      }
      return false;
    }
    const src = ctx.createBufferSource();
    src.buffer = loaded.buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(loaded.volume, ctx.currentTime);
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(ctx.currentTime);
    return true;
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
  }

  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    return this.isMuted;
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  /**
   * 1. キャッチャーミットに収まる音（パシィン！：鋭い革の破裂音＋低音の芯）
   *    カスタムキー: `catcher_mitt`
   */
  playMittCatch(): void {
    this.runWithContext((ctx) => {
      if (this.playCustomIfReady(ctx, 'catcher_mitt')) return;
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
    nGain.connect(ctx.destination);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);

    noise.start(now);
    osc.start(now);
    osc.stop(now + 0.08);
    });
  }

  /**
   * 2. ミート音（3種: ジャストミート / 普通 / 当たり損ね）
   *    カスタムキー: `bat_just_meet` / `bat_normal` / `bat_weak`
   */
  playBatHit(quality: BatContactQuality | boolean = 'NORMAL'): void {
    this.runWithContext((ctx) => {
      const resolved: BatContactQuality =
        typeof quality === 'boolean' ? (quality ? 'JUST' : 'NORMAL') : quality;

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
      g1.connect(ctx.destination);
      osc2.connect(g2);
      g2.connect(ctx.destination);
      noise.connect(lp);
      lp.connect(nGain);
      nGain.connect(ctx.destination);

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
    g1.connect(ctx.destination);
    osc2.connect(g2);
    g2.connect(ctx.destination);
    noise.connect(nGain);
    nGain.connect(ctx.destination);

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
    nGain.connect(ctx.destination);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);

    noise.start(now);
    osc.start(now);
    osc.stop(now + dur);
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
    gain.connect(ctx.destination);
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
      gain.connect(ctx.destination);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(ctx.destination);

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
    gain.connect(ctx.destination);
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
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
    });
  }
}

export const sfx = new SoundEngine();

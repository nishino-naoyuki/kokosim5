import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** 音声の時計を手で進める、にせの Web Audio。鳴らした音と、止めた時刻を記録する */
class FakeSource {
  buffer: { url: string } | null = null;
  startAt = NaN;
  loop = false;
  stopAt = Infinity;
  onended: (() => void) | null = null;
  gain: FakeGain | null = null;
  connect(g: FakeGain) { this.gain = g; }
  start(at = clock.now) { this.startAt = at; if (this.buffer?.url) clock.sources.push(this); }
  stop(at = clock.now) { this.stopAt = at; }
}
class FakeGain {
  ramps: number[] = [];
  gain = { value: 1, setValueAtTime: () => undefined, linearRampToValueAtTime: (_: number, at: number) => { this.ramps.push(at); }, exponentialRampToValueAtTime: () => undefined };
  connect() {}
}
const clock = { now: 10, sources: [] as FakeSource[] };
class FakeContext {
  state = 'running';
  sampleRate = 48000;
  destination = {};
  get currentTime() { return clock.now; }
  createBufferSource() { return new FakeSource(); }
  createGain() { return new FakeGain(); }
  createBuffer() { return { url: '' }; }
  async decodeAudioData(b: ArrayBuffer) { return { url: new TextDecoder().decode(b) }; }
}
const config = { crowd: 'crowd.wav', bat_just_meet: 'bat_solid.wav', bat_normal: 'bat_normal.wav', bat_weak: 'bat_bunt.wav', crowd_oh: 'crowd_oh.wav', crowd_ambient: { file: 'ambient.wav', volume: 0.5 }, ump_out: { file: 'out.wav', start: 0.1 }, ump_safe: 'safe.wav' };

async function engine() {
  vi.resetModules();
  const { sfx } = await import('../src/audio/sfx');
  await sfx.loadSoundConfig();
  sfx.unlock();
  await new Promise((r) => setTimeout(r, 5));
  return sfx;
}
const of = (file: string) => clock.sources.filter((s) => s.buffer!.url.endsWith(file));

describe('会心の打球音とどよめき', () => {
  beforeEach(() => {
    Object.assign(clock, { now: 10, sources: [] });
    vi.stubGlobal('window', { AudioContext: FakeContext, addEventListener: () => undefined });
    vi.stubGlobal('document', { hidden: false, addEventListener: () => undefined });
    vi.stubGlobal('fetch', async (url: string) => ({ ok: true, json: async () => config, arrayBuffer: async () => new TextEncoder().encode(url).buffer }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('どよめきは、打球の音のちょうど0.180秒後に予約する', async () => {
    (await engine()).playJustMeet(true);
    expect(of('bat_solid.wav')).toHaveLength(1);
    expect(of('crowd_oh.wav')).toHaveLength(1);
    expect(of('crowd_oh.wav')[0].startAt - of('bat_solid.wav')[0].startAt).toBeCloseTo(0.18, 9);
  });
  it('普通の打球・バント・練習試合では、どよめかない', async () => {
    const sfx = await engine();
    sfx.playBatHit('NORMAL');
    sfx.playBatHit('WEAK');
    sfx.playJustMeet(false);
    expect(of('crowd_oh.wav')).toHaveLength(0);
    expect(['bat_normal.wav', 'bat_bunt.wav', 'bat_solid.wav'].map((f) => of(f).length)).toEqual([1, 1, 1]);
  });
  it('大歓声になったら、どよめきだけを0.12秒で消す', async () => {
    const sfx = await engine();
    sfx.playJustMeet(true);
    clock.now = 12;
    sfx.playLong('crowd');
    const [oh] = of('crowd_oh.wav');
    expect(oh.stopAt).toBeCloseTo(12.12, 9);
    expect(oh.gain!.ramps).toEqual([12.12]);
    expect(of('crowd.wav')).toHaveLength(1);
    expect(of('crowd.wav')[0].stopAt).toBe(Infinity);
  });
  it('接触の直後に飛ばす・消音・離脱すると、始まる前の予約を取り消す', async () => {
    for (const quit of ['stopJust', 'mute', 'stopLong'] as const) {
      Object.assign(clock, { now: 10, sources: [] });
      const sfx = await engine();
      sfx.playJustMeet(true);
      clock.now = 10.05;
      if (quit === 'mute') sfx.setMuted(true);
      else sfx[quit]();
      const [oh] = of('crowd_oh.wav');
      expect(oh.stopAt, quit).toBeLessThanOrEqual(oh.startAt);
    }
  });
  it('消音中は鳴らさず、次の打球では前のどよめきを残さない', async () => {
    const sfx = await engine();
    sfx.setMuted(true);
    sfx.playJustMeet(true);
    expect(clock.sources).toHaveLength(0);
    sfx.setMuted(false);
    sfx.playJustMeet(true);
    clock.now = 11;
    sfx.playJustMeet(true);
    const [first, second] = of('crowd_oh.wav');
    expect(first.stopAt).toBeLessThan(11.05);
    expect(second.stopAt).toBe(Infinity);
  });
  it('音源が読めなくても止まらない', async () => {
    vi.stubGlobal('fetch', async (url: string) => ({ ok: url.includes('config') || !url.includes('crowd_oh'), json: async () => config, arrayBuffer: async () => new TextEncoder().encode(url).buffer }));
    const sfx = await engine();
    expect(() => sfx.playJustMeet(true)).not.toThrow();
    expect(of('bat_solid.wav')).toHaveLength(1);
    expect(of('crowd_oh.wav')).toHaveLength(0);
  });
});

describe('くり返す音と、審判の声', () => {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  beforeEach(() => {
    Object.assign(clock, { now: 10, sources: [] });
    vi.stubGlobal('window', { AudioContext: FakeContext, addEventListener: () => undefined });
    vi.stubGlobal('document', { hidden: false, addEventListener: () => undefined });
    vi.stubGlobal('fetch', async (url: string) => ({ ok: true, json: async () => config, arrayBuffer: async () => new TextEncoder().encode(url).buffer }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('ざわめきは、何度呼んでも1つだけ流れ、消音を戻すと続き、試合を離れると止まったままになる', async () => {
    const sfx = await engine();
    sfx.setLoop('crowd_ambient', 1);
    sfx.setLoop('crowd_ambient', 1);
    await wait(260);
    expect(of('ambient.wav')).toHaveLength(1);
    expect(of('ambient.wav')[0].loop).toBe(true);
    sfx.setMuted(true);
    expect(of('ambient.wav')[0].stopAt).toBeLessThan(Infinity);
    sfx.setMuted(false);
    expect(of('ambient.wav')).toHaveLength(2);
    sfx.leaveScene();
    expect(of('ambient.wav')[1].stopAt).toBeLessThan(Infinity);
    sfx.setMuted(true);
    sfx.setMuted(false);
    await wait(260);
    expect(of('ambient.wav')).toHaveLength(2);
  });
  it('審判の声は重ねず、あとの判定だけを残す。ファイルのない音は鳴らさない', async () => {
    const sfx = await engine();
    sfx.play('ump_out', { channel: 'CALL' });
    await wait(80);
    sfx.play('ump_safe', { channel: 'CALL' });
    await wait(80);
    expect(of('out.wav')[0].stopAt).toBeLessThan(Infinity);
    expect(of('safe.wav')[0].stopAt).toBe(Infinity);
    const n = clock.sources.length;
    sfx.play('applause');
    await wait(80);
    expect(clock.sources).toHaveLength(n);
  });
});

describe('音量の設定', () => {
  const saved = new Map<string, string>();
  beforeEach(() => {
    saved.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) });
  });
  afterEach(() => vi.unstubAllGlobals());
  const load = async () => {
    vi.resetModules();
    return (await import('../src/audio/sfx')).sfx;
  };
  it('1つだけ変えても、ほかの種類は変わらない。次に開いても残る', async () => {
    (await load()).setVolume('CHEER', 0.2);
    const sfx = await load();
    expect((['VOICE', 'EFFECT', 'CHEER'] as const).map((k) => sfx.getVolume(k))).toEqual([1, 1, 0.2]);
  });
  it('音量が1つだった前の設定は、3つとも同じ音量で引き継ぐ', async () => {
    saved.set('kokosim5.sound.v1', JSON.stringify({ volume: 0.4, muted: true }));
    const sfx = await load();
    expect((['VOICE', 'EFFECT', 'CHEER'] as const).map((k) => sfx.getVolume(k))).toEqual([0.4, 0.4, 0.4]);
    expect(sfx.getMuted()).toBe(true);
  });
});

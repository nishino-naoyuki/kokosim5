import { CHEER_SONGS, pickSong, type SongKey } from '../src/audio/cheerSongs';
import { volumeKindOf } from '../src/audio/sfx';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { batQualityOf, callVoiceOf, catcherCaught, cheerLoopOf, mittKeyOf, standReactionOf, uiSoundOf } from '../src/audio/soundRules';

describe('応援歌', () => {
  it('同じ打席なら同じ曲、次の打席は前と違う曲で、10曲とも流れる', () => {
    let last: SongKey | null = null;
    const heard = new Set<SongKey>();
    for (let i = 0; i < 200; i++) {
      const k = pickSong(`m/${i}`, last);
      expect(k).toBe(pickSong(`m/${i}`, last));
      expect(k).not.toBe(last);
      heard.add((last = k));
    }
    expect(heard.size).toBe(10);
  });
  it('音量は「応援」で変わり、設定に曲がある', () => {
    const config = JSON.parse(readFileSync('public/sound/sound_config.json', 'utf8'));
    for (const { key } of CHEER_SONGS) expect([volumeKindOf(key), config[key]?.loop?.length]).toEqual(['CHEER', 2]);
  });
});

describe('効果音の使い分け', () => {
  it('捕球音は、99.9→100、139.9→140、149.9→150km/hで切り替わる', () => {
    expect([99.9, 100, 139.9, 140, 149.9, 150, 180].map(mittKeyOf)).toEqual(['mitt_lt100', 'mitt_100_139', 'mitt_100_139', 'mitt_140_149', 'mitt_140_149', 'mitt_150_179', 'mitt_150_179']);
    expect([NaN, Infinity, -1].map(mittKeyOf)).toEqual([null, null, null]);
  });
  it('145km/hの空振りは捕球音だけ、バントは球の速さに関係なくバントの音だけ', () => {
    const miss = { ballResult: 'SWINGING_STRIKE' } as const;
    expect([batQualityOf(miss), catcherCaught(miss), mittKeyOf(145)]).toEqual([null, true, 'mitt_140_149']);
    const bunt = { ballResult: 'IN_PLAY', inPlayOutcome: 'SAC_BUNT', tracking: { pitchSpeedKmh: 155, exitVelocityKmh: 60, isBunt: true } } as const;
    expect([batQualityOf(bunt), catcherCaught(bunt)]).toEqual(['WEAK', false]);
  });
  it('芯で捉えた打球は、アウトでも硬い音。当たり損ねと詰まった打球は弱い音', () => {
    const hit = (o: object, tracking: object) => batQualityOf({ ballResult: 'IN_PLAY', ...o, tracking });
    expect(hit({ inPlayOutcome: 'LINEOUT' }, { exitVelocityKmh: 158, trajectoryType: 'LINER' })).toBe('JUST');
    expect(hit({ inPlayOutcome: 'HR' }, { exitVelocityKmh: 144 })).toBe('JUST');
    expect(hit({}, { exitVelocityKmh: 150, trajectoryType: 'POPOUT' })).toBe('WEAK');
    expect(hit({}, { exitVelocityKmh: 110 })).toBe('WEAK');
    expect(hit({}, { exitVelocityKmh: 130 })).toBe('NORMAL');
  });
  it('死球・申告敬遠・後ろへそらした球では、捕球音を鳴らさない', () => {
    expect(catcherCaught({ ballResult: 'DEADBALL' })).toBe(false);
    expect(catcherCaught({ ballResult: 'INTENTIONAL_WALK' })).toBe(false);
    expect(catcherCaught({ ballResult: 'BALL', tracking: { loose: [{}] } as never })).toBe(false);
    expect(catcherCaught({ ballResult: 'BALL' })).toBe(true);
  });
  it('設定した音声ファイルが全部あり、音量と頭のとばしが範囲に収まる', () => {
    const config = Object.entries(JSON.parse(readFileSync('public/sound/sound_config.json', 'utf8')) as Record<string, string | { file: string; volume: number; start?: number }>);
    expect(config).toHaveLength(70);
    for (const [key, v] of config) {
      const e = typeof v === 'string' ? { file: v, volume: 1 } : v;
      expect(existsSync(`public/sound/${e.file}`), key).toBe(true);
      expect(e.volume > 0 && e.volume <= 1, key).toBe(true);
      expect((('start' in e && e.start) || 0) < 0.2, key).toBe(true);
    }
  });
  it('音量は、音声・効果音・応援の3つに分かれる', () => {
    expect((['ump_strike', 'ump_game', 'voice_mine', 'victory_shout'] as const).map(volumeKindOf)).toEqual(['VOICE', 'VOICE', 'VOICE', 'VOICE']);
    expect((['crowd', 'crowd_ambient', 'cheer_drum', 'applause', 'crowd_sigh'] as const).map(volumeKindOf)).toEqual(['CHEER', 'CHEER', 'CHEER', 'CHEER', 'CHEER']);
    expect((['bat_normal', 'mitt_lt100', 'ui_ok', 'slide', 'siren'] as const).map(volumeKindOf)).toEqual(['EFFECT', 'EFFECT', 'EFFECT', 'EFFECT', 'EFFECT']);
  });
  it('審判の声は判定と同じ。死球・本塁打・申告敬遠・エンタイトル二塁打では出さない', () => {
    expect(['STRIKE', 'SWINGING_STRIKE', 'STRIKEOUT', 'BALL', 'WALK', 'FOUL', 'OUT', 'SAFE'].map((k) => callVoiceOf(k)))
      .toEqual(['ump_strike', 'ump_strike', 'ump_strikeout', 'ump_ball', 'ump_ball', 'ump_foul', 'ump_out', 'ump_safe']);
    expect([callVoiceOf('DEADBALL'), callVoiceOf('HOMERUN'), callVoiceOf('WALK', '申告敬遠'), callVoiceOf('SAFE', 'エンタイトル二塁打')]).toEqual([null, null, null, null]);
  });
  it('スタンドは、自校の凡退にため息、相手の三振に拍手。点の入ったプレーは歓声にまかせる', () => {
    const out = { ballResult: 'IN_PLAY', inPlayOutcome: 'GROUNDOUT', outsAdded: 1, runsScored: 0 } as const;
    const k = { ballResult: 'SWINGING_STRIKE', outsAdded: 1, runsScored: 0 } as const;
    expect(standReactionOf(out, { mine: true, chance: true })).toEqual({ key: 'crowd_sigh', gain: 1 });
    expect(standReactionOf(out, { mine: true, chance: false })!.gain).toBeLessThan(1);
    expect(standReactionOf(out, { mine: false, chance: true })).toBeNull();
    expect(standReactionOf(k, { mine: false, chance: false })!.key).toBe('applause');
    expect(standReactionOf({ ...out, runsScored: 1 }, { mine: true, chance: true })).toBeNull();
    expect(standReactionOf({ ballResult: 'IN_PLAY', inPlayOutcome: 'ERROR', outsAdded: 0, runsScored: 0 }, { mine: true, chance: false })!.key).toBe('crowd_gasp');
  });
  it('応援は、得点圏に走者がいると強くなる', () => {
    expect([cheerLoopOf({}), cheerLoopOf({ b2: {} }), cheerLoopOf({ b3: {} })]).toEqual(['cheer_drum', 'cheer_chance', 'cheer_chance']);
  });
  it('画面の音は、戻る・切り替え・決定・選べないで変わり、試合を進める操作では鳴らさない', () => {
    expect([uiSoundOf('close-modal'), uiSoundOf('setup-back'), uiSoundOf('go'), uiSoundOf('ui-tab'), uiSoundOf('bench-decide'), uiSoundOf(undefined), uiSoundOf('go', true)])
      .toEqual(['ui_back', 'ui_back', 'ui_page', 'ui_page', 'ui_ok', 'ui_ok', 'ui_error']);
    for (const act of ['step-pitch', 'skip-closing', 'opening-next', 'close-modal-bg', 'advance', 'fac-buy']) expect(uiSoundOf(act), act).toBeNull();
  });
});

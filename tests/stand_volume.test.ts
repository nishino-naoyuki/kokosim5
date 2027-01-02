import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CHEER_SONGS } from '../src/audio/cheerSongs';

it('セミの声は、かすかに聞こえる程度（2度「うるさい」と言われたので、上げない）', () => {
  const config = JSON.parse(readFileSync('public/sound/sound_config.json', 'utf8'));
  expect(config.cicada.volume).toBeGreaterThan(0);
  expect(config.cicada.volume).toBeLessThanOrEqual(0.01);
});

it('甲子園の応援歌は、よく聞こえる大きさ（「100にしても聞こえない」と言われたので、下げない）', () => {
  const config = JSON.parse(readFileSync('public/sound/sound_config.json', 'utf8'));
  for (const { key } of CHEER_SONGS) expect(config[key].volume, key).toBeGreaterThanOrEqual(0.6);
});

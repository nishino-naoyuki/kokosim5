import { hash32 } from '../core/hash';

/**
 * 打者ごとに流す応援歌（public/sound/songs/）。
 * 甲子園大会（夏の選手権・春のセンバツ）では、打者が替わるたびに、この中から1曲を選ぶ。
 * 球場ビューの「試合をする」では、流す曲を自分で選べる。
 * 曲を足すときは、ここと public/sound/sound_config.json の両方に書く
 */
export const CHEER_SONGS = [
  { key: 'song_horizon', label: 'horizon' }, { key: 'song_wink', label: 'wink' }, { key: 'song_pressure', label: 'pressure' }, { key: 'song_sprint', label: 'sprint' }, { key: 'song_ska', label: 'ska' },
  { key: 'song_march', label: 'march' }, { key: 'song_sparks', label: 'sparks' }, { key: 'song_ridge', label: 'ridge' }, { key: 'song_showdown', label: 'showdown' }, { key: 'song_matsuri', label: 'matsuri' },
] as const;
export type SongKey = (typeof CHEER_SONGS)[number]['key'];
/** RANDOM＝打者ごとにおまかせ、DRUM＝今までの太鼓だけ */
export type SongChoice = SongKey | 'RANDOM' | 'DRUM';

/** その打席の曲。同じ打席なら何度呼んでも同じで、前の打者と同じ曲は続けない */
export function pickSong(atBat: string, last?: SongKey | null): SongKey {
  const list = CHEER_SONGS.map((s) => s.key).filter((k) => k !== last);
  return list[hash32(`song/${atBat}`) % list.length];
}

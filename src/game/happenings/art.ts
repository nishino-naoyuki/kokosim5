/** できごとの絵。public/events/（名前）.jpg か .png を置くと出る。絵の作り方は doc/event_image_prompts.md */
export type Tone = 'winter' | 'spring' | 'summer' | 'autumn' | 'night' | 'gold' | 'warm' | 'sky' | 'study';
export const ARTS = {
  lottery: { label: '年の瀬の宝くじ売り場', tone: 'gold' },
  'lottery-win': { label: '大当たりで大さわぎ', tone: 'gold' },
  'shopping-street': { label: '商店街からの寄付', tone: 'warm' },
  'ob-visit': { label: '卒業生が訪ねてきた', tone: 'autumn' },
  'ob-pitch': { label: '投手のOBに教わる', tone: 'autumn' },
  'ob-bat': { label: '野手のOBに教わる', tone: 'autumn' },
  'camp-summer': { label: '夏の合宿所', tone: 'summer' },
  'camp-winter': { label: '冬の合宿所', tone: 'winter' },
  'sports-day': { label: '体育祭', tone: 'sky' },
  kindness: { label: '人助け', tone: 'warm' },
  slip: { label: '転んだ', tone: 'sky' },
  cold: { label: '風邪', tone: 'winter' },
  'winter-ground': { label: '冬の朝のグラウンド', tone: 'winter' },
  'winter-run': { label: '冬の走り込み', tone: 'winter' },
  'new-year': { label: 'お正月', tone: 'gold' },
  xmas: { label: 'クリスマスの部室', tone: 'night' },
  food: { label: 'みんなで食べる', tone: 'warm' },
  study: { label: '勉強会', tone: 'study' },
  snow: { label: '雪の日', tone: 'winter' },
  indoor: { label: '室内の練習', tone: 'study' },
  'night-sky': { label: '星空の自主練習', tone: 'night' },
  festival: { label: 'お祭りと文化祭', tone: 'warm' },
  letter: { label: '手紙と贈り物', tone: 'spring' },
  kids: { label: '少年野球教室', tone: 'sky' },
  valentine: { label: 'バレンタインデー', tone: 'spring' },
  setsubun: { label: '節分の豆まき', tone: 'winter' },
  'radar-gun': { label: 'スピードガン計測会', tone: 'sky' },
  meeting: { label: '部室の話し合い', tone: 'study' },
  animal: { label: 'グラウンドの犬', tone: 'spring' },
  rain: { label: '雨上がりのグラウンド', tone: 'sky' },
  equipment: { label: '道具の手入れ', tone: 'warm' },
  spring: { label: '桜の下の練習', tone: 'spring' },
  'rival-before': { label: 'ライバル監督と、試合の前', tone: 'sky', until: 'rain' },
  'rival-after': { label: 'ライバル監督と、試合のあと', tone: 'warm', until: 'rain' },
  'rival-new-year': { label: 'ライバル監督の、正月のあいさつ', tone: 'gold', until: 'new-year' },
} as const satisfies Record<string, Art>;
/** until は、絵が届くまで代わりに出す絵 */
interface Art { label: string; tone: Tone; until?: string }
export const artFiles = (name: ArtName): string[] => { const { until }: Art = ARTS[name]; return until ? [name, until] : [name]; };
export type ArtName = keyof typeof ARTS;

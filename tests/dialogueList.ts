import { PERSONALITY_TABLE } from '../src/core/constants';
import * as D from '../src/game/draftWords';
import { FRESHMAN_ODD_WORDS, FRESHMAN_ROLE_WORDS, FRESHMAN_WORDS } from '../src/game/filmWords';
import { A_MORE, ANSWERS } from '../src/game/hero';
import { ASKS, type AnswerKey, type HeroTone } from '../src/game/heroWords';
import { HAPPENINGS } from '../src/game/happenings/list';
import * as P from '../src/game/pressWords';
import * as R from '../src/game/rivalWords';
import * as T from '../src/game/teamWords';
import { fill } from '../src/game/wordPool';

/** 1つの蔵。need は、20年でいちばん多く使う数（毎年、すべての大会を勝ち抜いたとして） */
export interface Pool { part: string; name: string; lines: readonly string[]; need: number }
const TONE: Record<HeroTone, string> = { HOT: '熱い', CALM: '落ち着いた', SOFT: 'おっとり', JOKE: 'お調子者' };
const ASK_NAME: Record<keyof typeof ASKS, [string, number]> = {
  OPEN: ['呼び出し', 15], NEXT: ['次の試合へ', 12], WIN: ['決勝打', 7], HR: ['ホームラン', 5], HITS: ['複数安打', 8], RUN: ['打点', 7], SHUTOUT: ['完封', 6], FULL: ['完投', 6], K: ['奪三振', 8], PITCH: ['投球', 8], TEAM: ['チームの勝利', 5],
  OPEN_FINAL: ['優勝', 3], FEAT: ['続けて優勝した', 2], CAPTAIN_FEAT: ['続けて優勝した主将へ', 2], CAPTAIN: ['優勝した主将へ', 3], THANKS: ['最後のひとこと', 2], BACK: ['冗談のあとで話を戻す', 3],
};
const ANS_NAME: Record<AnswerKey, string> = { A_WIN_HIT: '決勝打', A_WIN_OTHER: '安打でない打点', A_HR: 'ホームラン', A_HITS: '複数安打', A_SHUTOUT: '完封', A_FULL: '完投', A_K: '奪三振', A_PITCH: '投球', A_TEAM: 'チームの勝利', A_NEXT: '次の試合へ', A_CHAMP: '優勝', A_FEAT: '続けて優勝した', A_CAPTAIN: '優勝した主将' };
const PLACE: Record<string, string> = { KOSHIEN: '夏、甲陽園をかけた決勝', SENBATSU: '秋、春の甲陽園が見える試合', FIRST: '全国大会の初戦', FINAL: '日本一をかけた決勝' };
const tones = (part: string, name: string, lines: Partial<Record<HeroTone, readonly string[]>>, need: number): Pool[] => Object.entries(lines).map(([t, l]) => ({ part, name: `${name}（${TONE[t as HeroTone]}）`, lines: l!, need }));

export const count = (p: Pool): number => p.lines.reduce((n, l) => n + fill(l).length, 0);

export const POOLS: readonly Pool[] = [
  ...Object.entries(FRESHMAN_WORDS).map(([k, lines]) => ({ part: '新入生の自己紹介', name: `性格：${PERSONALITY_TABLE[k as keyof typeof PERSONALITY_TABLE].label}`, lines, need: 80 })),
  ...Object.entries(FRESHMAN_ROLE_WORDS).map(([k, lines]) => ({ part: '新入生の自己紹介', name: { P: '投手', C: '捕手', IF: '内野手', OF: '外野手' }[k]!, lines, need: 60 })),
  { part: '新入生の自己紹介', name: '変わり者のひとこと', lines: FRESHMAN_ODD_WORDS, need: 60 },
  { part: '夏の背番号の発表', name: '監督が発表の前に', lines: T.NUMBER_OPEN, need: 20 },
  { part: '夏の背番号の発表', name: '監督が、入れなかった3年生へ', lines: T.NUMBER_LEFT, need: 20 },
  { part: '夏の背番号の発表', name: '入った部員が、入れなかった仲間へ', lines: T.NUMBER_PROMISE, need: 20 },
  ...Object.entries(T.HUDDLE_TALK).map(([k, lines]) => ({ part: '試合前の円陣', name: `主将の話：${PLACE[k]}`, lines, need: 40 })),
  { part: '試合前の円陣', name: '主将の呼びかけ', lines: T.HUDDLE_CALL, need: 120 },
  { part: '試合前の円陣', name: '主将の締め', lines: T.HUDDLE_ROAR, need: 120 },
  ...(Object.keys(ASKS) as (keyof typeof ASKS)[]).map((k) => ({ part: 'インタビュー：聞き手', name: ASK_NAME[k][0], lines: ASKS[k], need: ASK_NAME[k][1] * 20 })),
  // 答えは「場面の言葉＋添えるひとこと」。添えるひとことが一度ずつなので、並びが同じになることはない
  ...(Object.keys(ANSWERS) as AnswerKey[]).flatMap((k) => tones('インタビュー：選手の答え', ANS_NAME[k], ANSWERS[k], 10)),
  ...tones('インタビュー：選手の答え', '答えに添えるひとこと', A_MORE, 200),
  ...tones('甲陽園の土', '最後の夏を終えた3年生', T.SAND_LAST, 40),
  ...tones('甲陽園の土', '次がある部員', T.SAND_NEXT, 60),
  { part: '引退式', name: '監督', lines: T.RETIRE_COACH, need: 20 },
  ...tones('引退式', '主将', T.RETIRE_LAST, 20),
  { part: '引退式', name: '3年生のマネージャー', lines: T.RETIRE_MANAGER, need: 20 },
  ...tones('引退式', '後輩', T.RETIRE_JUNIOR, 20),
  ...tones('ドラフト指名の記者会見', '指名された気持ち', D.DRAFT_FEEL, 20),
  ...tones('ドラフト指名の記者会見', 'プロでの目標', D.DRAFT_AIM, 20),
  ...tones('ドラフト指名の記者会見', '感謝', D.DRAFT_THANKS, 7),
  { part: 'ドラフト指名の記者会見', name: '監督', lines: D.DRAFT_COACH, need: 7 },
  ...tones('ドラフト会議', '指名されなかった3年生', D.DRAFT_MISSED, 3),
];

const list = (lines: readonly string[]) => lines.map((l) => `- ${l}`).join('\n');
const block = (name: string, lines: readonly string[], n?: number) => `### ${name}${n === undefined ? '' : `（${n.toLocaleString('ja-JP')}通り）`}\n\n${list(lines)}\n`;
const MOOD: Record<string, string> = { LOST: '相手が負けた', WON: '相手が勝った', CLOSE: '接戦', MID: 'ふつう', WIDE: '大差', DRAW: '引き分け' };

/** doc/dialogue_list.md の中身 */
export function dialogueDoc(): string {
  const out: string[] = [
    '# セリフの一覧', '',
    '選手・監督・マネージャー・インタビューの聞き手・ライバル監督・記者会見の言葉を、場面ごとにまとめた一覧です。',
    'コードから書き出したもので、手では直しません。言葉を直したら、次の命令で書き直します（コードと違っていると `tests/dialogue_list.test.ts` が知らせます）。', '',
    '```', 'WRITE_DIALOGUE=1 npx vitest run tests/dialogue_list.test.ts', '```', '',
    '## 見かた', '',
    '- `{food}` などの `{ }` には、いちばん下の「入れかえる言葉」が入ります。1行で何通りにもなります。',
    '- `%name` などの `%` には、選手の名前・回・本数など、その試合の記録が入ります。',
    '- 使った数をセーブに残し、全部を使い切るまで同じ言葉は出ません。',
    '- 「20年で使う数」は、毎年すべての大会を勝ち抜いたとして、いちばん多く使う場合の見積もりです。', '',
    '## 数のまとめ', '', '| 場面 | 言葉 | 型の数 | 作れる言葉 | 20年で使う数 |', '| :--- | :--- | ---: | ---: | ---: |',
    ...POOLS.map((p) => `| ${p.part} | ${p.name} | ${p.lines.length} | ${count(p).toLocaleString('ja-JP')} | ${p.need} |`), '',
    'インタビューの答えは「場面の言葉」＋「添えるひとこと」でできています。場面の言葉だけを見ると、勝ち続けた20年のうちには同じものが出ることがありますが、添えるひとことが毎回違うので、答え全体が同じになることはありません。', '',
    '円陣の全員の返事は、かけ声なので同じものをくり返します。', '',
  ];
  let part = '';
  for (const p of POOLS) {
    if (p.part !== part) out.push(`## ${(part = p.part)}`, '');
    out.push(block(p.name, p.lines, count(p)));
  }
  out.push('## ドラフト指名の記者会見：記者の質問', '', block('気持ちを聞く', D.DRAFT_ASK.FEEL), block('目標を聞く', D.DRAFT_ASK.AIM), block('感謝を聞く', D.DRAFT_ASK.THANKS));
  out.push('## 日本代表の監督の記者会見', '', block('はじめのあいさつ', P.PRESS_GREET), block('大会への思い', P.PRESS_AIM), block('名前を読み上げる前', P.PRESS_CALL), block('記者の質問 → 監督の答え', P.PRESS_ASK.map(([a, b]) => `${a} → ${b}`)), block('締めのあいさつ', P.PRESS_CLOSE));
  out.push('## ライバル監督', '', '監督の気質（熱い・静か・くせもの・おおらか）ごとに分かれます。', '');
  const byTemper = (name: string, x: Record<R.Temper, readonly string[]>) => R.TEMPERS.forEach((t) => out.push(block(`${name}（${R.TEMPER_LABELS[t]}）`, x[t])));
  byTemper('ライバルになった日', R.RIVAL_FIRST); byTemper('ライバルになった日の約束', R.RIVAL_VOW); byTemper('試合の前', R.RIVAL_BEFORE);
  for (const [k, v] of Object.entries(R.RIVAL_AFTER)) {
    if (k === 'DRAW') byTemper('試合のあと・引き分け', v as typeof R.RIVAL_FIRST);
    else for (const [g, x] of Object.entries(v)) byTemper(`試合のあと・${MOOD[k]}・${MOOD[g]}`, x as typeof R.RIVAL_FIRST);
  }
  byTemper('活躍した選手をほめる', R.RIVAL_PRAISE); byTemper('別れぎわ', R.RIVAL_BYE); byTemper('正月のあいさつ', R.RIVAL_NEW_YEAR); byTemper('正月の教え', R.RIVAL_HINT);
  out.push('## できごとの始まりの文', '', '`[朝の|昼の]` は、どれか1つを選びます。結果の文は `src/game/happenings/` の各ファイルにあります。', '');
  for (const h of HAPPENINGS) if (Array.isArray(h.open) && h.open.length) out.push(block(h.title, h.open as readonly string[]));
  out.push('## 入れかえる言葉', '', ...(['food', 'sweet', 'animal', 'thing', 'who', 'kin', 'place', 'drill', 'play', 'school', 'hobby', 'virtue', 'num', 'yrs', 'time', 'body', 'luck'] as const).map((k) => `- \`{${k}}\`：${fill(`{${k}}`).join('、')}`), '');
  return out.join('\n');
}

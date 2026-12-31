/**
 * 大会ガイドの言い回し。新聞や専門誌の展望のように、戦力を言葉で書く。
 * 総合力・ランク・能力値などのゲームの数字は出さない（球速・成績・出場回数のような、現実にもある数字だけを使う）。
 */
import { pitchVelocity } from '../core/abilities';
import { overall } from '../core/lineup';
import { pitchTypesOf } from '../core/pitchTypes';
import { Rng } from '../core/rng';
import type { SchoolPowers } from '../core/schoolPower';
import type { Player } from '../core/types';
import type { NotedMan } from './ownNote';

export const speedOf = (p: NotedMan): number => Math.round(pitchVelocity(p.abilities.arm, p.abilities.form, p.traits));
export const levelOf = (p: NotedMan): number => overall(p as Player);
export const POS_WORD: Record<string, string> = { P: '投手', C: '捕手', '1B': '一塁手', '2B': '二塁手', '3B': '三塁手', SS: '遊撃手', LF: '左翼手', CF: '中堅手', RF: '右翼手', DH: '指名打者' };

/** 選手ごとに決まった言い回しを選ぶ。同じ選手は、どの記事でも同じ呼び方になる */
const fixed = <T>(p: NotedMan, key: string, options: readonly T[]): T => new Rng(`word/${p.id}/${key}`).pick(options);
/** 持ち球（ストレートのほか） */
export const ballsOf = (p: NotedMan): string[] => pitchTypesOf(p as Player).slice(1);

type Skill = 'power' | 'contact' | 'eye' | 'speed' | 'arm' | 'fielding';
const SKILLS: readonly Skill[] = ['power', 'contact', 'eye', 'speed', 'arm', 'fielding'];
const SKILL_WORD: Record<Skill, readonly string[]> = {
  power: ['長打力', '飛距離', 'スイングの力強さ'], contact: ['ミートのうまさ', '確実性の高い打撃', 'バットコントロール'], eye: ['選球眼', '打席での粘り'],
  speed: ['足の速さ', '走塁の鋭さ'], arm: ['肩の強さ', '力強い送球'], fielding: ['守備の確かさ', '球際の強さ'],
};
const SKILL_TAG: Record<Skill, readonly string[]> = {
  power: ['一発のある長距離砲', '豪快な一振りが魅力の大砲', '飛距離が自慢の強打者', '長打で流れを変える主砲', '打線の核となる強打者'],
  contact: ['巧打が光る好打者', '広角に打ち分ける巧打者', 'ヒットを量産する安打製造機', 'バットに当てる技術が高い好打者', '三振の少ない巧打者'],
  eye: ['球をよく見て出塁する巧打者', '選球眼の良いつなぎ役', '打席で粘れるくせ者', '好球を逃さない好打者'],
  speed: ['足で流れを変える俊足', '次の塁を狙う快足の持ち主', '塁上で相手を揺さぶる韋駄天', '内野安打も稼ぐ俊足'],
  arm: ['強肩で走者を止める守備の要', '矢のような送球を見せる強肩', '肩の強さが際立つ守備の要'],
  fielding: ['球際に強い守りの名手', '堅実な守りでチームを支える名手', '守備範囲の広い守りの要', 'グラブさばきが光る名手'],
};
/** 得意な順 */
export const skillsOf = (p: NotedMan): Skill[] => [...SKILLS].sort((x, y) => p.abilities[y] - p.abilities[x]);
const allRound = ({ abilities: a }: NotedMan): boolean => Math.min(a.power, a.contact, a.speed) >= Math.max(64, Math.max(a.power, a.contact, a.speed) - 7);

/** 選手の見出しと、ひとこと */
export function manText(p: NotedMan): { tag: string; text: string } {
  const a = p.abilities;
  if (p.position === 'P') {
    const v = speedOf(p);
    const arm = p.throws === 'L' ? '左腕' : '右腕';
    const ball = fixed(p, 'ball', ballsOf(p).length ? ballsOf(p) : ['変化球']);
    const tag = p.monster ? `怪物と騒がれる${arm}`
      : v >= 150 ? fixed(p, 'tag', [`最速${v}キロの本格派${arm}`, `最速${v}キロを誇る剛球${arm}`, `${v}キロの速球で押す${arm}`, `球威十分の${v}キロ${arm}`, `最速${v}キロのパワー型${arm}`])
      : v >= 145 ? fixed(p, 'tag', [`最速${v}キロの本格派${arm}`, `最速${v}キロの速球派${arm}`, `${v}キロの直球が武器の${arm}`, `力のある直球を投げ込む最速${v}キロ${arm}`])
      : a.breaking >= 65 && a.breaking >= a.control ? fixed(p, 'tag', [`変化球が光る${arm}`, `${ball}が武器の${arm}`, `切れ味鋭い${ball}で勝負する${arm}`, `多彩な球種を操る${arm}`])
      : a.control >= 62 ? fixed(p, 'tag', [`制球の良い${arm}`, `コーナーを丁寧に突く${arm}`, `四球で崩れない${arm}`, `抜群の制球で打者を料理する${arm}`])
      : a.stamina >= 68 ? fixed(p, 'tag', [`スタミナ自慢の${arm}`, `長い回を任せられる${arm}`, `終盤まで球威の落ちない${arm}`])
      : v >= 138 ? fixed(p, 'tag', [`最速${v}キロの${arm}`, `${v}キロの直球と${ball}で組み立てる${arm}`])
      : fixed(p, 'tag', [`打たせて取る${arm}`, `緩急で勝負する${arm}`, `粘りの投球が身上の${arm}`, `${ball}でタイミングを外す${arm}`]);
    const good = ([['変化球の切れ', a.breaking], ['制球力', a.control], ['長い回を投げる体力', a.stamina], ['走者を背負ってからの粘り', a.guts]] as const)
      .filter(([, n]) => n >= 60).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([n]) => n);
    const fast = tag.includes('キロ');
    const strong = !good.length ? '' : fast ? fixed(p, 'good', [`${good.join('と')}も武器になる。`, `${good.join('と')}も兼ね備える。`, `球速だけでなく、${good.join('と')}も光る。`])
      : fixed(p, 'good', [`${good.join('と')}が武器になる。`, `${good.join('と')}で試合をつくる。`, `${good.join('と')}には定評がある。`]);
    const worry = a.control < 45 ? fixed(p, 'bad', ['四球を減らせるかが鍵。', '制球が定まれば、手がつけられない。', '立ち上がりの制球に注目したい。'])
      : a.stamina < 42 ? fixed(p, 'bad', ['終盤の球威が課題。', '継投の時期が鍵になる。']) : ballsOf(p).length >= 3 ? fixed(p, 'balls', [`持ち球は${ballsOf(p).join('、')}。`, '', `決め球は${ball}。`]) : '';
    return { tag, text: `${fast ? '' : `直球は最速${v}キロ。`}${strong}${worry}` };
  }
  const order = skillsOf(p);
  const good = order.slice(0, 2).map((k) => fixed(p, k, SKILL_WORD[k]));
  const tag = p.monster ? '怪物と騒がれる強打者'
    : allRound(p) ? fixed(p, 'tag', ['走攻守そろった万能選手', '三拍子そろった好選手', '走攻守のすべてで魅せる中心選手', '打って走れて守れる万能型'])
    : p.position === 'C' && order.slice(0, 3).includes('arm') && order.slice(0, 3).includes('power') ? fixed(p, 'tag', ['強肩強打の扇の要', '打てて守れる強肩の司令塔'])
    : fixed(p, 'tag', SKILL_TAG[order[0]]);
  const more = a.contact < 48 && a.power >= 60 ? fixed(p, 'more', ['当たれば飛ぶが、確実性が課題。', '粗さは残るが、一発の怖さがある。'])
    : a.speed >= 70 && a.power < 55 ? fixed(p, 'more', ['塁に出ると、相手には厄介な存在だ。', '出塁すれば、一気に好機が広がる。'])
    : a.power >= 72 ? fixed(p, 'more', ['一振りで試合の流れを変えられる。', '甘い球を見逃さず、スタンドまで運ぶ。', '走者をためて迎えたい打者だ。', '相手投手にとっては、最も怖い打者になる。'])
    : a.contact >= 70 ? fixed(p, 'more', ['追い込まれても、簡単には終わらない。', '難しい球にも食らいつく。', '好機でも、きっちり仕事をする。'])
    : a.eye >= 68 ? fixed(p, 'more', ['四球を選び、打線をつなぐ。', '際どい球を見極め、好機をつくる。']) : '';
  return { tag, text: `${fixed(p, 'lead', [`${good.join('と')}が持ち味。`, `${good.join('と')}に優れる。`, `${good[0]}に加え、${good[1]}も光る。`, `魅力は、${good.join('と')}。`])}${more}` };
}

/** 打線の紹介で使う。守りの名手の見出しは付けない */
const bat = (p: NotedMan): string => (!p.monster && !allRound(p) && ['arm', 'fielding'].includes(skillsOf(p)[0]) ? who(p) : whole(p));

const nameOf = (p: NotedMan): string => `${p.name.family}${p.name.given}`;
/** 「小林晃平（2年・二塁手）」 */
export const who = (p: NotedMan): string => `${nameOf(p)}（${p.grade}年${p.position === 'P' ? '' : `・${POS_WORD[p.position]}`}）`;
/** 「最速150キロの本格派右腕・斉藤海翔（2年）」 */
export const whole = (p: NotedMan): string => `${manText(p).tag}・${who(p)}`;

/** 前の大会の成績「春の県大会で優勝」を、文の途中・文の終わり・校名の前に置く形にする */
const turnPast = (s: string, win: string, second: string, top: string): string => s.replace(/で優勝$/, win).replace(/で準優勝$/, second).replace(/で([48]強)$/, top);
export const pastAnd = (s: string): string => turnPast(s, 'を制し', 'で準優勝し', 'で$1に入り');
export const pastEnd = (s: string): string => turnPast(s, 'を制した', 'で準優勝した', 'で$1に入った');
export const pastMod = (s: string): string => turnPast(s, 'を制した', '準優勝の', '$1の');

export interface Side {
  powers: SchoolPowers;
  men: readonly NotedMan[];
}
/** 出場校の中での位置。TOP は指折り、GOOD は上のほう */
type Rate = 'TOP' | 'GOOD' | 'LOW';

export interface Words {
  /** 同じ言い方が続かないように、順番に使う */
  say: (key: string, options: readonly string[]) => string;
  rate: (t: Side, k: keyof SchoolPowers) => Rate;
  pitching: (t: Side) => string;
  batting: (t: Side) => string;
  /** ブロックの展望で使う、その学校の強みの一文。school は校名 */
  edge: (t: Side, school: string) => string;
  /** 守りと足。書くほどのことがなければ '' */
  rest: (t: Side) => string;
  /** 校名の前に置く、ひとことの特徴。plain なら選手の名前を入れない */
  trait: (t: Side, plain?: boolean) => string;
}

/** 1つの記事で使う言い回し。seed は大会ごとの文字。年が変わると次の言い回しから始めるので、同じ大会で2年続けて同じ書き出しにならない */
export function wordsOf(teams: readonly Side[], seed: string, year: number): Words {
  const turn = new Map<string, number>();
  const say = (key: string, options: readonly string[]): string => {
    const i = turn.get(key) ?? new Rng(`say/${seed}/${key}`).int(0, options.length - 1) + year;
    turn.set(key, i + 1);
    return options[i % options.length];
  };
  const rate = (t: Side, k: keyof SchoolPowers): Rate => {
    const over = teams.filter((x) => x.powers[k] > t.powers[k]).length;
    return over < Math.min(5, Math.max(1, teams.length * 0.15)) ? 'TOP' : over < teams.length * 0.4 ? 'GOOD' : 'LOW';
  };
  const pitchers = (t: Side) => t.men.filter((p) => p.position === 'P');
  const hitters = (t: Side) => t.men.filter((p) => p.position !== 'P');

  const pitching = (t: Side): string => {
    const [a, b] = pitchers(t);
    if (!a) return '';
    const r = rate(t, 'pitching');
    if (b && Math.abs(levelOf(a) - levelOf(b)) <= 4) {
      return r === 'TOP' ? say('P2T', [`${whole(a)}と、${manText(a).tag === manText(b).tag ? who(b) : whole(b)}の二枚看板は、出場校でも屈指。`, `${whole(a)}に${who(b)}が控え、投手陣の層が厚い。`, `投手陣は${whole(a)}、${who(b)}と力のある2人がそろい、連戦にも不安が少ない。`, `${whole(a)}と${who(b)}。どちらが先発しても、相手は簡単に点を取れない。`, `${whole(a)}がいて、さらに${who(b)}が控える。投手力は全体でも上位だ。`])
        : r === 'GOOD' ? say('P2G', [`${whole(a)}と${who(b)}の継投で試合をつくる。`, `投手陣は、${whole(a)}と${who(b)}の2人が柱になる。`, `${who(a)}、${who(b)}と計算の立つ投手が2人いるのは心強い。`, `${whole(a)}が先発し、${who(b)}が後ろに控える形で接戦に持ち込む。`, `${whole(a)}と${who(b)}が競い合い、投手陣に厚みが出てきた。`])
        : say('P2L', [`投手陣は、${who(a)}と${who(b)}の継投でしのぎたい。`, `${who(a)}、${who(b)}の2人で、どこまで失点を抑えられるか。`, `投手陣に絶対的な柱はなく、${who(a)}と${who(b)}の使い分けが鍵になる。`, `${who(a)}から${who(b)}へつなぐ形をつくれるか。早めの継投も考えられる。`, `投手は${who(a)}と${who(b)}が中心。総力戦で乗り切りたい。`]);
    }
    return r === 'TOP' ? say('P1T', [`${whole(a)}は、出場校でも屈指の好投手だ。`, `エースは${whole(a)}。簡単には点を許さない。`, `${whole(a)}がマウンドに立てば、大崩れは考えにくい。`, `マウンドには${whole(a)}がいる。1点を守る試合になれば強い。`, `${whole(a)}の存在が大きく、相手打線は苦労しそうだ。`, `大黒柱は${whole(a)}。この投手から何点取れるか、相手は頭を悩ませる。`])
      : r === 'GOOD' ? say('P1G', [`${whole(a)}がエースとしてチームを支える。`, `投手陣の軸は、${whole(a)}。`, `先発の柱は${whole(a)}で、序盤から主導権を握りたい。`, `投手陣を引っ張るのは${whole(a)}。安定した投球で流れを呼び込む。`, `${whole(a)}が試合をつくり、終盤勝負に持ち込む。`, `投げては${whole(a)}が頼りになる。`])
      : say('P1L', [`${whole(a)}の踏ん張りが鍵を握る。`, `投手陣は${who(a)}の負担が大きく、2番手以降の台頭が待たれる。`, `エース${who(a)}の出来が、勝敗を左右しそうだ。`, `マウンドを託されるのは${who(a)}。粘って接戦に持ち込みたい。`, `${whole(a)}を、守備陣がどこまでもり立てられるか。`, `失点を計算できる投手がほしい。まずは${who(a)}に期待がかかる。`]);
  };
  const batting = (t: Side): string => {
    const [a, b] = hitters(t);
    if (!a) return '';
    const r = rate(t, 'batting');
    const lead = bat(a);
    const two = b ? `${lead}と${who(b)}` : lead;
    return r === 'TOP' ? say('BT', [`打線は強力で、${two}が引っ張る。`, `攻撃力が高く、${two}が得点源になる。`, `${two}を中心に、一度つながると止まらない打線だ。`, `打線の破壊力は十分で、${lead}が中心に座る。`, `打っては${two}が中軸に座り、どこからでも点が取れる。`, `${two}と続く打線は、相手投手に息をつかせない。`, `打線の迫力は出場校でも上位。${lead}の前に走者を置きたくない。`])
      : r === 'GOOD' ? say('BG', [`打線は、${two}が軸になる。`, `攻撃では、${lead}が頼れる存在だ。`, `${two}の前に走者をためて、得点につなげたい。`, `打線の中心は、${lead}。`, `攻めては、${lead}の一本で流れをつかむ。`, `${two}がかみ合えば、大量点も狙える。`, `得点の形は、${two}に回すこと。`])
      : say('BL', [`得点力が課題で、${lead}の一打にかかる期待は大きい。`, `攻撃は、${who(a)}の前にどれだけ走者を出せるか。`, `大量点は望みにくく、${who(a)}を中心に少ない好機を生かしたい。`, `打線は${who(a)}が頼みの綱。小技も絡めて1点を取りにいく。`, `強打のチームではないが、${who(a)}の前に好機をつくれば面白い。`, `${who(a)}に続く打者が出てくるか。打線の底上げが鍵になる。`]);
  };
  const edge = (t: Side, school: string): string => {
    const [ace, man] = [pitchers(t)[0], hitters(t)[0]];
    if (ace && (!man || t.powers.pitching >= t.powers.batting)) {
      return rate(t, 'pitching') === 'TOP' ? say('EPT', [`${school}は${whole(ace)}が安定し、大崩れは考えにくい。`, `${school}の${whole(ace)}は、簡単には点を許さない。`, `${school}は${whole(ace)}を中心に、投手陣の厚みで上回る。`, `${school}は、${whole(ace)}から点を奪うのが難しい。`, `${school}は${whole(ace)}がいて、接戦に強い。`])
        : say('EP', [`${school}は${whole(ace)}を軸に、守り勝つ形をつくりたい。`, `${school}は、${whole(ace)}の出来が鍵を握る。`, `${school}は${whole(ace)}が試合をつくれるか。`, `${school}は${whole(ace)}が先発の柱になる。`, `${school}は、${whole(ace)}の粘りに勝機を見いだす。`, `${school}は${whole(ace)}に、早めの援護点を届けたい。`]);
    }
    if (!man) return '';
    return rate(t, 'batting') === 'TOP' ? say('EBT', [`${school}は${bat(man)}を中心に、打線の破壊力がある。`, `${school}は打線が強力で、${bat(man)}が得点源になる。`, `${school}の打線は切れ目がなく、${bat(man)}が引っ張る。`, `${school}は、${bat(man)}を軸に打ち勝つ力がある。`, `${school}は${bat(man)}ら、長打も小技もある打者が並ぶ。`])
      : say('EB', [`${school}は、${bat(man)}が打線を引っ張る。`, `${school}は、${bat(man)}を中心に得点を重ねたい。`, `${school}は、${bat(man)}の一打で流れをつかみたい。`, `${school}は${bat(man)}の前に走者をためたい。`, `${school}は、${bat(man)}のバットに期待がかかる。`, `${school}は${bat(man)}が打てば、勢いに乗る。`]);
  };
  const rest = (t: Side): string => {
    const [d, s] = [rate(t, 'defense'), rate(t, 'running')];
    if (d === 'TOP' && s === 'TOP') return say('DS', ['守りも足も鍛えられ、隙がない。', '堅い守備に加えて、足でも揺さぶれる。', '守備と走塁の完成度も高く、接戦でものを言いそうだ。']);
    if (d === 'TOP') return say('D', ['守りも堅く、ロースコアの展開は望むところだ。', '鍛えられた守備が、投手を助ける。', '内外野とも守りが堅く、ミスから崩れる心配は少ない。', '堅守はチームの持ち味で、終盤の1点差も守り切れる。', '守備の乱れが少なく、相手に流れを渡さない。']);
    if (s === 'TOP') return say('S', ['足を使った攻めも武器になる。', '機動力があり、塁に出ると相手は落ち着かない。', '次の塁を狙う積極的な走塁も見どころだ。', '盗塁や走塁で、相手の守りを揺さぶる。', '一つの安打で先の塁まで進む走塁に、目を引かれる。']);
    if (d === 'LOW' && t.powers.defense <= Math.max(t.powers.batting, t.powers.pitching) - 3) return say('DL', ['守りのミスを減らせるかが、勝ち上がりの条件になる。', '守備の安定が、上へ進むための課題だ。', '失策を減らして、投手を助けたい。', '守りから崩れないことが、第一の条件になる。']);
    return '';
  };
  const trait = (t: Side, plain = false): string => {
    const p = t.powers;
    const best = (['pitching', 'batting', 'defense', 'running'] as const).reduce((x, k) => (p[k] > p[x] ? k : x));
    const ace = pitchers(t)[0];
    const slugger = hitters(t)[0];
    if (Math.max(p.batting, p.defense, p.pitching) - Math.min(p.batting, p.defense, p.pitching) <= 1 && rate(t, 'pitching') !== 'LOW' && rate(t, 'batting') !== 'LOW') return say('TA', ['投打に穴の少ない', '攻守のバランスが良い', '投打のかみ合う', '大きな弱点の見当たらない', '投手力と打力を兼ね備えた']);
    if (plain && best === 'pitching') return say('TPP', ['投手力が自慢の', '投手を中心に守り勝つ', '堅い試合運びの', '投手陣に自信を持つ', 'ロースコアの戦いに強い']);
    if (plain && best === 'batting') return say('TBP', ['打線に力のある', '攻撃力が売りの', '打ち勝つ野球の', '強打を前面に出す', '打線の勢いで押し切る']);
    if (best === 'pitching' && ace) return say('TP', [`${whole(ace)}を擁する`, `エース${who(ace)}が柱の`, `${whole(ace)}が引っ張る`, `${whole(ace)}に試合を託す`]);
    if (best === 'batting' && slugger) return say('TB', [`${bat(slugger)}を擁する`, `${bat(slugger)}が打線を引っ張る`, '打線に力のある', '強打が看板の']);
    if (best === 'running') return say('TS', ['足を絡めた攻めが持ち味の', '機動力のある', '走塁で相手を揺さぶる', '足を生かした攻めの']);
    return say('TD', ['堅い守りが身上の', '守りからリズムをつくる', '守り勝つ野球の', '守備からリズムを呼び込む', '堅守が光る']);
  };
  return { say, rate, pitching, batting, edge, rest, trait };
}

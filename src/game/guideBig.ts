/**
 * 甲子園のガイドの特集「BIG3」「BIG4」。ほかの選手よりとびぬけた選手が、3人か4人そろった大会だけに載る。
 * 選ぶのに使うのは能力だけで、これからの試合の結果は使わない。能力の数字は記事に出さない。
 */
import { ballsOf, levelOf, manText, pastEnd, POS_WORD, skillsOf, speedOf, type Words } from './guideWords';
import type { NotedMan } from './ownNote';

export interface BigMan {
  school: string;
  player: NotedMan;
  role: 'P' | 'F';
  tag: string;
  text: string;
  /** 地方大会の成績。あとから書き足す */
  record: string;
  /** 大きく出す見出し */
  copy: string;
  body: string[];
  /** 選手データの表 */
  data: [string, string][];
}
export interface BigStory {
  /** 「BIG3」「投手BIG4」 */
  name: string;
  headline: string;
  lead: string[];
  men: BigMan[];
  /** 直接対決の読み */
  duel: string;
  close: string;
}
export interface BigEntry {
  school: string;
  player: NotedMan;
  past: string[];
  /** 「2年連続3回目の出場」 */
  entry: string;
  first: string;
}

/** 後ろの選手と、これだけ離れていれば「とびぬけている」とみる（総合の点） */
const GAP = { ALL: 1.3, ROLE: 2 };
/** 続く10人の平均との差 */
const AHEAD = 3;
/** 大会の中で上位なだけでは足りない。春は学年が1つ下なので、低くする */
const FLOOR = { SUMMER: 89, SPRING: 88 };

/** とびぬけた3人か4人。いなければ null */
export function bigOf<T extends { player: NotedMan }>(all: readonly T[], cup: 'SUMMER' | 'SPRING'): { name: string; list: T[] } | null {
  const best = (list: readonly T[], gap: number): T[] | null => {
    const sorted = [...list].sort((a, b) => levelOf(b.player) - levelOf(a.player) || a.player.id.localeCompare(b.player.id));
    const v = sorted.map((x) => levelOf(x.player));
    const fit = [3, 4].filter((n) => {
      const next = v.slice(n, n + 10);
      return next.length === 10 && v[n - 1] >= FLOOR[cup] && v[n - 1] - v[n] >= gap && v[n - 1] - next.reduce((a, b) => a + b, 0) / 10 >= AHEAD;
    }).sort((a, b) => v[b - 1] - v[b] - (v[a - 1] - v[a]))[0];
    return fit ? sorted.slice(0, fit) : null;
  };
  const isP = (x: T) => x.player.position === 'P';
  const list = best(all, GAP.ALL) ?? best(all.filter(isP), GAP.ROLE) ?? best(all.filter((x) => !isP(x)), GAP.ROLE);
  return list && { name: `${list.every(isP) ? '投手' : list.some(isP) ? '' : '強打者'}BIG${list.length}`, list };
}

const at = (id: string): string => `[[${id}]]`;
const nameOf = (p: NotedMan): string => `${p.name.family}${p.name.given}`;
const HANDS = { R: '右', L: '左', S: '両' } as const;

export function writeBig(name: string, list: readonly BigEntry[], words: Pick<Words, 'say'>, no: { label: string; year: number; fastest: number; meet: (a: string, b: string) => string | null }): BigStory {
  const { say } = words;
  const n = list.length;
  const people = list.map((x) => `${at(x.school)}の${nameOf(x.player)}`);

  const man = (x: BigEntry): BigMan => {
    const p = x.player;
    const a = p.abilities;
    const s = at(x.school);
    const v = speedOf(p);
    const [first, second, third] = skillsOf(p);
    const pitcher = p.position === 'P';
    const arm = p.throws === 'L' ? '左腕' : '右腕';
    const young = p.grade < 3;
    const balls = ballsOf(p);
    const body: string[] = [];
    let copy: string;
    if (pitcher) {
      copy = p.monster ? say('BC0', [`5年に1人の怪物${arm}`]) : v >= no.fastest ? `出場校最速　${v}キロ${arm}` : v >= 150 ? say('BC1', [`うなる${v}キロ　世代を引っ張る${arm}`, `${v}キロの衝撃　ねじ伏せる${arm}`, `真っ向勝負の${v}キロ${arm}`])
        : a.breaking >= a.control ? say('BC2', [`打者を惑わす、切れ味の${arm}`, `分かっていても打てない${arm}`]) : say('BC3', [`針の穴を通す、精密な${arm}`, `隙を見せない、完成された${arm}`]);
      body.push([
        v >= 150 ? say('BP1', [`最速${v}キロの直球が、低めから浮き上がるように捕手のミットを突く。`, `直球は最速${v}キロ。打者は、狙っていても差し込まれる。`, `最速${v}キロ。力だけで空振りを奪える投手は、そう多くない。`])
          : say('BP2', [`直球の最速は${v}キロ。数字以上に、打者は差し込まれる。`, `最速${v}キロの直球を、内と外へ投げ分ける。`]),
        balls.length ? say('BP3', [`${balls.join('、')}も交え、追い込んでからの攻め方が多彩だ。`, `そこに${balls.join('、')}が加わり、的を絞らせない。`, `変化球は${balls.join('、')}。どの球でもストライクが取れる。`]) : '',
      ].join(''));
      body.push([
        a.control >= 70 ? say('BP4', ['四球から崩れる心配が少なく、球数も抑えられる。', '制球が良く、走者を出しても慌てない。']) : a.control < 55 ? say('BP5', ['課題は制球。ストライクが先行すれば、攻略は難しい。', '荒れ球も持ち味のうちだが、四球が続くと苦しくなる。']) : '',
        a.stamina >= 70 ? say('BP6', ['終盤になっても球の力は落ちず、1試合を1人で投げ切る体力がある。', '長い回を任せられ、連戦でも頼りになる。']) : a.stamina < 55 ? say('BP7', ['長い回を投げるときの、終盤の球威が鍵になる。', '継投のタイミングも、見どころの一つだ。']) : '',
        a.guts >= 70 ? say('BP8', ['走者を背負うほど、投球に力がこもる。', 'ピンチの場面で、もう一段上の球を見せる。']) : '',
      ].join(''));
    } else {
      copy = p.monster ? '5年に1人の怪物スラッガー'
        : a.power >= 80 && first === 'power' ? say('BF1', ['一振りで球場の空気を変える大砲', '大志園の空へ　規格外の長打力', 'フェンスを越える、世代の主砲']) : first === 'contact' ? say('BF2', ['どの球も芯でとらえる打撃職人', '抑える方法が見つからない好打者'])
        : first === 'speed' ? say('BF3', ['塁に出れば、止まらない', '足で試合を動かす男']) : first === 'eye' ? say('BF4', ['ボール球を振らない、静かな強打者', '勝負を焦らない打席の支配者']) : say('BF5', ['攻守で魅せる、完成された逸材', '守りでも打撃でも主役になれる']);
      const strong: Record<string, readonly string[]> = {
        power: ['打球の速さと飛距離は、高校生の中で際立つ。', '振り切ったときの打球は、逆方向でも伸びていく。', '甘く入れば、一振りでスタンドまで運ぶ。'],
        contact: ['速い球にも緩い球にも、バットの芯が合う。', '追い込まれてからも、ヒットにする技術がある。', '打ち損じが少なく、好投手からも安打を重ねる。'],
        eye: ['際どい球を見送れるので、投手は勝負を急がされる。', '打席での落ち着きは、3年生の中でも目立つ。', 'ボール球に手を出さず、自分の打てる球を待てる。'].filter((t) => !young || !t.includes('3年生')),
        speed: ['一塁を回る速さは一級品で、単打が二塁打になる。', '足も速く、出塁すれば次の塁をうかがう。', '俊足を生かした走塁も、相手には脅威だ。'],
        arm: ['肩も強く、送球だけで走者の足を止める。', '守っては、強い送球で先の塁を許さない。'],
        fielding: ['守備も堅実で、難しい打球をさりげなくさばく。', '一歩目が速く、守備でも投手を助ける。'],
      };
      body.push([first, second].map((k) => say(`BS${k}`, strong[k])).join(''));
      body.push([say(`BS${third}`, strong[third]), a.contact < 60 && a.power >= 75 ? say('BF6', ['三振の多さが課題だが、投手には失投の許されない怖さがある。', '確実性が増せば、手のつけられない打者になる。']) : '', a.guts >= 75 ? say('BF7', ['好機で回ってくるほど、集中力が高まる。', '大事な場面での一打が期待できる。']) : ''].join(''));
    }
    const team = [
      x.past[0] ? `${s}は${pastEnd(x.past[0])}。` : `${s}は${x.entry}${x.entry.endsWith('出場') ? '' : 'の出場'}。`,
      young ? say('BY', [`まだ${p.grade}年生。ここからどこまで伸びるのかも楽しみだ。`, `${p.grade}年生でこの完成度。来年以降も、大会の主役になりうる。`])
        : say('BT3', ['最後の夏に、チームを頂点へ導けるか。', 'この選手が力を出し切れば、勝ち上がりも見えてくる。', '仲間とともに、大きな目標へ挑む。', '集大成の舞台で、持てる力をすべてぶつける。']).replace('最後の夏に', no.label.includes('夏') ? '最後の夏に' : '最上級生として'),
    ].join('');
    body.push(team);
    return {
      school: x.school, player: p, role: pitcher ? 'P' : 'F', ...manText(p), record: '', copy, body: body.filter(Boolean),
      data: [
        ['守備', POS_WORD[p.position]], ['投打', `${HANDS[p.throws]}投${HANDS[p.bats]}打`],
        ...(pitcher ? [['最速', `${v}キロ`], ['球種', ['直球', ...balls].join('・')]] as [string, string][] : []),
        ['初戦', x.first],
      ],
    };
  };

  // 直接対決。勝ち進んだときに、何回戦で当たるか
  const pairs = list.flatMap((a, i) => list.slice(i + 1).map((b) => ({ a, b, r: a.school === b.school ? null : no.meet(a.school, b.school) })));
  const order = ['1回戦', '2回戦', '3回戦', '準々決勝', '準決勝', '決勝'];
  const soon = pairs.filter((x) => x.r).sort((x, y) => order.indexOf(x.r!) - order.indexOf(y.r!))[0];
  const mates = pairs.filter((x) => x.a.school === x.b.school);
  const who = (x: BigEntry) => nameOf(x.player);
  const both = !soon ? '' : soon.a.player.position === 'P' && soon.b.player.position === 'P' ? '投げ合い' : soon.a.player.position !== 'P' && soon.b.player.position !== 'P' ? '打撃の競演' : '真っ向勝負';
  const duel = [
    ...mates.slice(0, 1).map((m) => `${who(m.a)}と${who(m.b)}は、同じ${at(m.a.school)}の仲間。1つのチームに2人がそろうのは、相手にとって大きな脅威だ。`),
    !soon ? '' : soon.r === '決勝' ? `組み合わせの上では、直接対決があるとすれば決勝。${who(soon.a)}と${who(soon.b)}の${both}が、日本一を決める舞台で実現するかもしれない。`
      : `直接対決がいちばん早いのは、${at(soon.a.school)}の${who(soon.a)}と${at(soon.b.school)}の${who(soon.b)}。${order.indexOf(soon.r!) < 1 ? '初戦から' : `両校が勝ち進めば、${soon.r}で`}${both}が見られる。`,
  ].join('');

  const kind = name.startsWith('投手') ? '投手' : name.startsWith('強打者') ? '打者' : '選手';
  return {
    name,
    headline: say('BH', [`${no.label}の主役は、この${n}人だ`, `時代をつくる${n}人　${no.year}年の「${name}」`, `${n}つの才能が、大志園にそろった`, `この${n}人を見逃すな　「${name}」が聖地へ`]),
    lead: [
      say('BL1', [`毎年のように好選手が現れる大志園だが、これほどの${kind}が${n}人も同じ大会にそろう年は、めったにない。`, `取材した関係者が、口をそろえて名前を挙げる${kind}が${n}人いる。`, `「この世代は豊作だ」。そう言われる理由は、この${n}人にある。`]) + `${people.join('、')}。本誌は、この${n}人を「${name}」と呼ぶ。`,
    ],
    men: list.map(man), duel,
    close: say('BE', [`${n}人の夏は、まだ始まっていない。最後に笑うのは誰か。それとも、${n}人を倒す新しい主役が現れるのか。`, `同じ時代に生まれた${n}人が、同じ舞台に立つ。その一球、一打を、目に焼き付けたい。`, `もちろん、野球は1人では勝てない。${n}人が仲間とどんな戦いを見せるのか、開幕が待ち遠しい。`]).replace(/の夏は/, no.label.includes('夏') ? 'の夏は' : 'の戦いは'),
  };
}

import type { Play } from '../match/highlights';
import { swingText } from '../match/highlights';
import type { PaResultTile } from '../match/types';
import type { BatLine, PitLine } from '../core/matchSim';
import type { Player } from '../core/types';
import { toneOf } from './filmWords';
import { ASKS, MORE_ANSWERS, type AnswerKey, type HeroTone } from './heroWords';
import { createVoice, type Voice } from './wordPool';

/**
 * ヒーローインタビュー。だれに聞くかも、聞くことも、テロップも、その試合の記録（打席・投球の成績）から決める。
 */
export interface HeroTurn {
  inning: number;
  /** 2文字の書き方（「中本」「四球」） */
  label: string;
  hit: boolean;
  rbi: number;
  tile?: PaResultTile;
}
export interface HeroLine {
  id: string;
  bat?: { ab: number; h: number; hr: number; rbi: number; turns: HeroTurn[] };
  pit?: { outs: number; pitches: number; faced: number; h: number; k: number; bb: number; r: number; er: number; win: number; /** 1人で投げきった */ full: boolean };
  /** 勝ち越して、そのまま勝った一打 */
  winner?: { inning: number; tile: PaResultTile; swing: ReturnType<typeof swingText>; rbi: number };
}
export interface HeroNote {
  cup: 'KOSHIEN' | 'SENBATSU';
  title: string;
  /** 「1回戦」「決勝」 */
  round: string;
  /** 決勝で勝った（屋外の台の上で聞く） */
  final: boolean;
  foe: string;
  score: [mine: number, theirs: number];
  /** 次の試合の回。優勝したら無い */
  next?: string;
  /** 続けて優勝したときの「春夏連覇」「2連覇」 */
  feat?: string;
  hero: HeroLine;
  /** 決勝だけ。主将の言葉も聞く（ヒーローが主将なら、もう1人のヒーロー） */
  second?: HeroLine;
}

/** 勝ち越したまま終わったときの、最後に勝ち越したプレー。相手の失策や暴投なら、打点が付かないこともある */
export function winningPlay(plays: readonly Play[], bottom: boolean): Play | null {
  let win: Play | null = null;
  for (const p of plays) {
    if (!p.runs) continue;
    const lead = p.lead + p.runs;
    if (p.bottom === bottom) {
      if (p.lead <= 0 && lead > 0) win = p;
    } else if (lead >= 0) win = null;
  }
  return win;
}

const batScore = (b: NonNullable<HeroLine['bat']>, w: HeroLine['winner']): number => b.rbi * 3 + b.h * 2 + b.hr * 4 + (w ? 5 : 0) + (w?.swing === 'サヨナラ' ? 6 : 0);
const pitScore = (p: NonNullable<HeroLine['pit']>): number =>
  p.outs * 0.42 + p.k * 0.5 - p.er * 2.5 - p.h * 0.3 + (p.win ? 2 : 0) + (p.full ? (p.r ? 3 : 7) : 0);

type Who = Pick<Player, 'id' | 'name'>;
/** 成績表の行（ui/boxScore.ts の BoxBatter・BoxPitcher）のうち、ここで使うところ */
export interface HeroRows {
  bat: readonly { player: Who; line: Pick<BatLine, 'ab' | 'h' | 'rbi' | 'hr'>; turns: readonly { inning: number; label: string; rbi: number; hit: boolean }[] }[];
  pit: readonly { player: Who; line: Omit<PitLine, 'games'>; faced: number }[];
}

/** 活躍した順の選手。勝った側の成績表（rows）と、その試合のプレーから選ぶ */
export function heroRanking(rows: HeroRows, plays: readonly Play[], bottom: boolean, tilesOf: (id: string) => readonly PaResultTile[]): HeroLine[] {
  const win = winningPlay(plays, bottom);
  const lines = new Map<string, HeroLine & { score: number }>();
  for (const { player, line, turns } of rows.bat) {
    const tiles = tilesOf(player.id);
    const list = turns.map((t, i): HeroTurn => ({ inning: t.inning, label: t.label, hit: t.hit, rbi: t.rbi, tile: tiles[i] }));
    const own = win?.tile && win.batter === player.name.family ? list.find((t) => t.inning === win.inning && t.tile === win.tile && t.rbi > 0) : undefined;
    const winner = own && win ? { inning: win.inning, tile: win.tile!, swing: swingText(win.lead, win.runs, win.scoreA + win.scoreB, win.over && win.bottom), rbi: own.rbi } : undefined;
    const bat = { ab: line.ab, h: line.h, hr: line.hr, rbi: line.rbi, turns: list };
    lines.set(player.id, { id: player.id, bat, ...(winner ? { winner } : {}), score: batScore(bat, winner) });
  }
  for (const { player, line, faced } of rows.pit) {
    const pit = { outs: line.outs, pitches: line.pitches, faced, h: line.h, k: line.k, bb: line.bb, r: line.r, er: line.er, win: line.win, full: rows.pit.length === 1 };
    const [old, score] = [lines.get(player.id), pitScore(pit)];
    // 投げて打った選手は、両方の働きを合わせて比べ、大きいほうの成績を見せる
    if (!old) lines.set(player.id, { id: player.id, pit, score });
    else if (score >= old.score) lines.set(player.id, { id: player.id, pit, score: score + Math.max(0, old.score) * 0.6 });
    else old.score += Math.max(0, score) * 0.6;
  }
  return [...lines.values()].sort((a, b) => b.score - a.score).map(({ score: _s, ...x }) => x);
}

// ---------------------------------------------------------------------------
// テロップ
// ---------------------------------------------------------------------------
export const inningsOf = (outs: number): string => (outs % 3 ? `${Math.floor(outs / 3) || ''}${outs >= 3 ? ' ' : ''}${outs % 3}/3` : `${outs / 3}`);

const LONG: Record<string, string> = { ゴ: 'ゴロ', 飛: 'フライ', 直: 'ライナー', 併: '併殺打', 安: '安打', 二: '2塁打', 三: '3塁打', 本: '本塁打', 邪: '邪飛', 失: '失策' };
/** 「中本」→「中 本塁打」。中継のテロップの書き方 */
export function telopLabel(t: HeroTurn): string {
  if (t.tile === 'SAC_BUNT') return '犠打';
  if (t.tile === 'SAC_FLY') return '犠牲フライ';
  const [where, kind] = [...t.label];
  return kind && '投捕一二三遊左中右'.includes(where) && LONG[kind] ? `${where}${LONG[kind]}` : t.label === '二塁' || t.label === '三塁' ? `${t.label}打` : t.label === '本塁' ? '本塁打' : t.label;
}

// ---------------------------------------------------------------------------
// 受け答え
// ---------------------------------------------------------------------------
export interface Talk { who: 'ASK' | 'HERO'; text: string }

const HIT_NAME: Partial<Record<PaResultTile, string>> = { HIT: 'ヒット', '2B': 'ツーベース', '3B': 'スリーベース', HR: 'ホームラン', SAC_FLY: '犠牲フライ', BB: 'フォアボール', HBP: 'デッドボール', GROUNDOUT: '内野ゴロ', FC: '内野ゴロ', SAC_BUNT: 'スクイズ' };
const hitName = (t: PaResultTile | undefined): string => HIT_NAME[t!] ?? '一打';
/** お調子者（JOKE）は、受け答えも自分の調子 */
type Said = Record<HeroTone, readonly string[]>;

const A_WIN_HIT: Said = {
  HOT: ['もう、絶対に打ってやると思っていました！　最高です！', 'ここで決めるんだと、思い切り振りました！', '打席に入る前から、手が震えるほど燃えていました！', 'ベンチの声が、バットに乗りました！', '来た球を、全部の力で引っぱたきました！', 'あそこで打たなきゃ、一生後悔すると思いました！'],
  CALM: ['後ろにつなぐ意識で入りました。いい所に飛んでくれて、よかったです。', '狙い球を一つに決めていました。迷わず振れたと思います。', '前の打席の配球を、頭に入れて入りました。', 'ベンチの指示どおりに、振り抜きました。', '強引にならず、センターへ返す意識でした。', '一度深く息を吸って、球だけを見ました。'],
  SOFT: ['えっと……気づいたら、体が動いていました。', '正直、あまり覚えていないんです。でも、うれしかったです。', '音が、急に静かになった気がしました。', '打った後のことは、よく覚えていません……。', '足がふわふわして、転びそうでした。', 'みんなの顔を見たら、力が抜けました。'],
  JOKE: ['打席に入る前から、このインタビューの練習をしていました！', 'バットが「今日は俺に任せろ」と言うもので、任せました！', '監督のサインは「落ち着け」でした。無視しました！', '僕の時代が来ました！　さっき来ました！', '目をつぶって振りました。……うそです、半分だけです！', 'あの球、僕に会いに来たんだと思います！'],
};
const A_WIN_OTHER: Said = {
  HOT: ['形は何でもいいから、1点を取りたかったです！', '泥くさくても点になれば、それでいいんです！', '格好なんて、どうでもよかったです！　1点が欲しかった！', '走者を返すことしか、頭にありませんでした！', 'かじりついてでも、点にするつもりでした！'],
  CALM: ['最低限の仕事はしようと、決めていました。', '1点の取り方は、ずっと練習してきました。', '走者の足を信じて、転がしました。', '欲張らずに、できることをしました。', 'あの場面の練習を、毎日していました。'],
  SOFT: ['どうにか、役に立てて……ほっとしました。', 'かっこよくはないですけど、点が入ってよかったです。', 'うまくいってくれて、よかったです……。', '地味ですけど、僕らしいと思います。', '走者が速くて、助かりました。'],
  JOKE: ['ホームランの予定でしたが、変更しました！', 'あれも、記録の上ではほぼホームランです！　違いますか！', 'いちばん地味な主役です！　覚えてください！', 'ねらいどおりです！　今、そう決めました！'],
};
const A_HR: Said = {
  HOT: ['打った瞬間、いったと思いました！　気持ちよかったです！', '夢の中みたいでした！　一生忘れません！', '手ごたえがすごくて、思わず叫びました！', 'スタンドの声が、体に響きました！', 'ダイヤモンドを回るのが、もったいなかったです！'],
  CALM: ['芯に当たったのは分かりました。あとは、入ってくれと。', '強く振ることだけを考えていました。', '甘い球を、一球で仕留められました。', '風にも、少し助けてもらったと思います。', '打ち上げず、強い打球を意識していました。'],
  SOFT: ['フェンスを越えるまで、信じられませんでした。', '走りながら、にやけてしまいました。すみません。', 'え、入ったの……と、二塁の手前で気づきました。', 'まだ、手に感触が残っています。', 'ふわっと上がって、そのまま消えました。'],
  JOKE: ['ボールに「行ってらっしゃい」と言いました！', 'ベースを一周する間に、決めポーズを3つ考えました！', 'あの球、まだ飛んでいると思います！', '僕より先に、ボールが有名になりますね！', '入った瞬間、将来の銅像の形を考えました！'],
};
const A_HITS: Said = {
  HOT: ['当たっているときは、全部打てる気がします！', '一打席ずつ、勝負のつもりで立ちました！', 'まだまだ打ち足りません！', '次の打席も、その次も、打つつもりでした！', '振れば当たる気がしていました！'],
  CALM: ['準備してきたことが、出せたと思います。', '仲間が相手投手の球を教えてくれたおかげです。', '一打席ごとに、修正ができました。', '甘い球を、見逃さなかっただけです。', 'いつもの練習どおりに振れました。'],
  SOFT: ['たまたまです。……でも、ちょっとうれしいです。', '球がよく見えていました。なんとなく、ですけど。', '数えていなかったので、今びっくりしています。', 'バットが、軽く感じました。', '当たるたびに、少しずつ落ち着きました。'],
  JOKE: ['打ちすぎて、塁の上に住所を移そうかと思いました！', '一塁の審判さんと、もう友達です！', 'バットに磁石は入っていません！　本当です！', '明日の分まで打ってしまいました！　どうしよう！'],
};
const A_SHUTOUT: Said = {
  HOT: ['最後まで、誰にもマウンドを渡したくありませんでした！', '0が並ぶたびに、力がわいてきました！', '最後の打者まで、全員を抑える気でした！', '1点もやらないと、試合の前に決めていました！', '相手の応援まで、力に変えました！'],
  CALM: ['一人ずつ、丁寧に抑えることだけを考えました。', '野手のみんなが守ってくれた、0点です。', '初回から、丁寧に低めへ集めました。', '捕手の構えた所へ、投げ続けただけです。', '走者を出しても、慌てずに投げられました。'],
  SOFT: ['途中から、数えないようにしていました。', '終わってみたら、0点でした。……よかったです。', 'スコアボードを、見ないようにしていました。', '守備のみんなに、何度も助けられました。', '終わったと気づくのに、少しかかりました。'],
  JOKE: ['0が好きなんです！　丸くて、かわいいので！', 'ホームベースに「立入禁止」と書いておきました！', '途中から、相手がかわいそうに……いえ、なりませんでした！', 'スコアボードの係の人に、楽をさせたかったです！'],
};
const A_FULL: Said = {
  HOT: ['苦しい場面もありましたが、気持ちで投げ切りました！', '最後は、腕がちぎれてもいいと思いました！', 'ピンチのたびに、燃えてきました！', 'マウンドは、俺の場所です！　譲りません！', '苦しいときほど、腕を振りました！'],
  CALM: ['取られても、最少失点でと切り替えました。', '捕手のサインを信じて、投げ込みました。', '点を取られた後の一球を、大事にしました。', '打線を信じて、我慢して投げました。', '疲れてからは、力を抜くことを意識しました。'],
  SOFT: ['疲れました……。でも、投げ切れてよかったです。', '長かったような、あっという間のような……。', 'もう、腕が上がりません……。', 'みんなが声をかけてくれて、なんとか……。', '最後のほうは、ミットしか見えていませんでした。'],
  JOKE: ['交代と言われないように、ずっと目をそらしていました！', '点をあげたのは、サービスです！　今日だけです！', 'まだ投げられます！　……うそです、肩を貸してください！', '疲れすぎて、逆に元気です！　変ですか！'],
};
const A_K: Said = {
  HOT: ['ここぞで、三振を狙いに行きました！', 'ミットをめがけて、腕を振るだけでした！', '三振を取るたびに、体が熱くなりました！', '真っすぐで、押し切りたかったです！', '空振りの音が、最高でした！'],
  CALM: ['追い込んでからの球が、決まってくれました。', '球を低めに集められたのが、大きかったです。', '早めに追い込めたので、球を選べました。', '捕手の配球が、すばらしかったです。', '高めと低めを、うまく使えました。'],
  SOFT: ['そんなに取っていたんですか。……知りませんでした。', '調子は、投げてみないと分からないので。', '夢中で、数えていませんでした……。', '気持ちよく腕が振れました。', 'みんなが笑ってくれるので、がんばれました。'],
  JOKE: ['三振の数だけ、おやつがもらえる約束なんです！', '扇風機がたくさん回って、涼しかったです！', '僕の球、恥ずかしがり屋なので、バットをよけるんです！', '指が勝手に、すごい球を投げました！　後でほめておきます！'],
};
const A_PITCH: Said = {
  HOT: ['打線が点を取ってくれると、信じて投げました！', '強い気持ちだけは、負けませんでした！', '一人ひとり、全力で向かっていきました！', '逃げずに、真ん中へ投げ込みました！', '次の投手につなぐまで、必死でした！'],
  CALM: ['ストライクを先に取れたのが、よかったと思います。', '後ろを信じて、打たせて取りました。', '四球を出さないことを、いちばんに考えました。', '一つのアウトを、丁寧に取りました。', '自分の役目を、しっかり果たせたと思います。'],
  SOFT: ['みんなが守ってくれたので、安心して投げられました。', '緊張しましたが、だんだん楽しくなりました。', 'マウンドの土が、やわらかくて好きでした。', 'ミットだけを、見るようにしました。', '最初は、足が震えていました……。'],
  JOKE: ['心がけたのは、笑顔です！　あと、ちょっとだけコントロールです！', '「打たないで」と、念じながら投げました！　効きました！', 'かっこよく見える角度で、投げました！', 'ボールに名前を付けて、一球ずつ送り出しました！'],
};
const A_TEAM: Said = {
  HOT: ['全員で勝ちました！　このチーム、強いです！', '声を切らさなかったのが、勝てた理由です！', '誰が出ても戦えるのが、うちの強さです！', 'ベンチもスタンドも、全員で戦いました！', '最後まで、誰もあきらめませんでした！'],
  CALM: ['目立たなくても、つなぐのがうちの野球です。', '全員が、自分の役目を果たした結果です。', '一人ひとりが、準備をしてきた結果です。', 'つないで、守って。それができました。', '控えの選手の支えが、大きかったです。'],
  SOFT: ['みんながすごいんです。僕は、少しだけです。', '勝てて、本当にうれしいです。', 'このチームにいられて、よかったです。', 'みんなの声が、ずっと聞こえていました。', '僕も、少しは役に立てたでしょうか……。'],
  JOKE: ['僕がベンチで一番、声が大きかったです！　そこが勝因です！', '全員がヒーローです！　でも、映るのは僕です！', 'チームワークです！　特に、僕の盛り上げです！', 'みんなの分まで、しゃべって帰ります！'],
};
const A_NEXT: Said = {
  HOT: ['相手がどこでも、向かっていくだけです！　応援、よろしくお願いします！', '一つでも多く、このチームで勝ちます！', '次も、最初から飛ばしていきます！', 'ここで止まるつもりは、ありません！', 'もっと暴れます！　見ていてください！'],
  CALM: ['次も目の前の一球に集中して、うちの野球をします。', 'まず体を休めて、しっかり準備します。', '相手をよく見て、準備をして臨みます。', '今日の反省をしてから、次に向かいます。', '一つずつ、積み重ねていきます。'],
  SOFT: ['次も、いつもどおりにやれたらと思います。', 'もう少し、みんなとここで野球がしたいです。', 'まだ実感がないので、今夜考えます。', '次も、笑って終われたらいいなと思います。', 'えっと……頑張ります。はい。'],
  JOKE: ['次も打ったら……また、ここに呼んでくれますか！', '次は、もっと面白いことを言います！　野球も頑張ります！', '相手の皆さん、お手柔らかに！　うちは手加減しません！', '髪型を整えてから来ます！　丸刈りですけど！'],
};
const A_CHAMP: Said = {
  HOT: ['最高です！！　日本一です！！　みんな、ありがとう！！', '夢がかないました！！　このチームが、日本一です！！', 'やりました！！　夢の頂上です！！', '今日のために、全部やってきました！！　優勝です！！'],
  CALM: ['苦しい練習を、全員で乗り越えてきたことが報われました。支えてくれた方々に、感謝しています。', 'まだ実感がありません。ただ、この仲間と勝てたことが、何よりうれしいです。', '日本一を目標に、一日一日を積み重ねてきました。言葉になりません。', '最後のアウトを取った瞬間、3年間が全部つながった気がしました。'],
  SOFT: ['夢みたいです……。このまま、覚めないでほしいです。', '泣かないつもりだったんですけど……。本当に、うれしいです。', '空が、すごく青いです……。優勝、したんですよね。', 'みんなの顔を見たら、涙が出てきました……。'],
  JOKE: ['日本一です！！　もう一回言っていいですか！　日本一です！！', '優勝しました！！　これ、夢なら絶対に起こさないでください！！', '泣いてません！　目から、甲陽園の水が出ているだけです！！', '今日から、自己紹介は「日本一の」で始めます！！'],
};
const A_CAPTAIN: Said = {
  HOT: ['最高の仲間です！！　スタンドのみんなも、一緒に勝ち取った優勝です！！', '文句なしに、日本一熱いチームです！！　誰一人、下を向きませんでした！！', 'けんかもしました！　でも、全員で勝ちました！！'],
  CALM: ['一人も欠けることなく、ここまで来られました。スタンドの仲間と、応援してくださった皆さんの優勝です。', '自分たちで考えて、動けるチームでした。主将として、誇りに思います。', '苦しい試合ほど、声が増えるチームでした。みんなに、ありがとうと言いたいです。'],
  SOFT: ['頼りない主将でしたが、みんなに支えてもらいました。……このチームが、大好きです。', '僕が何も言わなくても、みんなが動いてくれました。……幸せな主将です。', 'にぎやかで、優しくて……。終わるのが、さびしいです。'],
  JOKE: ['主将の僕が、いちばん怒られたチームです！！　でも、日本一です！！', '最高のチームです！　主将がよかったんですかね！！　……冗談です、みんなのおかげです！！', '全員、僕の話を聞きません！　でも、野球は日本一です！！'],
};

/** 答えの後に添えるひとこと。どの話の後にも続けられる。{ } には wordPool の言葉が入る */
export const A_MORE: Said = {
  HOT: [
    '{who}に、いいところを見せられました！', '毎日の{drill}は、うそをつきません！', '{who}の声、聞こえていました！', '今朝の{food}が、効きました！', '帰ったら、また{drill}をやります！', '{drill}を{num}か月、やり抜いてよかったです！',
    '{who}に、「見たか！」と言いたいです！', '{who}と食べた{food}の味を、思い出しました！', '{place}で{drill}をした日々が、力になりました！', '{who}に、{sweet}をおごってもらいます！',
  ],
  CALM: [
    '{who}に、いい報告ができます。', '{drill}を続けてきたことが、支えになりました。', '{who}の言葉を、思い出していました。', '今夜は{food}を食べて、ゆっくり休みます。', '{virtue}では、負けないつもりでした。', '{place}での{drill}が、生きたと思います。',
    '{who}に教わったことを、そのまま出しました。', '{who}が作ってくれた{food}のおかげです。', '{drill}と{play}を、くり返してきました。', '{luck}。それだけは、今日も守りました。', '{who}には、「{virtue}を忘れるな」と言われています。',
  ],
  SOFT: [
    '{who}、見ていてくれたかな……。', '帰ったら、{food}が食べたいです。', '{drill}、やっておいてよかったです……。', '{sweet}を食べて、寝たいです。', 'あ、{who}に電話しないと。', '{place}で、のんびりしたいです。',
    '{who}と、{sweet}を食べる約束をしています。', '{animal}の動画を見て、落ち着いていました。', '{who}が、{food}を作って待っているそうです。', '{place}で{drill}をしていた頃の自分に、教えたいです。', '夕飯は、{food}と{sweet}がいいです……。',
  ],
  JOKE: [
    '{who}、録画してるー？', '今夜は{food}を{num}杯いきます！', 'これ、{who}に自慢していいですか！', '{animal}にも、応援されている気がしました！', 'このあと{place}で、握手会をやります！', '{who}へ！　ごほうびは{sweet}でお願いします！',
    'お礼に、{animal}のものまねをします！　……時間がない？　残念です！', '秘密は、{luck}ことです！　{who}には内緒です！', '{body}が、朝からうずうずしていました！', '夢の中で、{animal}に{play}を習いました！', '次は、{thing}の横で待っていてください！', '{who}が言ってました。「お前は{food}と同じで、冷めてもいける」って！',
  ],
};
/** 活躍を短く言う。「4打数3安打2打点」「9回を投げて1失点」 */
export function deedText(h: HeroLine): string {
  if (h.pit) {
    const n = h.pit.outs / 3;
    return `${h.pit.full && !h.pit.r ? '見事な完封' : h.pit.full ? '堂々の完投' : `${Number.isInteger(n) ? n : inningsOf(h.pit.outs)}回を${h.pit.r ? `${h.pit.r}失点` : '無失点'}`}、${h.pit.k}奪三振`;
  }
  const b = h.bat!;
  return `${b.ab}打数${b.h}安打${b.rbi ? `${b.rbi}打点` : ''}`;
}

/** 答えのすべてが heroWords にある場面 */
const NO_FIRST: Said = { HOT: [], CALM: [], SOFT: [], JOKE: [] };
const FIRST_ANSWERS: Record<AnswerKey, Said> = { A_WIN_HIT, A_WIN_OTHER, A_HR, A_HITS, A_SHUTOUT, A_FULL, A_K, A_PITCH, A_TEAM, A_NEXT, A_CHAMP, A_FEAT: NO_FIRST, A_CAPTAIN };
const TONES: readonly HeroTone[] = ['HOT', 'CALM', 'SOFT', 'JOKE'];
/** 答えのすべて */
export const ANSWERS = Object.fromEntries(Object.entries(FIRST_ANSWERS).map(([k, v]) => [k, Object.fromEntries(TONES.map((t) => [t, [...v[t], ...MORE_ANSWERS[k as AnswerKey][t]]]))])) as unknown as Record<AnswerKey, Said>;

/** 字幕の2行に収まる長さ */
const ONE_CUT = 66;
/** 記録に合わせた質問と答え。どの話も、その試合で本当にあったことだけを聞く */
export function heroTalk(note: HeroNote, line: HeroLine, p: Player, seed: string, role: 'HERO' | 'CAPTAIN' = 'HERO', voice: Voice = createVoice(undefined, seed)): Talk[] {
  const tone: HeroTone = p.personality === 'SHOWOFF' ? 'JOKE' : toneOf(p.personality);
  // 話の中身は場面ごとに、添えるひとことは口調ごとに、まだ使っていないものを順に出す
  const say = (a: AnswerKey) => `${voice.say(`HERO/${a}/${tone}`, ANSWERS[a][tone])}　${voice.say(`HERO/MORE/${tone}`, A_MORE[tone])}`;
  const name = p.name.family;
  const out: Talk[] = [];
  const ask = (key: keyof typeof ASKS, n: Record<string, string | number> = {}) => voice.say(`ASK/${key}`, ASKS[key]).replace(/%([a-z]+)/g, (_, k: string) => `${({ name, round: note.round, next: note.next, deed: deedText(line), feat: note.feat, ...n } as Record<string, string | number | undefined>)[k] ?? ''}`);
  const put = (q: string, a: AnswerKey) => out.push({ who: 'ASK', text: tone === 'JOKE' && out.length ? ask('BACK') + q : q }, { who: 'HERO', text: say(a) });
  const [mine, theirs] = note.score;
  if (role === 'CAPTAIN') {
    put(ask(note.feat ? 'CAPTAIN_FEAT' : 'CAPTAIN'), 'A_CAPTAIN');
    return out;
  }
  if (note.final) put(ask('OPEN_FINAL'), 'A_CHAMP');
  if (note.final && note.feat) put(ask('FEAT'), 'A_FEAT');

  const about: [() => string, AnswerKey][] = [];
  if (line.pit) {
    const { k, r, full, pitches } = line.pit;
    if (full) about.push(r ? [() => ask('FULL', { n: pitches, r }), 'A_FULL'] : [() => ask('SHUTOUT'), 'A_SHUTOUT']);
    if (k >= 6) about.push([() => ask('K', { k }), 'A_K']);
    if (!full || about.length < 2) about.push([() => ask('PITCH'), 'A_PITCH']);
  } else {
    const { winner: w, bat } = line;
    if (w) about.push([() => ask('WIN', { inning: w.inning, play: `${w.swing === 'サヨナラ' ? 'サヨナラの' : w.swing ? `${w.swing}の` : ''}${hitName(w.tile)}` }), w.tile === 'HR' ? 'A_HR' : ['HIT', '2B', '3B'].includes(w.tile) ? 'A_WIN_HIT' : 'A_WIN_OTHER']);
    const hr = bat!.turns.find((t) => t.tile === 'HR' && t.inning !== w?.inning);
    if (hr) about.push([() => ask('HR', { inning: hr.inning, play: 'ホームラン' }), 'A_HR']);
    if (bat!.h >= 2) about.push([() => ask('HITS', { hits: `${bat!.h}安打${bat!.rbi ? `、${bat!.rbi}打点` : ''}` }), 'A_HITS']);
    const run = bat!.turns.find((t) => t.rbi);
    if (!about.length && run) about.push([() => ask('RUN', { inning: run.inning, play: hitName(run.tile) }), 'A_WIN_OTHER']);
    if (!about.length) about.push([() => ask('TEAM', { score: `${mine}対${theirs}` }), 'A_TEAM']);
  }
  about.slice(0, note.final ? 1 : 2).forEach(([q, a], i) => {
    if (i || note.final) return put(q(), a);
    // 2行に収まらないときは、選手の紹介と質問を、別の場面に分ける
    const [open, first] = [ask('OPEN'), q()];
    const long = open.length + first.length > ONE_CUT;
    put(long ? first : open + first, a);
    if (long) out.unshift({ who: 'ASK', text: open.trimEnd() });
  });
  if (!note.final) put(ask(note.next ? 'NEXT' : 'THANKS'), note.next ? 'A_NEXT' : 'A_TEAM');
  return out;
}

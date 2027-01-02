/**
 * 玉ねぎ楷書「激」無料版（玉点堂）の字から、校歌と「優勝」に使うものだけを、絵（線の形）にして書き出す。
 *   node scripts/build_brush.mjs 玉ねぎ楷書激無料版v7改.ttf
 * フォントのファイルそのものは配れないので、リポジトリには入れない（public/fonts/README.md）。
 */
import fs from 'node:fs';
import * as lib from '../node_modules/three/examples/jsm/libs/opentype.module.js';

const opentype = lib.default ?? lib;
const file = fs.readFileSync(process.argv[2]);
const font = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));

/** 歌詞によく出る漢字。ここにない字は、画面では明朝体になる */
const WORDS = `
春夏秋冬朝昼夕夜暁曙黎明晨暮宵今昔時刻年月日曜週永久遠悠未来過去現在始終初最後常毎瞬間歳世紀代史歴伝統古新旧
天空青碧蒼紺藍紫紅赤朱緋白銀金黄緑翠黒茶色彩虹光輝煌照映陽太陰影星辰流雲霞霧霜露雪氷雨雷電嵐風薫颯爽涼晴曇
山峰嶺岳峠丘陵岡谷渓川河江湖沼池泉滝瀬波浪潮海洋浜浦岬島港湾岸磯砂野原草花桜梅桃菊蘭藤萩椿松竹杉柏楠樫森林木樹葉枝根幹芽種実稲穂麦田畑園庭
鳥鷹鷲鶴鳩雁燕鴎鳳凰翼羽翔飛舞馬駒龍竜虎獅子鹿亀魚
東西南北中央上下左右前後内外高低大小長短広狭深浅遥遙彼方此処辺果涯
学校舎窓門庭室堂館塾教師友朋仲輩先後生徒児童若少青年男女乙者人民我等吾己君汝皆共同母父祖兄弟姉妹親家族故郷里都市町村国県道府州区
学習問知識智恵徳育体心身魂精神気意志思想念願望希夢理真善美誠信義仁礼愛情慈和平協力敬恩感謝喜怒哀楽涙汗血潮熱火炎焔燃灯
正直剛健質実勤勉努励鍛錬磨研究探求極道歩走駆進行越超登昇起立建築築礎基固堅硬強弱勇雄壮猛勢威武闘戦争勝敗負栄光冠誉名旗旆幟陣城砦剣刀弓矢盾鎧兜甲
球投打守攻走塁白土砂場団組部員選手監督応援声歌唱合奏響鳴鐘音楽調律詩文筆墨書画絵
開閉花咲散芳香薫匂満溢湧流注清澄浄潔純粋麗華艶優柔温暖寒冷静寂賑騒
見聞言語話読書考覚忘思出想憶記刻描示指教導育成長養培耕創造作産業工農商科技術芸
手足胸肩腕拳頭顔目瞳眉口耳髪背腰膝骨肌息吹命生死老若健康
一二三四五六七八九十百千万億零両双単数多少全半幾何
行来帰去往復向迎送別離会結絆交集散続連繋渡通過達至届到着発旅路橋船帆舟舵錨櫂汽車輪
持抱握掲振仰仕望眺臨挑競争試越破砕打貫徹通尽果遂成就功績業勲
使命責任務役割自由独律尊厳誇胸張負背支助救護守
深雪吹雪早苗若葉青葉新緑紅葉落葉木漏陽炎蜃陽向日葵
希望理想青春友情団結伝統創立記念卒業入学式典甲子園優勝歓喜凱旋
間違無有非不可能必然当真只唯又更益々尚猶既即直共互相各毎諸凡
御神仏寺社宮殿鳥居鎮杜里祭太鼓笛
汗握涙拭笑顔泣叫呼誓約束契答応求与受授得失取捨
重軽厚薄速遅急緩鋭鈍明暗濃淡濡乾枯朽錆
奮起奮闘躍動飛躍跳弾爆轟炸裂激烈凛凜毅然泰然颯爽悠々堂堂燦然皓々
埼阪媛茨栃梨岐阜滋賀奈良鹿沖縄徳香愛崎熊宮潟富石福静群神札幌仙台横浜名屋京神戸広
丈夫伸昂揚翳掌繰返寄添築積累重襷継承担荷委託
緯経緑丘陽翔台凌駕凌霄蒼穹紺碧瑞穂瑞豊饒沃悠久滔々汪洋渺茫巍峨聳峻険峭
眩煙棚引靡揺漂泳潜沈浮降注滴雫滲染隅角端縁際界境限
`;
const SIGNS = '々ー〜、。！？・「」『』（）…☆★♪〇';
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String.fromCodePoint(a + i)).join('');
const names = ['schoolData', 'schoolAreas', 'retiredSchools'].map((n) => fs.readFileSync(`src/data/${n}.ts`, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')).join('');
const kanji = [...(WORDS + names)].filter((c) => /\p{Script=Han}/u.test(c)).join('');
const ALL = new Set(`${range(0x3041, 0x3094)}${range(0x30a1, 0x30f6)}${SIGNS}${range(0x30, 0x39)}${range(0x41, 0x5a)}${range(0x61, 0x7a)}!?-・${kanji}`);

/** 512×512 の枠に収めた線の形。上が 0。相対の命令だけにして短くする */
function shape(glyph) {
  const k = 512 / font.unitsPerEm;
  let [x, y] = [0, 0];
  let [sx, sy] = [0, 0];
  let out = '';
  const nums = (list) => list.map((v, i) => (i && v >= 0 ? ' ' : '') + v).join('');
  const at = (px, py) => [Math.round(px * k), Math.round((font.ascender - py) * k)];
  for (const c of glyph.path.commands) {
    if (c.type === 'Z') {
      out += 'z';
      [x, y] = [sx, sy];
      continue;
    }
    const [ex, ey] = at(c.x, c.y);
    if (c.type === 'M') {
      out += `M${nums([ex, ey])}`;
      [sx, sy] = [ex, ey];
    } else if (ex === x && ey === y) continue;
    else if (c.type === 'L') out += `l${nums([ex - x, ey - y])}`;
    else {
      const pts = c.type === 'C' ? [at(c.x1, c.y1), at(c.x2, c.y2)] : [at(c.x1, c.y1)];
      out += `${c.type.toLowerCase()}${nums([...pts, [ex, ey]].flatMap(([a, b]) => [a - x, b - y]))}`;
    }
    [x, y] = [ex, ey];
  }
  return out;
}

function build(chars) {
  const out = {};
  const none = [];
  for (const c of chars) {
    const g = font.charToGlyph(c);
    if (!g.index || !g.path.commands.length) none.push(c);
    else out[c] = g.advanceWidth === font.unitsPerEm ? shape(g) : [Math.round((g.advanceWidth * 512) / font.unitsPerEm), shape(g)];
  }
  if (none.length) console.log('フォントに無い字:', none.join(''));
  return out;
}
for (const [path, chars] of [['public/fonts/brush-song.json', ALL], ['src/data/brushVictory.json', new Set('優勝！初年ぶり回目連続0123456789春夏覇大会')]]) {
  fs.writeFileSync(path, JSON.stringify(build(chars)));
  console.log(path, chars.size, '字', Math.round(fs.statSync(path).size / 1024), 'KB');
}

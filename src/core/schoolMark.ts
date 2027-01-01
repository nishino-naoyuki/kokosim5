/**
 * 試合の得点表示に出す、校名の2文字の略（佐賀商→佐商、佐賀学園→佐学、大阪桐蔭→大桐）。
 * 略し方は実在の校名で決め、画面に出ている校名（1文字目と2文字目の入れ替えあり）の同じ場所の字を取り出す。
 */
import { NATIONS } from '../data/nations';
import { isNameFlipped, realName } from './schoolNames';
import { masterNames, onSchoolEdit } from './schoolEdits';
import { allSchools, originalOf, PREFECTURES } from './schools';

/** 校名の終わりの言葉と、略に使う字（言葉の中の何文字目か）。長いものから順に見る */
const TAILS: readonly (readonly [string, number])[] = [
  ['科学技術', 0], ['総合技術', 0], ['農林水産', 0], ['工業', 0], ['工科', 0], ['商業', 0], ['商科', 0], ['商工', 0], ['実業', 0], ['農林', 0], ['農業', 0], ['農芸', 0], ['水産', 0], ['産業', 0],
  ['高専', 1], ['技術', 0], ['情報', 0], ['総合', 0], ['中央', 0], ['国際', 0], ['ヶ丘', 1], ['ケ丘', 1], ['が丘', 1],
  ...[...'東西南北商工農実一二三丘台'].map((c) => [c, 0] as const),
];
/** 土地の名前のうしろにあるときだけ、略に使う言葉（作新学院は「作新」、佐賀学園は「佐学」） */
const SCHOOL_WORDS = ['学園', '学院', '学館', '学舎'];
/** 決まりどおりでは不自然なもの。略に使う2文字の場所 */
const SPECIAL: Record<string, readonly [number, number]> = {
  中京大中京: [0, 1], 中京学院大中京: [0, 1], 明徳義塾: [0, 1], 龍谷大平安: [3, 4], 慶応: [0, 1], 聖光学院: [0, 1], 中央学院: [0, 1], 浦和学院: [0, 2], 西日本短大付: [0, 3], 福井工大福井: [0, 2], 東海大大阪仰星: [0, 5],
};

/** 3文字でひとまとまりの言葉。頭の2文字では切らない */
const LONG_PLACES = ['国学院', '立命館', '早稲田', '北海道', '鹿児島', '和歌山', '神奈川', '名古屋', '八千代', '八王子', '宇都宮', '春日部', '春日井', '佐世保', '北九州', '四日市', '五日市', '横須賀'];
let places: Set<string> | null = null;
/** 土地の名前とみなす言葉：都道府県と、3校以上の校名の頭にある2文字（札幌・浜松など）、その名前だけの学校があるもの */
function isPlace(word: string): boolean {
  if (!places) {
    const names = allSchools().map((s) => [...realName(originalOf(s).name)]);
    const count = new Map<string, number>();
    for (const [a, b, ...rest] of names) if (rest.length) count.set(a + b, (count.get(a + b) ?? 0) + 1);
    places = new Set(names.filter((c) => c.length === 2).map((c) => c.join('')));
    for (const [w, n] of count) if (n >= 3 && /^[\u4e00-\u9fff]+$/.test(w)) places.add(w);
    for (const p of PREFECTURES) places.add(p.name.replace(/[都府県]$/, ''));
    for (const w of LONG_PLACES) {
      places.add(w);
      places.delete(w.slice(0, 2));
    }
  }
  return places.has(word);
}

/** 略に使う字の場所。1文字の校名は1つ */
export function markPlaces(real: string): readonly number[] {
  const c = [...real];
  const at = placesOf(real);
  // 同じ字が並ぶときは（明大明治など）、初めの2文字
  return at.length === 2 && c[at[0]] === c[at[1]] ? [0, 1] : at;
}

function placesOf(real: string): readonly number[] {
  if (SPECIAL[real]) return SPECIAL[real];
  const c = [...real];
  const n = c.length;
  if (n <= 2) return c.map((_, i) => i);
  // 付属の高校は、大学の略にする（近大付→近大）。土地や学部が付いていれば、そちらを使う
  const body = real.replace(/(大学?)?(付属?|高)$/, '');
  const at = [...body].length;
  if (body !== real) {
    if (at <= 2) return [0, 1];
    return placesOf(body);
  }
  if (/第.$/.test(real) && n > 3) return [0, n - 1];
  // 「東海大相模」「日大三」「健大高崎」は、大学のあとの言葉。「東大阪」や「札幌大谷」の「大」は、大学ではない
  const univ = /^(?:[日近健駒専拓明]大|.{2,5}?大(?![阪分津和垣宮田館町島谷社洲森船村磯井泉崎手曲泊野月隅淀江正府師塚竹]))(?:付属)?(?=.)/.exec(real);
  if (univ) return [0, [...univ[0]].length];
  for (const [tail, k] of TAILS) {
    const from = n - [...tail].length;
    if (real.endsWith(tail) && from >= 2) return [0, from + k];
  }
  if (n === 3 || c[0] === '県' || c[0] === '市') return [0, /[ヶケがのノ]/.test(c[1]) ? 2 : 1];
  for (let i = 2; i < Math.min(n, 5); i++) {
    if (!isPlace(c.slice(0, i).join(''))) continue;
    const rest = c.slice(i).join('');
    // 「八戸学院光星」「宮城県白石」は、そのあとの言葉
    const word = SCHOOL_WORDS.find((w) => rest.startsWith(w) && rest.length > w.length) ?? /^[県第](?=.)/.exec(rest)?.[0] ?? '';
    return [0, i + word.length];
  }
  // 「霞ヶ浦」「槻の木」は、間の字をとばす
  if (/[ヶケがのノ]/.test(c[1])) return [0, 2];
  if (SCHOOL_WORDS.some((w) => real.includes(w))) return [0, 1];
  // 漢字4文字の校名は、2文字ずつの言葉とみなす（花咲徳栄→花徳）。ほかは、初めの2文字
  return n === 4 && /^[\u4e00-\u9fff]+$/.test(real) ? [0, 2] : [0, 1];
}

let masters: Set<string> | null = null;
onSchoolEdit(() => { masters = null; });
/** 画面に出ている校名1つの略 */
export function schoolMark(shown: string): string {
  const nation = NATIONS.find((x) => x.name === shown);
  if (nation) return nation.short;
  masters ??= masterNames();
  const real = !isNameFlipped() && masters.has(shown) ? realName(shown) : shown;
  const c = [...shown];
  // 1文字の校名は、「田」を付けて出しているときは「田」も出す
  return real.length === 1 ? shown : markPlaces(real).map((i) => c[i]).join('');
}

/**
 * 得点表示に出す、両校の略。同じ2文字になった学校どうし（佐賀商と佐世保商）は、
 * 校名を頭から読み、違う文字が出たところの字を2文字目にする
 */
export function scoreMarks(nameA: string, nameB: string): [string, string] {
  const marks: [string, string] = [schoolMark(nameA), schoolMark(nameB)];
  if (marks[0] !== marks[1]) return marks;
  const [a, b] = [[...nameA], [...nameB]];
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (i === 0) return [a.slice(0, 2).join(''), b.slice(0, 2).join('')];
  // 校名が先に終わった学校（佐賀と佐賀商）は、2文字目を出す
  return [a, b].map((x) => x[0] + (x[i] ?? x[1] ?? '')) as [string, string];
}

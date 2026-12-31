/**
 * 球場の外観データの型と、書き起こしに使う小さな部品。
 */
export type RoofKind =
  /** 平らな庇 */
  | 'FLAT'
  /** 中央が高い曲面の大屋根 */
  | 'ARC'
  /** 山形が連なる膜屋根 */
  | 'WAVE'
  /** 骨組みが見える屋根 */
  | 'TRUSS';
/** ARM＝白い2本の太い柱が、上でグラウンド側へ曲がって灯を張り出す（神宮）。WAIST＝太い2本の柱が、中ほどでくびれて上で開く（岡崎） */
export type LightStyle = 'POLE' | 'TWIN' | 'LATTICE' | 'FAN' | 'ARM' | 'WAIST';
export type BoardShape =
  /** 長方形 */
  | 'SLAB'
  /** 横に長い */
  | 'WIDE'
  /** 上が広い台形 */
  | 'TRAPEZOID'
  /** 細い台の上に横長の板 */
  | 'TOP_HEAVY'
  /** 両肩が段になった形 */
  | 'STEPPED'
  /** 縦長の塔 */
  | 'TOWER'
  /** 中央に時計の塔が立つ */
  | 'CLOCK_TOWER'
  /** 上が丸い */
  | 'DOMED'
  /** 甲子園：左右の表示面の間に、段のついた時計塔 */
  | 'KOSHIEN'
  /** 神宮：角形の時計と看板を載せた大きな黒い板。まわりの建物ごと stadiumJingu.ts が作る */
  | 'JINGU'
  /** 横浜：白い枠の大きな映像装置。上に水色の帯、下の段に時計と表示。width・h は画面の大きさ、y は画面の下端 */
  | 'YOKOHAMA';
/** 得点板の盤面。球場ごとの値は stadiumBoards.ts */
export interface BoardFace {
  /** FLIP＝磁気反転の札、LAMP＝電球や単色のLED、LED＝フルカラーの1枚の画面、PANEL＝手書きや差し替えの札 */
  kind: 'FLIP' | 'LAMP' | 'LED' | 'PANEL';
  /** 選手名だけ方式がちがうとき */
  names?: 'FLIP' | 'LAMP' | 'LED' | 'PANEL';
  /** LOW＝得点の下に選手名、TOP＝その逆、SIDE＝左右に横書き、FLANK＝左右に縦書き、LEFT・RIGHT＝片側に2校を重ねる、SCORE＝得点だけ */
  lay: 'LOW' | 'TOP' | 'SIDE' | 'FLANK' | 'LEFT' | 'RIGHT' | 'SCORE';
  /** 時計。L・R＝得点の左右、MID＝まん中、TOP＝板の上に突き出た塔 */
  clock?: 'L' | 'R' | 'MID' | 'TOP';
  /** 回と打順が漢数字 */
  kanji?: boolean;
  /** 文字が黄緑 */
  yellow?: boolean;
  /** カウントが上から SBO の順（古い板） */
  sbo?: boolean;
  /** 得点の欄の数（省略時10） */
  innings?: number;
}
export type Backdrop = 'TREES' | 'HILLS' | 'MOUNTAINS' | 'CITY' | 'FUJI' | 'GLASS_HALL';
/** 何の写真を見て決めたか（NONE は写真が見つからず、規模と土地柄からの推定） */
export type LookSource = 'INSIDE' | 'OUTSIDE' | 'AERIAL' | 'NONE';

export type OutfieldKind =
  /** 個別の座席がある外野スタンド */
  | 'STAND'
  /** 段のある長いす席 */
  | 'BENCH'
  /** 芝生席 */
  | 'BERM'
  /** 客席なし（フェンスのすぐ外が地面） */
  | 'NONE';

/** スタンド外壁の仕上げ */
/** DECKS＝手すりと暗い回廊が重なる外壁、ROUND＝丸窓の帯と窓、GRID＝れんがと窓の格子、SIDING＝細い縦じまの金属板とガラスの足もと、ARCADE＝赤茶の壁に大きなアーチの回廊（神宮）、RIBS＝白い縦の骨組み */
export type Facade = 'PANEL' | 'IVY' | 'BRICK' | 'ARCH' | 'GLASS' | 'DECKS' | 'ROUND' | 'GRID' | 'RIBS' | 'SIDING' | 'ARCADE'
  /** CLOISTER＝白い帯の下に、桃色の柱と丸いアーチの連なり（長崎）／COLUMNS＝外へ開く太い白い柱の列（那覇）／BLOCK＝大きな四角い板と細い柱、横長の窓（北九州） */
  | 'CLOISTER' | 'COLUMNS' | 'BLOCK'
  /** 大リーグの球場：ROMAN＝大きな半円のアーチ／BAYS＝れんがの柱と四角い窓／FRAME＝斜めの鉄骨と吹きさらしの通路／SHED＝れんがの腰壁と金属板 */
  | 'ROMAN' | 'BAYS' | 'FRAME' | 'SHED';

/** 捕手の後ろの壁。高さは打球の判定にも使う */
export interface BackstopLook {
  /** 壁の高さ m（この上に防球ネットが張られる） */
  h: number;
  /**
   * ROOMS＝記録室・放送室・本部室の窓が並ぶ／BAND＝横長の窓が1本／SLIT＝細いのぞき窓／NONE＝窓なし
   * WIDE＝壁いっぱいの大きな窓を柱で区切る／SASH＝引き違いの窓が何組も並ぶ／LOUVER＝横桟の格子
   * LONG＝壁の端から端まで続く、記録室の長い窓
   * SPEAKER＝大会名の板と、その両脇の四角い枠のスピーカー（甲子園）
   */
  windows: 'ROOMS' | 'BAND' | 'SLIT' | 'WIDE' | 'SASH' | 'LOUVER' | 'LONG' | 'SPEAKER' | 'NONE';
  /** 壁の色（省略時は stadiumBackstops.ts が決める） */
  color?: number;
  /** 足もとの帯（緩衝材か、塗り分け）の高さ m と色 */
  low?: { h: number; color: number };
  /** 窓枠と柱の色 */
  frame?: number;
  /** ゴムの緩衝材で覆われている（false はコンクリートの壁） */
  pad: boolean;
  /** 写真で確かめたもの。false は球場の規模からの推定 */
  seen?: boolean;
}

/**
 * 球場の外にある、その土地ならではのもの。
 * 角度は本塁から見た方角（0＝中堅、＋が右翼側、±180＝バックネットの後ろ）、距離は壁・フェンスの外側へ何 m か。
 */
export type Scenery =
  | { k: 'WATER'; from: number; to: number; near: number; far?: number }
  | { k: 'RAIL'; deg: number; dist: number; color: number; deck?: number }
  | { k: 'CASTLE'; deg: number; dist: number }
  | { k: 'WHEEL'; deg: number; dist: number }
  | { k: 'BIG_TREES'; from: number; to: number; dist: number; n: number; r: number; tall?: number }
  | { k: 'PALMS'; from: number; to: number; dist: number; n: number }
  | { k: 'WOODS'; from: number; to: number; near?: number }
  | { k: 'HOUSES'; from: number; to: number }
  /** なだらかな山1つ。dist＝手前のすそまでの距離、r＝すその半径、trees＝木でおおわれている */
  | { k: 'HILL'; deg: number; dist: number; r: number; h: number; color: number; trees?: boolean }
  /** 校舎・体育館・集合住宅など1棟。w＝間口 */
  /** r＝本塁から中心までの距離（dist の代わり）、turn＝本塁を向いた姿勢からの回転 */
  /** 噴煙を上げる火山（桜島）。横に長い頂上と、なだらかな裾野。r＝裾野の半径、h＝山の高さ m */
  | { k: 'VOLCANO'; deg: number; dist: number; r: number; h: number }
  | { k: 'BUILDING'; deg: number; dist: number; w: number; h: number; d?: number; color: number; top?: 'FLAT' | 'ARCH' | 'GABLE' | 'HIP'; plain?: boolean; r?: number; turn?: number }
  /** 高架の道路・線路と、地上の道路。pts＝本塁を原点とした [右翼側へ, 中堅側へ] m */
  | { k: 'VIADUCT'; pts: [number, number][]; w: number; deck: number; rail?: boolean; /** 防音壁の外側の色の帯（上・下） */ stripes?: number[] }
  | { k: 'ROAD'; pts: [number, number][]; w: number; trees?: boolean; /** 道路でなく、線路の並ぶ操車場・川・石畳の広場 */ kind?: 'YARD' | 'RIVER' | 'PLAZA' | 'SAND' | 'TRACK' | 'FIELD' | 'LOT'; /** FIELD（グラウンドや芝生）と TRACK（走路）の色 */ color?: number }
  /** 屋根の並ぶ住宅街。yaw＝通りの向き */
  /** tall＝集合住宅・ビルの割合（省略時 0.05） */
  | { k: 'TOWN'; r: number; yaw: number; tall?: number; /** 家を建てない、本塁からの近さと方角 */ near?: number; skip?: [number, number][] }
  /** 送電の鉄塔 */
  | { k: 'PYLON'; deg: number; dist: number; h: number }
  /** 客席をまたぐ1本の大きなアーチ。a・b＝足もと、mid＝てっぺんの真下（[右翼側へ, 中堅側へ] m）、r＝管の太さ */
  | { k: 'BIG_ARCH'; a: [number, number]; b: [number, number]; mid: [number, number]; h: number; r: number; color: number }
  | { k: 'NET'; from: number; to: number; h: number; color: number }
  /** style＝天井の作り。open＝屋根と客席のあいだが開いていて、外の緑が見える */
  | { k: 'DOME'; color: number; style: 'MEMBRANE' | 'RIBS' | 'RINGS' | 'LATTICE' | 'CABLE'; open?: boolean; /** 実測した屋根の大きさ。本塁から z の所を中心とする半径 r、すその高さ y、そこからの高さ h */ fit?: { r: number; z: number; y: number; h: number } }
  /** 切妻の大屋根と、中堅の後ろのガラスの壁（本塁から中堅へ向かって棟が通る）。front・back＝中堅側と本塁側の端 z */
  | { k: 'GABLE'; w: number; eave: number; ridge: number; front: number; back: number };

/**
 * 外野席の上の階。from・to は中堅から測った角度で、side が無ければ左右両方。to が 45 以上なら、ポールを回って内野側へも続く。
 * d＝始まる奥行き m、up＝下の階の面からの段差 m、fascia＝段差の壁の色
 */
export interface OutTier {
  side?: -1 | 1;
  from: number;
  to: number;
  d: number;
  up: number;
  depth: number;
  slope: number;
  color: number;
  fascia?: number;
  /** 最上段に骨組みの屋根がかかる色 */
  canopy?: number;
}

/** 奥行き m。[from 側, to 側] で端から端へ変わる。{ r } は、本塁から z の所を中心とする半径 r m の円周まで（円形の球場用） */
export type PlanSpan = number | [number, number] | { r: number; z?: number } | SurveySpan;
/** 測量の表から読む奥行き。rows の1行＝[方角, 手前 m, 奥 m, 手前から奥への高さ m …]、col＝読む列、add＝足す長さ m */
export interface SurveySpan { rows: number[][]; col: number; add?: number }

/**
 * 実測で置く客席の1区画。from・to はグラウンドの中心（本塁から中堅へ55m）から見た方角（0＝中堅、＋＝右翼側、±180＝真後ろ。真後ろをまたぐときは 180 を超えて書く）。
 * d0・d1＝壁・フェンスからの奥行き m（端から端へ変わるときは [from 側, to 側]）
 */
export interface PlanStand {
  from: number;
  to: number;
  d0: PlanSpan;
  d1: PlanSpan;
  /** 最前列の高さ。省略時は壁・フェンスの上端 */
  y0?: number;
  /** 傾き。[手前, 奥, 折れ目までの奥行き m] とも書ける */
  slope: number | [number, number, number];
  /** 測量の表（SurveySpan の rows）。あれば、面の高さは y0 と slope ではなくここから読む */
  survey?: number[][];
  /** 席の色（下段から上段へ） */
  colors: number[];
  /** 奥行きが急に変わる区画で、1ブロックを何本に分けて段を切りそろえるか（省略時2） */
  steps?: number;
  /** open のとき、裏側を1本おきに塗り分けるしまの色 */
  stripe?: number;
  /** 前面の手すり壁の色と高さ */
  fascia?: number;
  /** 床だけの区画。球の落ちる高さに使い、席は球場ごとの部品が描く */
  bare?: boolean;
  /** 柱で支えられて、下が開いている */
  open?: boolean;
  /** open のときの、足もとの外壁の高さ。その上は柱と、客席の裏側が見える */
  skirt?: number;
  /** open のときの、柱の色 */
  pillar?: number;
  /** 打者の背景になる、席のない暗い区画 */
  dark?: boolean;
  /** 席のない芝生の土手。値は芝の色 */
  turf?: number;
  bench?: boolean;
  /** 客の入りの倍率 */
  /** 区画の端に見える側壁の色（省略時は外壁と同じ） */
  endWall?: number;
  /** この区画だけの外壁の作りと色 */
  facade?: Facade;
  wall?: number;
  crowd?: number;
}

/** 実測で置く屋根。y0・y1＝内側と外側の端の高さ */
export interface PlanRoof {
  from: number;
  to: number;
  d0: PlanSpan;
  d1: PlanSpan;
  y0: number;
  y1: number;
  color: number;
  frame?: number;
  /** 上に太陽光パネルが並ぶ */
  solar?: boolean;
  /** 先に照明が並ぶ */
  lamps?: boolean;
  /** 柱の足もとの高さ（客席の最上段から立つとき）。省略時は地面 */
  post?: number;
  /** 太いコンクリートの柱で支えるときの、柱の太さ m */
  ribs?: number;
  /** 端から端への、中ほどの盛り上がり m */
  crown?: number;
  /** 測量の表。あれば、内側と外側の端の高さを4列目と5列目から読む */
  survey?: number[][];
}

/** 客席や通路の前に張られた帯（看板・画面・手すり壁）。文字は入れない */
/** 客席の後ろに立つ壁。color は球場の内側から見た色、facade があれば外側はその外壁になる */
export interface PlanWall { from: number; to: number; d: PlanSpan; y0?: number; y1: number; color: number; facade?: Facade }
/**
 * 花びらの形のコンクリート板が、2階席の外側に少しずつすき間をあけて並ぶ外壁（長野）。
 * n＝枚数、d0・d1＝下の端と上の端の奥行き m、y0・y1＝下の端と、いちばん高い板の上の端の高さ m。
 * towers＝真後ろのすき間に立つ、先のとがった2本の塔の高さ m
 */
export interface PlanPetals { from: number; to: number; n: number; d0: PlanSpan; d1: PlanSpan; y0: number; y1: number; color: number; towers?: number }
export interface PlanBand { from: number; to: number; d: PlanSpan; y: number; h: number; colors: number[]; led?: boolean }

/** dugoutGap＝ダグアウトの所で最前列を下げる、ライン沿いの範囲 m（省略時 9.2〜26.8） */
/** onWall＝奥行きを、測り直した壁（groundFoul.ts）から測った図面 */
export interface StadiumPlan { onWall?: boolean; dugoutGap?: [number, number]; stands: PlanStand[]; roofs?: PlanRoof[]; bands?: PlanBand[]; walls?: PlanWall[]; petals?: PlanPetals }

export interface StadiumLook {
  /** 客席を1区画ずつ実測で置く球場。あるときは depth・outDepth・tier・roof などの代わりにこれを使う */
  plan?: StadiumPlan;
  /** 内野席の色（下段から上段へ）。sideSeats があるときは、ネット裏だけの色 */
  seats: number[];
  /** 一・三塁側の席の色（本塁寄りから外野寄りへ。区画ごとに塗り分ける）。左右で違うときは right に一塁側 */
  sideSeats?: { left: number[]; right?: number[] };
  /** 外野席・外野寄りの席の色（省略時は内野席と同じ） */
  outerSeats?: number;
  /** 内野スタンドの奥行き m */
  depth: number;
  /** 内野スタンドがライン沿いに続く長さ m。その先は芝生席 */
  reach: number;
  outfield: OutfieldKind;
  /** 外野席の奥行き m（左右で違うときは [左, 右]） */
  outDepth?: number | [number, number];
  /** 客席の外周の実測。[本塁から見た方角, 本塁からの距離 m] を一周ぶん、方角の順に。あると、客席の奥行きは外周までの割合で伸び縮みする */
  outline?: [number, number][];
  /** 外野席の傾き（省略時は種類ごとの標準） */
  outSlope?: number;
  /** 下が芝生で、上だけ席になっている外野（outfield は BERM）。d＝席が始まる奥行き m */
  outUpper?: { d: number; kind: 'STAND' | 'BENCH'; color: number };
  /** 外野席の上の階（下から順に）。下の階のすぐ後ろから立ち上がる */
  outTiers?: OutTier[];
  /** 外野席のいちばん上に並ぶ看板・画面の帯。to＝中堅から左右へ何度まで、up＝客席の上端からの高さ、led＝ひと続きの画面 */
  outBand?: { to: number; up: number; h: number; led?: boolean };
  /** 外野席の上段にも屋根がかかる */
  outRoof?: { color: number };
  /** 内野席の傾き [手前, 奥, 折れ目の奥行き m]。省略時は一様に 0.66 */
  rake?: [number, number, number];
  /** 2階席：奥行き d から step m 高くなる */
  tier?: { d: number; step: number };
  /** 内野席と切れ目のある、一様な傾きの応援席（アルプススタンド）。from＝始まる位置 m */
  /** wrap＝ポールを越えて外野側へ回り込む分（外野席全体に対する割合） */
  alps?: { from: number; slope: number; color: number; wrap: number };
  /** 遠くの山が見える方角と高さ（省略時は一周） */
  ridge?: { from: number; to: number; h: [number, number] };
  /** 芝生席の色 */
  berm?: number;
  roof?: { kind: RoofKind; color: number; reach: number; frame?: number; solar?: boolean; inner?: number; /** ネット裏だけ屋根の先が前へ出る分 */ innerBack?: number; /** 客席の中に立つ柱 */ posts?: boolean };
  /** count＝塔の本数。at＝塔の [方角, 本塁からの距離 m]（stadiumLights.ts が決める）。eaves＝屋根の先に並ぶ照明。round・tall＝灯の並びが丸い・縦長 */
  lights?: { count: number; style: LightStyle; color: number; round?: boolean; tall?: boolean; eaves?: boolean; at?: [number, number][]; /** 灯の下端の高さ（標準33m） */ h?: number; /** 灯の並びの幅と高さ */ panel?: [number, number];
    /** 灯の並びが六角形 */ hex?: boolean; /** 1本柱の下半分だけの色 */ foot?: number; /** TWIN の柱の間隔の半分 m（標準1.8） */ gap?: number;
    /** 塔の外側に縦書きで掲げる球場名。at＝その塔の方角の符号と大きさ（lightSpots の deg） */ sign?: { text: string; at: number[] } };
  /** up＝ふつうより高く掲げる分 m。twin＝正面でなく左右に1枚ずつ（deg＝方角、dist＝本塁からの距離、y＝下端の高さ） */
  /** 球場のまわりの地面の色 */
  ground?: number;
  board: { shape: BoardShape; color: number; width: number; face?: BoardFace; /** 板のまわりの縁の色 */ rim?: number; /** 下の壁がなく、鉄骨の足で立つ */ legs?: boolean; /** 板の下を、向こうが透ける鉄骨の骨組みで支える（値は鉄骨の色） */ truss?: number; /** 横長の画面の左右に、両校の打順を並べる。値は画面の地の色 */ lineups?: number; /** 板のまわりの看板の色（文字は入れない） */ signs?: { side?: number[]; top?: number[]; under?: number[] }; deg?: number; back?: number; up?: number; /** 実測した、板の下端の高さと、板の高さ m */ y?: number; h?: number; /** 板の下の、打者の背景になる壁 */ foot?: { w: number; color: number }; /** screen があるときの、フェンスの上端から板の下端まで m */ low?: number; twin?: { deg: number; dist: number; y: number } };
  /** 得点板とは別に立つ、打者から球を見やすくする壁（中堅の正面）。h＝地面からの高さ。あるときは board を隣に立てる（beside を使う） */
  screen?: { w: number; h: number; color: number; deg: number };
  backstop: BackstopLook;
  backdrop: Backdrop[];
  scenery?: Scenery[];
  /** 客の入り 0〜1 */
  crowd: number;
  /** スタンド外壁の色と仕上げ */
  wall?: number;
  facade?: Facade;
  source: LookSource;
}

export const C = {
  navy: 0x43598a, blue: 0x4a74ad, sky: 0x74aed0, aqua: 0x6fc0b8, mint: 0x82c3a4, green: 0x47805c, deepGreen: 0x33604a, teal: 0x4a8f88,
  red: 0xa94c45, orange: 0xc8774f, coral: 0xc07262, pink: 0xc98d86, yellow: 0xd9b44a, white: 0xdadfe2, gray: 0x9aa1a6,
  dark: 0x343a42, black: 0x1a1d21, concrete: 0xb0aca2, beige: 0xc9bb9f, brown: 0x6d4a38, steel: 0xaab4bb, redPole: 0x9c4a3c,
  boardBlack: 0x15181b, boardGreen: 0x1d4634, boardNavy: 0x1a2c4e, boardBlue: 0x27508c, dryGrass: 0xa79a5e,
} as const;

/** 市民球場の形：記録室・放送室の窓がある壁（色と窓の並びは stadiumBackstops.ts が球場ごとに決める） */
export const ROOMS: BackstopLook = { h: 2.9, windows: 'ROOMS', pad: false };
/** 小さい球場：腰より少し高い壁だけ */
export const LOW_WALL: BackstopLook = { h: 1.5, windows: 'NONE', pad: false };
/** プロが使う球場：緩衝材の低い壁のすぐ後ろが客席 */
export const PRO_PAD: BackstopLook = { h: 1.6, windows: 'NONE', pad: true };
/** 緩衝材の壁に、横長の窓が1本 */
export const PAD_BAND: BackstopLook = { h: 2.4, windows: 'BAND', pad: true };

/** 何も分からない地方球場の標準形 */
export const BASE: StadiumLook = {
  seats: [C.sky], depth: 13, reach: 58, outfield: 'BERM',
  lights: { count: 6, style: 'POLE', color: C.gray },
  board: { shape: 'SLAB', color: C.boardGreen, width: 20 },
  backstop: ROOMS,
  backdrop: ['TREES'], crowd: 0.3, source: 'NONE',
};
export const look = (o: Partial<StadiumLook>): StadiumLook => ({ ...BASE, source: 'INSIDE', ...o });
export const roof = (kind: RoofKind, color: number, reach: number) => ({ kind, color, reach });
export const lights = (count: 4 | 6 | 8, style: LightStyle, color: number) => ({ count, style, color });
export const board = (shape: BoardShape, color: number, width: number) => ({ shape, color, width });

/**
 * 中堅の正面に壁が立ち、得点板はその隣に別に立つ形。side＝得点板の側（1＝右翼寄り、-1＝左翼寄り）。
 * wall＝[幅, 高さ, 色]、panel＝[色, 幅]。gap＝壁と板のすき間 m、low＝板の下端の高さ、shift＝壁が中堅からずれている角度
 */
export function beside(side: 1 | -1, wall: [number, number, number], panel: [number, number], o: { gap?: number; low?: number; shift?: number } = {}): Pick<StadiumLook, 'board' | 'screen'> {
  const [w, h, color] = wall;
  const [ink, width] = panel;
  const shift = o.shift ?? 0;
  const deg = shift + (side * Math.atan((w / 2 + (o.gap ?? 2) + width / 2) / 124) * 180) / Math.PI;
  return { screen: { w, h, color, deg: shift }, board: { shape: 'SLAB', color: ink, width, deg, low: o.low ?? 1 } };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** 内野席の収容人数から、スタンドの長さと奥行きを決める（1席あたり通路込みで約 0.5m²） */
export function infieldSize(seats: number): { depth: number; reach: number } {
  const reach = seats < 1500 ? 24 : seats < 3000 ? 36 : seats < 5500 ? 50 : seats < 9000 ? 62 : seats < 14000 ? 74 : 86;
  return { reach, depth: Math.round(clamp((seats * 0.5) / (60 + reach * 2), 9, 26) * 10) / 10 };
}

/** 外野席の収容人数から奥行きを決める */
export const outfieldDepth = (seats: number): number => Math.round(clamp((seats * 0.5) / 190, 5, 26) * 10) / 10;

/** 図面の区画の間にできた、細い空き（度）。これより広い空きは、実際に客席が切れている所 */
const SLIT_DEG = 3;

/** どの区画も覆っていない細い空きを、両側の区画をのばしてふさぐ。残すと、スタンドに切れ込みが見える */
export function closeSlits(stands: PlanStand[]): void {
  const around = (d: number) => ((d % 360) + 360) % 360;
  for (const a of stands) for (const b of stands) {
    const gap = around(b.from - a.to);
    if (a === b || gap < 0.01 || gap > SLIT_DEG) continue;
    const start = a.to, end = b.from;
    if ([0.02, 0.5, 0.98].some((k) => stands.some((c) => around(start + gap * k - c.from) < c.to - c.from))) continue;
    for (const c of stands) {
      if (Math.abs(around(c.to - start + 180) - 180) < 0.01) c.to += gap / 2;
      if (Math.abs(around(c.from - end + 180) - 180) < 0.01) c.from -= gap / 2;
    }
  }
}

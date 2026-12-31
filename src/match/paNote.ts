import type { PaResultTile, TrackingStats } from './types';

/** 打球を処理した守備位置の、1文字の呼び名 */
const ROLE_CHAR: Record<string, string> = { P: '投', C: '捕', '1B': '一', '2B': '二', '3B': '三', SS: '遊', LF: '左', CF: '中', RF: '右' };
const KIND_CHAR: Partial<Record<PaResultTile, string>> = {
  GROUNDOUT: 'ゴ', FLYOUT: '飛', LINEOUT: '直', DOUBLE_PLAY: '併', SAC_BUNT: '犠', SAC_FLY: '犠', ERR: '失', HIT: '安', '2B': '二', '3B': '三', HR: '本',
};
const PLAIN: Partial<Record<PaResultTile, string>> = {
  BB: '四球', HBP: '死球', K: '三振', GROUNDOUT: 'ゴロ', FLYOUT: '飛球', LINEOUT: '直飛', DOUBLE_PLAY: '併殺', SAC_BUNT: '犠打', SAC_FLY: '犠飛',
  ERR: '失策', FC: '野選', HIT: '安打', '2B': '二塁', '3B': '三塁', HR: '本塁', OUT: '凡退',
};
/** 長打を左・中・右に分ける、センターの幅（度）。左中間と右中間は、左と右に入れる */
const CENTER_DEG = 12;

/** 打席の結果を2文字で書く。「一ゴ」「右飛」「捕邪」（ファウルフライ）「左安」「遊失」「右二」「中本」「四球」など */
export function paNote(tile: PaResultTile, tracking?: Pick<TrackingStats, 'primaryFielderRole' | 'sprayAngleDeg' | 'foulFly'>): string {
  const kind = tracking?.foulFly && (tile === 'FLYOUT' || tile === 'LINEOUT') ? '邪' : KIND_CHAR[tile];
  const spray = tracking?.sprayAngleDeg;
  const long = tile === '2B' || tile === '3B' || tile === 'HR';
  const where = long && spray !== undefined ? (spray < -CENTER_DEG ? '左' : spray > CENTER_DEG ? '右' : '中') : ROLE_CHAR[tracking?.primaryFielderRole ?? ''];
  return kind && where ? where + kind : PLAIN[tile] ?? '凡退';
}

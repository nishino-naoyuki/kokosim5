/**
 * 「球場を見る」だけを開くページ（開発用、/stadium-view.html）。試合を始めずに全球場を見て回れる。
 *
 * 見ている球場と場所は、いつもアドレス欄に入る（例：/stadium-view.html?name=札幌市モエレ沼公園野球場&view=BACKNET）。
 * name は名前の一部でもよい。view は AIR・BACKNET・FIRST_BASE・THIRD_BASE・RIGHT・CENTER・LEFT・HOME・MOUND・CENTER_FIELD。見どころのある球場（平和リースの桜島）は FEATURE も使える。
 * crowd=0〜1 で観客の入り（0.5 なら半分）。省くと、球場のふだんの入り。
 * 「試合をする」を押すと、見ている球場で練習試合を始める（stadiumMatch.ts）。
 * eye=x,y,z&at=x,y,z&fov=度 を付けると、その視点に固定する（写真との見比べ用。本塁が原点、中堅が -z、一塁側が +x、上が +y）。
 */
import '../ui/app.css';
import { initMatch3D } from '../render/match3d';
import { getAllStadiumCatalog } from '../render/stadium';
import { findStadiums, tourViewsOf } from '../render/stadiumTour';
import { openStadiumViewer } from '../ui/stadiumViewer';
import { stadiumMatchUrl, stadiumViewUrl } from './stadiumMatch';

const query = new URLSearchParams(location.search);
const catalog = getAllStadiumCatalog();
const found = findStadiums(catalog, '', query.get('name') ?? '阪神甲子園球場')[0] ?? 0;
const view = tourViewsOf(catalog[found].spec).find((v) => v.id === query.get('view'))?.id ?? 'AIR';
const crowd = query.get('crowd') || null;

const match3d = initMatch3D(document.getElementById('field')!, catalog[found].spec);
const triple = (key: string) => {
  const [x, y, z] = (query.get(key) ?? '').split(',').map(Number);
  return [x, y, z].every(Number.isFinite) ? { x, y, z } : null;
};
const [pos, lookAt] = [triple('eye'), triple('at')];
/** 開発者ツールから視点を変えたり、得点板に試し書きしたりするための口 */
const dev = { eye: pos && lookAt ? { pos, lookAt, fov: Number(query.get('fov')) || 50 } : null, match3d };
Object.assign(window, { dev });

openStadiumViewer(match3d, () => {}, {
  view,
  crowd: crowd !== null && Number.isFinite(Number(crowd)) ? Math.max(0, Math.min(1, Number(crowd))) : undefined,
  eye: () => dev.eye,
  onChange: (name, at, level) => history.replaceState(null, '', stadiumViewUrl(name, at, level)),
  onPlay: (name, at, level) => location.assign(stadiumMatchUrl(name, at, level)),
});
window.addEventListener('resize', () => match3d.resize());

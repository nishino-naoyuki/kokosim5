/** デバッグ用ポータルで選んだ球場を、確認ページの番地に入れる */

/** 球場を name= で受け取らない、ゲーム本体の入口（各画面と、試合の中断） */
const NO_STADIUM = ['screen', 'suspend'];

/** 球場を変えられるページか。球場の紹介（/stadium-view.html）は、ページの中で選ぶので含めない */
export function takesStadium(url: string): boolean {
  const at = new URL(url, 'http://x');
  if (['/tv-view.html', '/ball-lab.html'].includes(at.pathname)) return true;
  const kind = at.searchParams.get('debug');
  return at.pathname === '/' && kind !== null && !NO_STADIUM.includes(kind);
}

/** 球場を入れた番地。もとから球場が決まっているページも、選んだ球場に替える。'' なら元のまま */
export function withStadium(url: string, name: string): string {
  if (!name || !takesStadium(url)) return url;
  const [path, hash] = url.split('#');
  const [page, query = ''] = path.split('?');
  const rest = query.split('&').filter((q) => q && !q.startsWith('name='));
  return `${page}?${[...rest, `name=${encodeURIComponent(name)}`].join('&')}${hash === undefined ? '' : `#${hash}`}`;
}

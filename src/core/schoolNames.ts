/**
 * ゲームに出す校名の決め方。
 * 実在の校名の1文字目と2文字目を入れ替える。1文字の校名は、うしろに「田」をつけて2文字にする。
 */
export function swapHead(name: string): string {
  const c = [...name];
  if (c.length < 2) return name;
  return [c[1], c[0], ...c.slice(2)].join('');
}

/** 実在の校名 → ゲームの校名 */
export function gameName(real: string): string {
  return [...real].length === 1 ? `${real}田` : swapHead(real);
}

/** 「反転」ボタンの状態。端末ごとに覚えておき、全画面の校名に効かせる */
const KEY = 'kokosim5/name-flip';
let flipped: boolean | null = null;

export function isNameFlipped(): boolean {
  if (flipped === null) {
    try {
      flipped = localStorage.getItem(KEY) === '1';
    } catch {
      flipped = false;
    }
  }
  return flipped;
}

export function toggleNameFlip(): void {
  flipped = !isNameFlipped();
  try {
    localStorage.setItem(KEY, flipped ? '1' : '0');
  } catch {
    /* 保存できない端末では、開いている間だけ効く */
  }
}

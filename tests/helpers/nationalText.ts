import { readFileSync } from 'node:fs';

/** 名声度と日本代表のことを話す所の、画面に出す文字（説明のコメントを除く） */
export const nationalEventText = (): string[] =>
  ['src/ui/nationalLines.ts', 'src/ui/coachLines.ts', 'src/game/nationalText.ts', 'src/ui/nationalRecords.ts', 'src/ui/coachRankView.ts', 'src/ui/screens/national.ts', 'src/ui/screens/main.ts']
    .map((f) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''));

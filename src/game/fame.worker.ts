/** 名声度のために、よその大会を決勝まで計算する。画面を止めないように、裏で1つずつ行う（ui/fameKeeper.ts） */
import { makeDraft, type CupDraft, type FameCupInfo, type FameWorld } from './fame';

export interface FameJob { world: FameWorld; cup: FameCupInfo }

const port = self as unknown as { onmessage: ((e: MessageEvent<FameJob>) => void) | null; postMessage: (m: CupDraft) => void };
port.onmessage = ({ data: { world, cup } }) => port.postMessage(makeDraft(world, cup));

/** 名声度のために、よその大会を決勝まで計算する。画面を止めないように、裏で1つずつ行う（ui/fameKeeper.ts） */
import { useIntakeSince } from '../core/newcomers';
import { makeDraft, type CupDraft, type FameCupInfo, type FameWorld } from './fame';

export interface FameJob { world: FameWorld; cup: FameCupInfo }

const port = self as unknown as { onmessage: ((e: MessageEvent<FameJob>) => void) | null; postMessage: (m: CupDraft) => void };
port.onmessage = ({ data: { world, cup } }) => {
  // 別のスレッドなので、選手の作りかたを変える年も、ここで決めておく
  useIntakeSince(world.worldSeed, world.intakeSince, world.luckSince);
  port.postMessage(makeDraft(world, cup));
};

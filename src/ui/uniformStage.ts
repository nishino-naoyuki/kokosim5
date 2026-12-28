import * as THREE from 'three';
import type { UniformDesign } from '../core/types';
import { createFormStage } from '../dev/formEditor';
import { STAND, pose } from '../render/ceremony/actors';
import { createFielderAssetPool, type AnimatedFielder3D, type FielderAssetPool } from '../render/fielderRig';
import { create3DBatterRig } from '../render/matchPlayers';
import type { AnimatedBatter3D } from '../render/batterRig';
import { playerStyle } from '../render/uniformStyle';

/** 帽子で守る選手か、ヘルメットの打者か */
export type StageMan = 'CAP' | 'HELMET';
export type StageSide = 'FRONT' | 'RIGHT' | 'BACK' | 'LEFT';

/** 選手から見た向き。RIGHT は、選手の右の体側 */
const YAW: Record<StageSide, number> = { FRONT: 0, RIGHT: -Math.PI / 2, BACK: Math.PI, LEFT: Math.PI / 2 };
const FACES = { CAP: { faceSeed: 'uniform-model-7', personality: 'MOODMAKER' }, HELMET: { faceSeed: 'uniform-model-9' } } as const;
const DISTANCE = 4.5;
const BODY_Y = 0.93;
const LEGS_Y = 0.3;
const LEGS_DISTANCE = 1.9;

/** ユニフォームの見本。試合の守備の選手と打者を、そのまま立たせる。指でなぞると、好きな向きから見られる */
export class UniformStage {
  private readonly view = document.createElement('div');
  private readonly men = new THREE.Group();
  private readonly stage: ReturnType<typeof createFormStage>;
  private pool: FielderAssetPool | null = null;
  private fielder: AnimatedFielder3D | null = null;
  private batter: AnimatedBatter3D | null = null;
  private shown = '';
  private raf = 0;
  /** カメラが見る点。ソックスを選ぶときは、足もとへ寄る */
  private readonly center = new THREE.Vector3(0, BODY_Y, 0);
  private side: StageSide = 'FRONT';

  constructor() {
    this.view.className = 'ue-canvas';
    this.stage = createFormStage({
      group: this.men, scenery: [], center: this.center,
      views: (['FRONT', 'RIGHT', 'BACK', 'LEFT'] as const).map((k) => [k, () => [Math.sin(YAW[k]), 0.06, Math.cos(YAW[k])]]),
      distance: () => (this.center.y === LEGS_Y ? LEGS_DISTANCE : DISTANCE),
      dispose: () => { this.pool?.dispose(); this.batter?.dispose(); },
    }, this.view);
    this.turn('FRONT');
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      this.stage.placeCamera();
      this.stage.render();
    };
    loop();
  }

  mount(host: HTMLElement): void {
    if (this.view.parentElement !== host) host.append(this.view);
  }

  show(u: UniformDesign, man: StageMan): void {
    const key = JSON.stringify([u, man]);
    if (key === this.shown) return;
    this.shown = key;
    const style = { ...playerStyle(u), jerseyNumber: 1, face: FACES[man] };
    if (man === 'CAP') {
      if (this.pool) this.pool.setTeamColors(style);
      else {
        this.pool = createFielderAssetPool(style);
        this.fielder = this.pool.createFielder('SS', 1, FACES.CAP);
        this.men.add(this.fielder.group);
        pose(this.fielder, STAND);
      }
    } else if (this.batter) this.batter.setUniform(style);
    else {
      this.batter = create3DBatterRig(style);
      this.men.add(this.batter.group);
      this.batter.setRunnerMotion({ posture: 'STAND', bat: true, cycleRad: 0, speedMps: 0, dtSec: 1 });
    }
    if (this.fielder) this.fielder.group.visible = man === 'CAP';
    if (this.batter) this.batter.group.visible = man === 'HELMET';
  }

  look(at: 'BODY' | 'LEGS'): void {
    const y = at === 'LEGS' ? LEGS_Y : BODY_Y;
    if (this.center.y === y) return;
    this.center.y = y;
    this.turn(this.side);
  }

  turn(side: StageSide): void {
    this.side = side;
    this.stage.setView(['FRONT', 'RIGHT', 'BACK', 'LEFT'].indexOf(side), 'R');
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.stage.dispose();
    this.view.remove();
  }
}

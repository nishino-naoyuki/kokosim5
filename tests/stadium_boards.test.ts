import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { buildStadium, getAllStadiumCatalog } from '../src/render/stadium';
import { BOARD_ROWS, boardSourceOf } from '../src/render/stadiumBoards';
import { getStadiumLook, STADIUM_LOOKS } from '../src/render/stadiumLook';
import { buildStadiumSurroundings, SCOREBOARD_FACE } from '../src/render/stadiumParts';

const all = getAllStadiumCatalog().map((e) => e.spec);
const official = [...new Map(all.filter((s) => s.kind === 'OFFICIAL').map((s) => [s.name, s])).values()];

describe('球場ごとの得点板', () => {
  it('表の球場名はすべて実在し、どの公式球場にも盤面の指定か作り込みがある', () => {
    const names = new Set(official.map((s) => s.name));
    expect(Object.keys(BOARD_ROWS).filter((n) => !names.has(n))).toEqual([]);
    const own = (n: string) => { const b = STADIUM_LOOKS[n].board; return !!(b.lineups || b.twin) || ['KOSHIEN', 'JINGU', 'YOKOHAMA'].includes(b.shape); };
    expect([...names].filter((n) => !STADIUM_LOOKS[n].board.face && !own(n))).toEqual([]);
    // 作り込んである球場を、表で上書きしない
    expect([...names].filter((n) => own(n) && STADIUM_LOOKS[n].board.face)).toEqual([]);
  });

  it('写真か資料で方式を確かめた球場が、推定に戻っていない', () => {
    for (const [n, kind] of [['豊橋市民球場', 'LED'], ['高砂市野球場', 'PANEL'], ['仙台市民球場', 'FLIP'], ['青森市営野球場', 'LAMP'], ['見附運動公園野球場', 'PANEL'], ['しらさわグリーンパーク野球場', 'LED']] as const) {
      expect(boardSourceOf(n), n).not.toBe('EST');
      expect(STADIUM_LOOKS[n].board.face?.kind, n).toBe(kind);
    }
  });

  // 打者の目から板の3か所×5列を見通す。エスコンは自前の屋根の梁がかかるため除く
  for (const part of [0, 1, 2]) it(`木やフェンスが得点板を隠さない（${part + 1}/3）`, () => {
    const pen = new Proxy({}, { get: () => () => ({ addColorStop: () => undefined }), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
    const hidden: string[] = [];
    const eye = new THREE.Vector3(0, 2, 2);
    official.filter((s, i) => i % 3 === part && !s.name.startsWith('エスコン')).forEach((spec) => {
      const g = buildStadiumSurroundings(spec, getStadiumLook(spec)!);
      g.add(buildStadium(spec));
      g.updateMatrixWorld(true);
      const face = g.getObjectByName(SCOREBOARD_FACE) as THREE.Mesh<THREE.PlaneGeometry>;
      const { width, height } = face.geometry.parameters;
      for (const u of [-0.45, -0.22, 0, 0.22, 0.45]) for (const v of [-0.42, 0, 0.42]) {
        const p = face.localToWorld(new THREE.Vector3(u * width, v * height, 0));
        const far = p.distanceTo(eye);
        const hits = new THREE.Raycaster(eye, p.sub(eye).normalize(), 0.1, far - 0.4).intersectObject(g, true);
        if (hits.some(({ object: o }) => { const m = (o as THREE.Mesh).material as THREE.Material; return o.visible && !m.transparent && !m.alphaTest; })) hidden.push(spec.name);
      }
    });
    expect([...new Set(hidden)]).toEqual([]);
  }, 60_000);
});

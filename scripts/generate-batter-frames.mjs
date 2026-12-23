// pose_data_v6.json（正本）から src/render/batterBoneData.ts を生成する。
// 使い方: node scripts/generate-batter-frames.mjs
// batterBoneData.ts は手で編集しないこと。変更は JSON 側で行い、このスクリプトで再生成する。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsonPath = path.join(root, 'public', 'batting', 'pose_data_v6.json');
const outPath = path.join(root, 'src', 'render', 'batterBoneData.ts');

const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const frames = data.frames;
if (!Array.isArray(frames) || frames.length !== 96) {
  throw new Error(`frames は96コマであること（現在: ${frames?.length}）`);
}

const toFrame = (f, i) => {
  const joints = f.joints_world_m;
  const rot = f.rotations_deg;
  if (!joints || !rot) throw new Error(`frame ${i}: joints_world_m / rotations_deg がありません`);
  const outJoints = {};
  for (const [key, xyz] of Object.entries(joints)) {
    if (!Array.isArray(xyz) || xyz.length !== 3) throw new Error(`frame ${i}: ${key} の形式が不正`);
    outJoints[key] = xyz;
  }
  return {
    joints: outJoints,
    rot: {
      pelvis_open: rot.pelvis_open,
      chest_open: rot.chest_open,
      head_yaw: rot.head_yaw,
      head_pitch: rot.head_pitch,
    },
  };
};

const body = frames.map((f, i) => '  ' + JSON.stringify(toFrame(f, i))).join(',\n');

const source = `// 自動生成ファイル。直接編集しないこと。
// 正本: public/batting/pose_data_v6.json
// 再生成: node scripts/generate-batter-frames.mjs

export interface BatterRotationsDeg {
  pelvis_open: number;
  chest_open: number;
  head_yaw: number;
  head_pitch: number;
}

export interface BatterFrameData {
  joints: Record<string, [number, number, number]>;
  rot: BatterRotationsDeg;
}

export const CHATGPT_BATTER_96_FRAMES: BatterFrameData[] = [
${body}
];
`;

fs.writeFileSync(outPath, source, 'utf8');
console.log(`wrote ${outPath} (${frames.length} frames)`);

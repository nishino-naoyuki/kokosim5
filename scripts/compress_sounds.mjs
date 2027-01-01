/**
 * 大きな効果音を mp3 に圧縮する。元の wav は sound_src/、ゲームで使うのは public/sound/。
 * 使い方：sound_src/ に wav を置いて `node scripts/compress_sounds.mjs`（ffmpeg が要る）。
 * 打球や捕球などの短い音は、遅れないよう wav のまま public/sound/ に置く。
 *
 * くり返しの音は、mp3 の前後にできるわずかな無音で途切れないよう、頭に「終わりの部分」、
 * 終わりに「頭の部分」を足し、sound_config.json の loop [始まりの秒, 長さの秒] の間だけをくり返す。
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';

const [SRC, OUT] = ['sound_src', 'public/sound'];
const LOOPS = ['crowd_ambient', 'cheer_drum', 'cheer_chance', 'cicada', 'footsteps', 'march'];
/** 前後に足す秒と、くり返しの始まり（足した分の中ほど。解読で頭が少しずれても、はみ出さない） */
const [PAD, FROM] = [0.2, 0.1];

const configUrl = `${OUT}/sound_config.json`;
let config = readFileSync(configUrl, 'utf8');
for (const file of readdirSync(SRC).filter((f) => f.endsWith('.wav'))) {
  const key = file.slice(0, -4);
  const [src, out] = [`${SRC}/${file}`, `${OUT}/${key}.mp3`];
  const sec = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=duration', '-of', 'csv=p=0', src]).toString());
  const wrap = LOOPS.includes(key)
    ? ['-filter_complex', `[0]asplit=3[a][b][c];[a]atrim=start=${sec - PAD}[h];[b]anull[m];[c]atrim=end=${PAD},asetpts=N/SR/TB[t];[h]asetpts=N/SR/TB[h2];[h2][m][t]concat=n=3:v=0:a=1`] : [];
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, ...wrap, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-q:a', '4', out]);
  config = config.replace(new RegExp(`"file": "${key}\\.(?:wav|mp3)", ("volume": [\\d.]+)(?:, "loop": \\[[^\\]]*\\])?`), (_, v) => `"file": "${key}.mp3", ${v}${wrap.length ? `, "loop": [${FROM}, ${sec}]` : ''}`)
    .replace(`"${key}.wav"`, `"${key}.mp3"`);
  console.log(`${file}  ${Math.round(statSync(src).size / 1024)}KB → ${Math.round(statSync(out).size / 1024)}KB`);
}
writeFileSync(configUrl, config);

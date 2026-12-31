/**
 * 読み込み画面を歩く犬（public/loading/dog.svg）を描く。左向きのコマを横に並べた1枚の絵。
 *   node scripts/build_loading_dog.mjs
 */
import fs from 'node:fs';

const [W, H, FRAMES] = [180, 140, 8];
const GROUND = 128;
const n = (v) => Math.round(v * 10) / 10;
const LINE = 'stroke="#4a2c17" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"';

/** 脚：付け根から、ひざ、足先まで。phase は歩きの進み（0〜1）。半分は地面で後ろへ流れ、半分は持ち上げて前へ戻す */
function leg(x, y, phase, hind, color) {
  const p = ((phase % 1) + 1) % 1;
  const down = p < 0.5;
  const u = down ? p * 2 : (p - 0.5) * 2;
  const foot = x + (down ? -15 + 30 * u : 15 - 30 * u);
  const lift = down ? 0 : 11 * Math.sin(Math.PI * u);
  const fy = GROUND - 5 - lift;
  const [kx, ky] = [(x + foot) / 2 + (hind ? 7 : -3) - (down ? 0 : 4), (y + fy) / 2 + 2];
  const d = `M${n(x)} ${y}Q${n(kx)} ${n(ky)} ${n(foot)} ${n(fy)}l-4 0`;
  return `<path d="${d}" fill="none" stroke="#4a2c17" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M${n(foot)} ${n(fy)}l-4 0" stroke="#fff3dd" stroke-width="12" stroke-linecap="round"/>`;
}

function frame(i) {
  const t = i / FRAMES;
  const bob = 1.8 * Math.cos(t * Math.PI * 4);
  const nod = 2.4 * Math.cos(t * Math.PI * 4 + 0.8);
  const wag = 9 * Math.sin(t * Math.PI * 4);
  return `<g transform="translate(${i * W} 0)">
    <ellipse cx="94" cy="${GROUND + 3}" rx="54" ry="5" fill="#000" opacity=".22"/>
    ${leg(76, 88, t + 0.5, false, '#c17a35')}${leg(128, 86, t + 0.25, true, '#c17a35')}
    <g transform="translate(0 ${n(bob)})">
      <g transform="rotate(${n(wag)} 140 66)"><path d="M136 70C150 66 160 52 150 40C142 31 128 36 131 46C134 53 142 49 141 45" fill="none" stroke="#4a2c17" stroke-width="19" stroke-linecap="round"/><path d="M136 70C150 66 160 52 150 40C142 31 128 36 131 46C134 53 142 49 141 45" fill="none" stroke="#e09a4a" stroke-width="13" stroke-linecap="round"/></g>
      <path d="M64 62C80 53 122 54 138 62C149 70 147 92 134 97C116 103 84 104 68 98C54 92 52 70 64 62Z" fill="#e09a4a" ${LINE}/>
      <path d="M62 92C82 101 114 101 133 95C116 104 84 105 68 98Z" fill="#fff3dd"/>
      <g transform="translate(0 ${n(nod)})">
        <path d="M60 28L64 6L80 24Z" fill="#c17a35" ${LINE}/>
        <path d="M28 48C30 28 48 18 66 22C84 27 90 44 84 60C79 74 62 80 48 76C38 74 34 70 30 68C20 68 12 64 13 58C14 52 22 51 28 48Z" fill="#e09a4a" ${LINE}/>
        <path d="M29 51C36 50 41 55 42 62C43 69 50 74 58 76C48 78 38 74 31 68C21 68 13 64 14 58C15 53 22 52 29 51Z" fill="#fff3dd"/>
        <path d="M42 26L38 7L58 21Z" fill="#e09a4a" ${LINE}/><path d="M44 22L42 13L52 20Z" fill="#f6c9a0"/>
        <ellipse cx="14.5" cy="55" rx="5" ry="4.2" fill="#2b1a10"/><path d="M17 63Q25 68 32 62" fill="none" ${LINE}/>
        <circle cx="41" cy="44" r="3.9" fill="#2b1a10"/><circle cx="39.8" cy="42.6" r="1.3" fill="#fff"/><ellipse cx="40" cy="35" rx="4.4" ry="2.4" fill="#fff3dd"/>
        <path d="M66 74C73 72 80 66 83 58L89 64C86 74 78 81 70 83Z" fill="#d6303a" ${LINE}/><circle cx="71" cy="84" r="4.6" fill="#ffd23c" stroke="#4a2c17" stroke-width="2.4"/>
      </g>
    </g>
    ${leg(70, 90, t, false, '#e09a4a')}${leg(134, 86, t + 0.75, true, '#e09a4a')}
  </g>`;
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * FRAMES}" height="${H}" viewBox="0 0 ${W * FRAMES} ${H}">${Array.from({ length: FRAMES }, (_, i) => frame(i)).join('')}</svg>`;
fs.writeFileSync('public/loading/dog.svg', svg.replace(/>\s+</g, '><'));
console.log('public/loading/dog.svg', Math.round(svg.length / 1024), 'KB');

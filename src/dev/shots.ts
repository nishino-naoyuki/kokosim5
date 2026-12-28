/**
 * 確認用の場面を、連続写真にして並べる（/?debug=…&shots=20&from=1&to=8）。
 * 時計を差しかえてコマ送りするので、画面が裏に隠れていても最後まで進む。
 */
const real = { raf: window.requestAnimationFrame, timeout: window.setTimeout, clear: window.clearTimeout, cancel: window.cancelAnimationFrame, now: performance.now };

export function startShots(query: URLSearchParams): { begin: () => void } {
  const count = Number(query.get('shots')) || 20;
  const [from, to] = [Number(query.get('from') ?? 0), Number(query.get('to') ?? 8)];
  let clock = real.now.call(performance);
  let id = 1e6;
  let frames: [number, FrameRequestCallback][] = [];
  let timers: [number, number, () => void][] = [];
  performance.now = () => clock;
  window.requestAnimationFrame = (f) => { frames.push([++id, f]); return id; };
  window.cancelAnimationFrame = (i) => { frames = frames.filter(([k]) => k !== i); };
  window.setTimeout = ((f: (...a: unknown[]) => void, ms = 0, ...a: unknown[]) => { timers.push([++id, clock + ms, () => f(...a)]); return id; }) as typeof window.setTimeout;
  window.clearTimeout = (i) => { timers = timers.filter(([k]) => k !== i); real.clear.call(window, i); };
  const channel = new MessageChannel();
  const breathe = () => new Promise<void>((done) => { channel.port1.onmessage = () => done(); channel.port2.postMessage(0); });

  const wall = document.createElement('div');
  wall.style.cssText = `position:fixed;inset:0;z-index:99999;background:#222;display:grid;grid-template-columns:repeat(${query.get('cols') ?? 5},1fr);gap:2px;align-content:start;overflow:auto`;
  let t0 = Infinity;
  void (async () => {
    for (let taken = 0; taken < count;) {
      clock += 1000 / 60;
      const due = timers.filter(([, at]) => at <= clock);
      timers = timers.filter(([, at]) => at > clock);
      due.forEach(([, , f]) => f());
      const run = frames;
      frames = [];
      run.forEach(([, f]) => f(clock));
      const t = (clock - t0) / 1000;
      if (t >= from + ((to - from) * taken) / count) {
        taken++;
        const view = document.querySelector<HTMLCanvasElement>('#app canvas, canvas[data-engine]');
        const cell = document.createElement('div');
        cell.style.cssText = 'position:relative;font:700 12px sans-serif;color:#fde047';
        if (view) {
          const c = document.createElement('canvas');
          const wide = Number(query.get('cols') ?? 5) > 2 ? 640 : 1280;
          [c.width, c.height] = [wide, Math.round((wide * view.height) / view.width)];
          c.style.width = '100%';
          c.getContext('2d')!.drawImage(view, 0, 0, c.width, c.height);
          cell.append(c);
        }
        const word = [...document.querySelectorAll('.co-call, .co-homerun, .co-score, .inning-board')].map((e) => e.textContent?.replace(/\s+/g, ' ').trim()).join('｜');
        const label = document.createElement('span');
        label.style.cssText = 'position:absolute;left:2px;top:0;background:#000a';
        label.textContent = `${t.toFixed(1)}秒 ${word.slice(0, 24)}`;
        cell.append(label);
        wall.append(cell);
      }
      await breathe();
    }
    document.body.append(wall);
    Object.assign(window, { requestAnimationFrame: real.raf, setTimeout: real.timeout, clearTimeout: real.clear, cancelAnimationFrame: real.cancel });
    wall.dataset.done = '1';
  })();
  return { begin: () => { t0 = clock; } };
}

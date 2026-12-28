import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStadiumMatch } from '../src/dev/stadiumMatch';
import { startTrialGame } from '../src/game/state';
import { getAllStadiumCatalog } from '../src/render/stadium';
import { openDebugMatch, renderMatchScreen } from '../src/ui/screens/match';

describe('投球画面と打球画面の出し分け', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('得点の間に走者の印はなく、右端にだけある。始めは投球画面', () => {
    vi.stubGlobal('location', { hash: '#/match', href: '', assign: vi.fn() });
    startTrialGame(createStadiumMatch(getAllStadiumCatalog()[0].spec, undefined, 'a').game);
    openDebugMatch({ opening: false, hold: true, speed: 1 });
    const html = renderMatchScreen();
    expect(html).not.toContain('sb-center-diamond');
    expect(html).toContain('score-runners-diamond');
    expect(html).toContain('tv-live-runner-card');
    expect(html).not.toMatch(/koshien-match-screen[^"]*in-play/);
  });
  it('走者の図は投球画面で、選手の札は打球画面で隠す', () => {
    const css = readFileSync('src/ui/app.css', 'utf8');
    const rule = css.match(/([^{}]*:not\(\.in-play\) \.tv-live-runner-card)\s*\{([^}]*)\}/);
    expect(rule?.[2]).toContain('display: none');
    expect(rule?.[1]).toContain('.in-play .tv-batter-card');
    expect(rule?.[1]).toContain('.in-play .tv-pitcher-card');
  });
});

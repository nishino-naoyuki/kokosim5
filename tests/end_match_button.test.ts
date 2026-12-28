import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStadiumMatch } from '../src/dev/stadiumMatch';
import { startTrialGame } from '../src/game/state';
import { getAllStadiumCatalog } from '../src/render/stadium';
import { openDebugMatch, openFixture, renderMatchScreen, startExhibitionMatch } from '../src/ui/screens/match';

const BUTTON = 'この試合を終わる';

describe('「この試合を終わる」ボタン', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('球場ビューから始めた試合だけに出る', () => {
    vi.stubGlobal('location', { hash: '#/match', href: '', assign: vi.fn() });
    const { game, fixture } = createStadiumMatch(getAllStadiumCatalog()[0].spec, undefined, 'a');
    startTrialGame(game);
    openDebugMatch({ opening: false, hold: true, speed: 1 });
    expect(renderMatchScreen()).toContain('data-act="call-time"');
    expect(renderMatchScreen()).not.toContain(BUTTON);
    openFixture(fixture, '/stadium-view.html');
    startExhibitionMatch();
    expect(renderMatchScreen()).toContain(BUTTON);
  });
});

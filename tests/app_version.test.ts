import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { renderTitle } from '../src/ui/screens/title';

it('タイトルに、Android版と同じ版が出る', () => {
  const version = /versionName "([^"]+)"/.exec(readFileSync('android/app/build.gradle', 'utf8'))![1];
  expect(renderTitle()).toContain(`v${version}<`);
});

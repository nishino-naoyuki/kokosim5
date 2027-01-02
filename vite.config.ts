import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { formSavePlugin } from './scripts/formSavePlugin';
import { phonePagePlugin } from './scripts/phonePagePlugin';
import { trimBuildPlugin } from './scripts/trimBuildPlugin';

/** タイトルに出す版。Android版の番号と同じものを使い、ずれないようにする */
const version = /versionName "([^"]+)"/.exec(readFileSync(new URL('./android/app/build.gradle', import.meta.url), 'utf8'))?.[1] ?? '';

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [formSavePlugin(fileURLToPath(new URL('./src/data', import.meta.url))), phonePagePlugin(), trimBuildPlugin()],
  // 素材の元画像は、保存中のファイルに触れるとサーバーが止まるので見張らない
  server: { watch: { ignored: ['**/face_parts*/**', '**/facility_items*/**', '**/manager_parts*/**', '**/ceremony_parts*/**', '**/*.zip', '**/android/**'] } },
  // アプリ版に写した index.html（android の中）を、入口と取り違えないようにする
  optimizeDeps: { entries: ['*.html'] },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});

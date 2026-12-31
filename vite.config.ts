import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { formSavePlugin } from './scripts/formSavePlugin';

export default defineConfig({
  plugins: [formSavePlugin(fileURLToPath(new URL('./src/data', import.meta.url)))],
  // 素材の元画像は、保存中のファイルに触れるとサーバーが止まるので見張らない
  server: { watch: { ignored: ['**/face_parts*/**', '**/facility_items*/**', '**/manager_parts*/**', '**/ceremony_parts*/**', '**/*.zip'] } },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});

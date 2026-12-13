import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

/**
 * DEMO_MODE: بدون Firebase بالا بیایید.
 * - true:  ورود فقط با یک نام (بدون رمز)؛ همه داده‌ها در localStorage همین
 *          مرورگر ذخیره می‌شود (src/demo/*). برای تست محلی و دموی سریع.
 * - false: ورود/داده‌ها واقعی از طریق Firebase (auth + firestore).
 * برای برگشت به حالت واقعی فقط این خط را false کنید.
 */
const DEMO_MODE = true;

export default defineConfig(() => {
  return {
    define: {
      __DEMO_MODE__: JSON.stringify(DEMO_MODE),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
        ...(DEMO_MODE
          ? {
              'firebase/auth': path.resolve(__dirname, 'src/demo/mockAuth.ts'),
              'firebase/firestore': path.resolve(__dirname, 'src/demo/mockFirestore.ts'),
            }
          : {}),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});

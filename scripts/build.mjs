import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { generateAllIcons } from './gen-icons.mjs';

const root = process.cwd();
const distDir = resolve(root, 'dist');

async function main() {
  const iconsDir = resolve(root, 'public', 'icons');
  if (!existsSync(resolve(iconsDir, '128.png'))) {
    generateAllIcons(iconsDir);
  }

  rmSync(distDir, { recursive: true, force: true });
  mkdirSync(distDir, { recursive: true });

  // 1. Build popup.html and app.html UI pages
  await build({
    configFile: false,
    root,
    base: './',
    plugins: [react()],
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      rollupOptions: {
        input: {
          popup: resolve(root, 'popup.html'),
          app: resolve(root, 'app.html'),
        },
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/echarts') || id.includes('node_modules/zrender')) {
              return 'echarts';
            }
            if (id.includes('node_modules/pinyin-pro')) {
              return 'pinyin';
            }
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
              return 'react-vendor';
            }
            return undefined;
          },
        },
      },
    },
  });

  // 2. Build self-contained MV3 background service worker (single ESM bundle)
  await build({
    configFile: false,
    root,
    publicDir: false,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      lib: {
        entry: resolve(root, 'src/extension/background.ts'),
        formats: ['es'],
        fileName: () => 'background.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  // 3. Build self-contained MAIN-world content script (IIFE)
  await build({
    configFile: false,
    root,
    publicDir: false,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      lib: {
        entry: resolve(root, 'src/extension/content-main.ts'),
        name: 'MiliastraMainObserver',
        formats: ['iife'],
        fileName: () => 'content-main.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  // 4. Build self-contained ISOLATED-world content script (IIFE)
  await build({
    configFile: false,
    root,
    publicDir: false,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      lib: {
        entry: resolve(root, 'src/extension/content-isolated.ts'),
        name: 'MiliastraIsolatedBridge',
        formats: ['iife'],
        fileName: () => 'content-isolated.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  // 5. Copy manifest and public static assets
  copyFileSync(resolve(root, 'manifest.json'), resolve(distDir, 'manifest.json'));
  copyFileSync(resolve(root, 'public/theme-init.js'), resolve(distDir, 'theme-init.js'));
  cpSync(resolve(root, 'public/icons'), resolve(distDir, 'icons'), { recursive: true });
  if (existsSync(resolve(root, 'public/_locales'))) {
    cpSync(resolve(root, 'public/_locales'), resolve(distDir, '_locales'), { recursive: true });
  }

  console.log('MV3 extension build completed in dist/');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

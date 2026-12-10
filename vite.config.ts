import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

// Authoring material kept beside the runtime art in public/ (rig frames, review
// sheets, masters). The game never requests these paths, so they are removed
// from dist after the copy; the originals in public/ are untouched.
const NON_RUNTIME_ASSETS = [
  'assets/sources',
  'assets/chapter/v03/sources',
  'assets/chapter/v03/motion/sources',
];

function pruneAuthoringAssets(): Plugin {
  let outDir = 'dist';
  return {
    name: 'tan-nguyet-prune-authoring-assets',
    apply: 'build',
    configResolved(config) { outDir = resolve(config.root, config.build.outDir); },
    async closeBundle() {
      for (const path of NON_RUNTIME_ASSETS) await rm(resolve(outDir, path), { recursive: true, force: true });
    },
  };
}

// Local folders that hold copies, logs and generated output, never game source:
// .local-backups alone has 60k+ files and hundreds of copied index.html pages.
// Watching or dependency-scanning them blocked the dev server's event loop for
// over a minute before the first page could load (measured 17/11/2026).
const NOT_SOURCE = [
  '**/.local-backups/**', '**/.cache/**', '**/test-results/**', '**/playwright-report/**',
  '**/dist/**', '**/.vercel/**', '**/docs/**',
];

export default defineConfig({
  base: './',
  plugins: [pruneAuthoringAssets()],
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    watch: { ignored: NOT_SOURCE },
    // Transform the title and game module graphs while the server starts,
    // so the first page and the first "Bắt đầu" do not wait on them.
    warmup: { clientFiles: ['./src/main.ts', './src/game/createDemoGame.ts'] },
  },
  // Only the two real pages; otherwise Vite crawls every *.html beneath the
  // root, including the backup copies and QA galleries listed above.
  optimizeDeps: { entries: ['index.html', 'foundation.html'] },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: {
    target: 'es2022',
    rolldownOptions: {
      input: { demo: 'index.html', foundation: 'foundation.html' },
      output: { codeSplitting: { groups: [{ name: 'phaser', test: /node_modules[\\/]phaser/ }] } },
    },
  },
});

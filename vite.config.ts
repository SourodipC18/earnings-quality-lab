import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));

function walkDir(dir: string, baseDir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkDir(fullPath, baseDir));
    } else {
      const rel = '/' + path.relative(baseDir, fullPath).split(path.sep).join('/');
      if (rel !== '/sw.js') {
        results.push(rel);
      }
    }
  }
  return results;
}

function offlinePrecachePlugin(): Plugin {
  return {
    name: 'offline-precache-manifest',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(ROOT_DIR, 'dist');
      const swPath = path.join(distDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      const assetUrls = ['/', ...walkDir(distDir, distDir)];
      const uniqueUrls = Array.from(new Set(assetUrls));
      const hash = crypto
        .createHash('sha256')
        .update(uniqueUrls.join('\n') + Date.now().toString())
        .digest('hex')
        .slice(0, 12);

      let swContent = fs.readFileSync(swPath, 'utf-8');
      swContent = swContent
        .replace('__CACHE_VERSION__', `accrual-lens-offline-${hash}`)
        .replace('"__PRECACHE_URLS__"', JSON.stringify(uniqueUrls, null, 2));
      fs.writeFileSync(swPath, swContent, 'utf-8');
    },
  };
}

export default defineConfig({
  plugins: [react(), offlinePrecachePlugin()],
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/xlsx')) return 'xlsx-vendor';
          if (
            id.includes('node_modules/recharts') ||
            id.includes('node_modules/d3-') ||
            id.includes('node_modules/victory-vendor')
          ) {
            return 'charts-vendor';
          }
          if (
            id.includes('node_modules/react/') ||
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/scheduler/')
          ) {
            return 'react-vendor';
          }
        },
      },
    },
  },
});

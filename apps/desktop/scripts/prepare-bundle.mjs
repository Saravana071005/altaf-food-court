import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const desktopRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(desktopRoot, '../..');

const appStageDir = path.join(desktopRoot, 'app');
const bundleDir = path.join(desktopRoot, 'bundle');
const bundleBackend = path.join(bundleDir, 'backend');
const bundleAdminDist = path.join(bundleDir, 'admin-dist');

const srcBackend = path.join(repoRoot, 'backend');
const srcAdminDist = path.join(repoRoot, 'apps', 'admin', 'dist');

const verifyScript = path.join(desktopRoot, 'scripts', 'verify-backend-deps.mjs');

if (!fs.existsSync(path.join(srcAdminDist, 'index.html'))) {
  throw new Error(`Admin build output missing at ${srcAdminDist}. Run "npm run build:admin" first.`);
}

console.log('[Bundle] Verifying backend source imports and dependencies...');
execFileSync(process.execPath, [verifyScript, '--target=source'], {
  cwd: desktopRoot,
  stdio: 'inherit',
});

console.log('[Bundle] Staging self-contained desktop resources...');
fs.rmSync(appStageDir, { recursive: true, force: true });
fs.rmSync(bundleDir, { recursive: true, force: true });

fs.mkdirSync(appStageDir, { recursive: true });
fs.mkdirSync(bundleBackend, { recursive: true });
fs.mkdirSync(bundleAdminDist, { recursive: true });

// 0. Stage minimal Electron app directory with zero npm dependencies so electron-builder never touches workspace node_modules
for (const entry of ['main.cjs', 'preload.cjs', 'build']) {
  fs.cpSync(path.join(desktopRoot, entry), path.join(appStageDir, entry), { recursive: true });
}
fs.writeFileSync(
  path.join(appStageDir, 'package.json'),
  JSON.stringify(
    {
      name: 'althaf-food-court-desktop',
      version: '2.0.0',
      productName: 'ALTHAF FOOD COURT',
      description: 'ALTHAF FOOD COURT — Windows Desktop Admin Control Center',
      author: 'ALTHAF FOOD COURT',
      main: 'main.cjs',
      private: true,
    },
    null,
    2
  )
);

// 1. Copy Admin static dist
fs.cpSync(srcAdminDist, bundleAdminDist, { recursive: true });

// 2. Copy Backend source, package manifests, seed assets, and .env.example (NEVER copy real .env!)
for (const entry of ['src', 'public', 'scripts', 'package.json', '.env.example']) {
  const from = path.join(srcBackend, entry);
  const to = path.join(bundleBackend, entry);
  if (fs.existsSync(from)) {
    fs.cpSync(from, to, { recursive: true });
  }
}

// 4. Install production backend dependencies locally inside bundle/backend (never hoisted to parent workspace node_modules)
console.log('[Bundle] Installing production backend dependencies inside bundle/backend...');
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
execFileSync(
  npmCmd,
  ['install', '--omit=dev', '--no-audit', '--no-fund', '--workspaces=false', '--install-strategy=hoisted'],
  {
    cwd: bundleBackend,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  }
);

console.log('[Bundle] Verifying self-contained bundle/backend production dependencies...');
execFileSync(process.execPath, [verifyScript, '--target=bundle'], {
  cwd: desktopRoot,
  stdio: 'inherit',
});

console.log('[Bundle] Self-contained Electron app & bundle ready at:', bundleDir);

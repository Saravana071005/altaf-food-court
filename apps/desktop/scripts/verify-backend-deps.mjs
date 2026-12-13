import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { builtinModules, createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const desktopRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(desktopRoot, '../..');

const builtinSet = new Set([
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`),
]);

function walkJsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkJsFiles(full, out);
    } else if (/\.(js|mjs|cjs)$/i.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function normalizePackageRoot(specifier) {
  const clean = String(specifier || '').trim();
  if (!clean || clean.startsWith('.') || clean.startsWith('/')) return null;
  if (clean.startsWith('node:') || builtinSet.has(clean)) return null;
  if (clean.startsWith('@')) {
    const parts = clean.split('/');
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : clean;
  }
  return clean.split('/')[0];
}

function extractExternalImports(backendDir) {
  const roots = [path.join(backendDir, 'src'), path.join(backendDir, 'scripts')];
  const files = roots.flatMap((r) => walkJsFiles(r));
  const used = new Map(); // pkgRoot -> Set<relFile>

  const patterns = [
    /(?:^|[\s;{}()])import\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/gm,
    /(?:^|[\s;{}()])export\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/gm,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];

  for (const filePath of files) {
    const raw = fs
      .readFileSync(filePath, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');

    const rel = path.relative(backendDir, filePath).replace(/\\/g, '/');
    for (const regex of patterns) {
      regex.lastIndex = 0;
      let match;
      while ((match = regex.exec(raw)) !== null) {
        const pkg = normalizePackageRoot(match[1]);
        if (!pkg) continue;
        if (!used.has(pkg)) used.set(pkg, new Set());
        used.get(pkg).add(rel);
      }
    }
  }

  return { filesCount: files.length, used };
}

function findPackageJsonUpward(depName, fromDir, floorDir) {
  const relParts = [...depName.split('/')];
  let cur = fromDir;
  while (true) {
    const candidate = path.join(cur, 'node_modules', ...relParts, 'package.json');
    if (fs.existsSync(candidate)) {
      return candidate;
    }
    const parent = path.dirname(cur);
    if (parent === cur || (floorDir && path.resolve(cur) === path.resolve(floorDir))) {
      break;
    }
    cur = parent;
  }
  return null;
}

function verifyTransitiveDependencyTree(backendDir, rootProdDeps, { requireIsolated }) {
  const visited = new Set();
  const missing = [];
  const floorDir = requireIsolated ? backendDir : repoRoot;
  let edgeCount = 0;

  function walk(depsObj, parentLabel, parentDir) {
    for (const depName of Object.keys(depsObj || {})) {
      const visitKey = `${parentDir}::${depName}`;
      if (visited.has(visitKey)) continue;
      visited.add(visitKey);
      edgeCount += 1;

      const resolvedPkgJson = findPackageJsonUpward(depName, parentDir, floorDir);
      if (!resolvedPkgJson) {
        missing.push(`${parentLabel} -> ${depName}`);
        continue;
      }

      const subPkgDir = path.dirname(resolvedPkgJson);
      const subPkg = JSON.parse(fs.readFileSync(resolvedPkgJson, 'utf8'));
      walk(subPkg.dependencies, depName, subPkgDir);
    }
  }

  walk(rootProdDeps, path.basename(backendDir), backendDir);

  if (missing.length > 0) {
    throw new Error(
      `[DepCheck] Missing transitive production dependencies in ${backendDir}:\n  - ${missing.join('\n  - ')}`
    );
  }
  return edgeCount;
}

function verifyBackendRoot(backendDir, { requireLocalNodeModules = false } = {}) {
  const label = path.relative(repoRoot, backendDir) || backendDir;
  const pkgJsonPath = path.join(backendDir, 'package.json');
  if (!fs.existsSync(pkgJsonPath)) {
    throw new Error(`[DepCheck] Missing package.json in ${backendDir}`);
  }

  const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
  const prodDeps = pkgJson.dependencies || {};
  const devDeps = pkgJson.devDependencies || {};
  const { filesCount, used } = extractExternalImports(backendDir);

  const missingFromPkgJson = [];
  const inDevDepsOnly = [];

  for (const [pkg, sources] of used.entries()) {
    if (!Object.hasOwn(prodDeps, pkg)) {
      if (Object.hasOwn(devDeps, pkg)) {
        inDevDepsOnly.push(`${pkg} (imported by: ${[...sources].join(', ')})`);
      } else {
        missingFromPkgJson.push(`${pkg} (imported by: ${[...sources].join(', ')})`);
      }
    }
  }

  if (inDevDepsOnly.length > 0) {
    throw new Error(
      `[DepCheck] External packages imported in production code are listed under devDependencies instead of dependencies in ${pkgJsonPath}:\n  - ${inDevDepsOnly.join('\n  - ')}`
    );
  }

  if (missingFromPkgJson.length > 0) {
    throw new Error(
      `[DepCheck] External packages imported in backend code are MISSING from dependencies in ${pkgJsonPath}:\n  - ${missingFromPkgJson.join('\n  - ')}`
    );
  }

  const localNmDir = path.join(backendDir, 'node_modules');
  const requiredPkgs = Object.keys(prodDeps).sort();

  // Check physical installation inside local node_modules when verifying staged/packaged bundles
  if (requireLocalNodeModules) {
    const missingLocal = [];
    for (const pkg of requiredPkgs) {
      const targetPkgJson = path.join(localNmDir, ...pkg.split('/'), 'package.json');
      if (!fs.existsSync(targetPkgJson)) {
        missingLocal.push(pkg);
      }
    }
    if (missingLocal.length > 0) {
      throw new Error(
        `[DepCheck] Self-contained bundle "${label}" is missing installed node_modules for:\n  - ${missingLocal.join('\n  - ')}\nDo NOT hoist packaged Electron backend dependencies above bundle/backend/node_modules.`
      );
    }
  }

  // Verify the entire transitive production dependency graph (e.g. express -> body-parser, morgan -> basic-auth)
  const edgeCount = verifyTransitiveDependencyTree(backendDir, prodDeps, {
    requireIsolated: requireLocalNodeModules,
  });

  // Verify actual Node ESM + CJS resolution from src/app.js for direct packages + critical runtime transitives
  const appEntry = path.join(backendDir, 'src', 'app.js');
  if (!fs.existsSync(appEntry)) {
    throw new Error(`[DepCheck] Expected backend entry file missing: ${appEntry}`);
  }

  const requireFromApp = createRequire(appEntry);
  for (const pkg of [...requiredPkgs, 'body-parser', 'basic-auth']) {
    try {
      const resolvedCjs = requireFromApp.resolve(pkg);
      if (requireLocalNodeModules && !resolvedCjs.toLowerCase().startsWith(localNmDir.toLowerCase())) {
        throw new Error(`Resolved outside local node_modules: ${resolvedCjs}`);
      }
    } catch {
      const probeScript = `
        import { pathToFileURL } from 'node:url';
        const resolved = import.meta.resolve(${JSON.stringify(pkg)}, pathToFileURL(${JSON.stringify(appEntry)}).href);
        if (!resolved) process.exit(2);
        console.log(resolved);
      `;
      const out = execFileSync(process.execPath, ['--input-type=module', '-e', probeScript], {
        encoding: 'utf8',
      }).trim();
      if (requireLocalNodeModules) {
        const expectedPrefix = pathToFileURL(localNmDir).href.toLowerCase();
        if (!out.toLowerCase().startsWith(expectedPrefix)) {
          throw new Error(
            `[DepCheck] Package "${pkg}" resolved outside ${localNmDir}: ${out}`
          );
        }
      }
    }
  }

  // Dynamically load core entry modules via Node ESM to prove full runtime graph resolution
  const entryModules = [
    path.join(backendDir, 'src', 'app.js'),
    path.join(backendDir, 'src', 'server.js'),
    path.join(backendDir, 'scripts', 'backupMongo.js'),
    path.join(backendDir, 'scripts', 'restoreMongo.js'),
  ].filter((p) => fs.existsSync(p));

  const tempUploads = path.join(backendDir, '.depcheck-uploads');
  try {
    const loadScript = entryModules
      .map((m) => `await import(${JSON.stringify(pathToFileURL(m).href)});`)
      .join('\n');
    execFileSync(process.execPath, ['--input-type=module', '-e', loadScript], {
      cwd: backendDir,
      env: { ...process.env, LOCAL_UPLOADS_DIR: tempUploads },
      stdio: 'pipe',
    });
  } finally {
    fs.rmSync(tempUploads, { recursive: true, force: true });
  }

  console.log(
    `[DepCheck] OK (${label}): ${filesCount} JS files, ${used.size} direct imports, ${edgeCount} transitive dependency edges verified${requireLocalNodeModules ? ' inside isolated node_modules' : ''}.`
  );
}

const args = process.argv.slice(2);
const modeArg = args.find((a) => a.startsWith('--target='));
const targetMode = modeArg ? modeArg.slice('--target='.length) : 'all';

try {
  if (targetMode === 'source' || targetMode === 'all') {
    verifyBackendRoot(path.join(repoRoot, 'backend'), { requireLocalNodeModules: false });
  }
  if (targetMode === 'bundle' || targetMode === 'all') {
    const bundleBackend = path.join(desktopRoot, 'bundle', 'backend');
    if (fs.existsSync(bundleBackend)) {
      verifyBackendRoot(bundleBackend, { requireLocalNodeModules: true });
    } else if (targetMode === 'bundle') {
      throw new Error(`[DepCheck] Bundle directory does not exist yet: ${bundleBackend}`);
    }
  }
  if (targetMode === 'unpacked') {
    const unpackedBackend = path.join(
      desktopRoot,
      'dist',
      'win-unpacked',
      'resources',
      'bundle',
      'backend'
    );
    verifyBackendRoot(unpackedBackend, { requireLocalNodeModules: true });
  }
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

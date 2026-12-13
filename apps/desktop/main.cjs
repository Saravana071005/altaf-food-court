const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, dialog, shell } = require('electron');

app.setName('ALTHAF FOOD COURT');

let mainWindow = null;
let backendHandle = null;
let isShuttingDown = false;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

const CHROMIUM_UNSAFE_PORTS = new Set([5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6697]);

function tryBindPort(port) {
  return new Promise((resolve) => {
    if (CHROMIUM_UNSAFE_PORTS.has(port)) {
      resolve(null);
      return;
    }
    const tester = net.createServer();
    tester.once('error', () => resolve(null));
    tester.listen(port, '127.0.0.1', () => {
      const addr = tester.address();
      const chosen = typeof addr === 'object' && addr ? addr.port : port;
      tester.close(() => resolve(chosen));
    });
  });
}

async function findAvailablePort(preferred = 5000) {
  const first = await tryBindPort(preferred);
  if (first && !CHROMIUM_UNSAFE_PORTS.has(first)) return first;

  for (let p = 5080; p <= 5150; p += 1) {
    const candidate = await tryBindPort(p);
    if (candidate && !CHROMIUM_UNSAFE_PORTS.has(candidate)) return candidate;
  }

  for (let i = 0; i < 8; i += 1) {
    const randomPort = await tryBindPort(0);
    if (randomPort && !CHROMIUM_UNSAFE_PORTS.has(randomPort)) return randomPort;
  }
  return 5085;
}

function inspectEnvCandidate(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) {
      return { exists: false, hasValidMongoUri: false, mongoUriPresent: false, hasPlaceholder: false };
    }
    let raw = fs.readFileSync(filePath, 'utf8');
    if (raw.charCodeAt(0) === 0xfeff) {
      raw = raw.slice(1);
    }
    const match = raw.match(/^\s*MONGODB_URI\s*=\s*(.+)$/m);
    const val = match ? match[1].trim().replace(/^["']|["']$/g, '').trim() : '';
    const hasPlaceholder = /(<username>|<password>|<cluster>|replace_with)/i.test(val);
    const isMongoScheme = /^mongodb(\+srv)?:\/\//i.test(val);
    return {
      exists: true,
      mongoUriPresent: Boolean(val),
      hasPlaceholder,
      hasValidMongoUri: Boolean(val) && !hasPlaceholder && isMongoScheme,
    };
  } catch {
    return { exists: false, hasValidMongoUri: false, mongoUriPresent: false, hasPlaceholder: false };
  }
}

function loadDotenvFromPath(filePath, backendRoot) {
  if (!filePath || !fs.existsSync(filePath)) return;
  const dotenvCandidates = [
    path.join(backendRoot, 'node_modules', 'dotenv', 'lib', 'main.js'),
    path.resolve(backendRoot, '../node_modules/dotenv/lib/main.js'),
  ];
  for (const modPath of dotenvCandidates) {
    if (fs.existsSync(modPath)) {
      const dotenv = require(modPath);
      dotenv.config({ path: filePath, override: true });
      return;
    }
  }
  // Minimal safe fallback parser if dotenv isn't preloaded
  let raw = fs.readFileSync(filePath, 'utf8');
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

function resolveRuntimePaths() {
  const windowsAppData = (process.env.APPDATA || app.getPath('appData') || '').trim();
  const userDataDir = windowsAppData
    ? path.join(windowsAppData, 'ALTHAF FOOD COURT')
    : app.getPath('userData');
  const packagedBundleDir = path.join(process.resourcesPath, 'bundle');
  const devRoot = path.resolve(__dirname, '../..');

  const isPackaged = app.isPackaged && fs.existsSync(packagedBundleDir);

  const backendRoot = isPackaged
    ? path.join(packagedBundleDir, 'backend')
    : path.join(devRoot, 'backend');

  const adminDistDir = isPackaged
    ? path.join(packagedBundleDir, 'admin-dist')
    : path.join(devRoot, 'apps', 'admin', 'dist');

  const uploadsDir = path.join(userDataDir, 'uploads');
  const backupsDir = path.join(userDataDir, 'backups');

  fs.mkdirSync(userDataDir, { recursive: true });
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.mkdirSync(backupsDir, { recursive: true });

  // Locate .env safely using explicit Windows APPDATA, Portable dir, & absolute paths (never rely on process.cwd)
  const exeDir = path.dirname(app.getPath('exe'));
  const portableDir = (process.env.PORTABLE_EXECUTABLE_DIR || '').trim();
  const userEnvPath = path.join(userDataDir, '.env');
  const portableEnvPath = portableDir ? path.join(portableDir, '.env') : '';
  const exeEnvPath = path.join(exeDir, '.env');
  const devEnvPath = path.join(backendRoot, '.env');
  const exampleEnvPath = path.join(backendRoot, '.env.example');

  const explicitEnv = (process.env.ALTAF_ENV_PATH || '').trim()
    ? path.resolve(process.env.ALTAF_ENV_PATH.trim())
    : '';

  const userInspect = inspectEnvCandidate(userEnvPath);
  const portableInspect = portableEnvPath
    ? inspectEnvCandidate(portableEnvPath)
    : { exists: false, hasValidMongoUri: false };
  const exeInspect = inspectEnvCandidate(exeEnvPath);
  const devInspect = !isPackaged ? inspectEnvCandidate(devEnvPath) : { exists: false, hasValidMongoUri: false };

  let activeEnvPath = '';
  let envSourceLabel = 'none';

  if (explicitEnv && fs.existsSync(explicitEnv)) {
    activeEnvPath = explicitEnv;
    envSourceLabel = 'ALTAF_ENV_PATH';
  } else if (portableInspect.exists && portableInspect.hasValidMongoUri) {
    activeEnvPath = portableEnvPath;
    envSourceLabel = 'PORTABLE_DIR_ENV';
  } else if (userInspect.exists && userInspect.hasValidMongoUri) {
    activeEnvPath = userEnvPath;
    envSourceLabel = 'APPDATA_USER_ENV';
  } else if (exeInspect.exists && exeInspect.hasValidMongoUri) {
    activeEnvPath = exeEnvPath;
    envSourceLabel = 'EXE_DIR_ENV';
  } else if (devInspect.exists && devInspect.hasValidMongoUri) {
    activeEnvPath = devEnvPath;
    envSourceLabel = 'DEV_BACKEND_ENV';
  } else if (portableInspect.exists) {
    activeEnvPath = portableEnvPath;
    envSourceLabel = 'PORTABLE_DIR_ENV';
  } else if (userInspect.exists) {
    activeEnvPath = userEnvPath;
    envSourceLabel = 'APPDATA_USER_ENV';
  } else if (exeInspect.exists) {
    activeEnvPath = exeEnvPath;
    envSourceLabel = 'EXE_DIR_ENV';
  } else if (devInspect.exists) {
    activeEnvPath = devEnvPath;
    envSourceLabel = 'DEV_BACKEND_ENV';
  } else if (fs.existsSync(exampleEnvPath)) {
    // Only seed template into %APPDATA% when user has no .env file yet
    fs.copyFileSync(exampleEnvPath, userEnvPath);
    activeEnvPath = userEnvPath;
    envSourceLabel = 'APPDATA_INITIALIZED_FROM_EXAMPLE';
  }

  const finalInspect = inspectEnvCandidate(activeEnvPath);
  console.log(
    `[DesktopConfig] packaged=${isPackaged} | appDataEnvExists=${userInspect.exists} | selectedSource=${envSourceLabel} | selectedPath="${activeEnvPath}" | mongoUriPresent=${finalInspect.mongoUriPresent} | hasPlaceholder=${finalInspect.hasPlaceholder}`
  );

  return {
    isPackaged,
    backendRoot,
    adminDistDir,
    uploadsDir,
    backupsDir,
    activeEnvPath,
    envSourceLabel,
    iconPath: path.join(__dirname, 'build', 'icon.ico'),
  };
}

function verifyPackagedBackendTree(backendRoot) {
  const bundlePkgPath = path.join(backendRoot, 'package.json');
  if (!fs.existsSync(bundlePkgPath)) return;

  const pkg = JSON.parse(fs.readFileSync(bundlePkgPath, 'utf8'));
  const visited = new Set();
  const missing = [];

  function findUp(depName, startDir) {
    const parts = depName.split('/');
    let cur = startDir;
    while (true) {
      const cand = path.join(cur, 'node_modules', ...parts, 'package.json');
      if (fs.existsSync(cand)) return cand;
      const parent = path.dirname(cur);
      if (parent === cur || path.resolve(cur) === path.resolve(backendRoot)) {
        break;
      }
      cur = parent;
    }
    return null;
  }

  function walk(depsObj, fromPkg, fromDir) {
    for (const depName of Object.keys(depsObj || {})) {
      const key = `${fromDir}::${depName}`;
      if (visited.has(key)) continue;
      visited.add(key);

      const found = findUp(depName, fromDir);
      if (!found) {
        missing.push(`${fromPkg} -> ${depName}`);
        continue;
      }
      const subPkg = JSON.parse(fs.readFileSync(found, 'utf8'));
      walk(subPkg.dependencies, depName, path.dirname(found));
    }
  }

  walk(pkg.dependencies, pkg.name || 'backend', backendRoot);
  if (missing.length > 0) {
    throw new Error(
      `Packaged backend is missing required dependencies in "${path.join(backendRoot, 'node_modules')}": ${missing.slice(0, 12).join(', ')}`
    );
  }
}

async function createDesktopWindow() {
  const paths = resolveRuntimePaths();

  if (paths.activeEnvPath) {
    // Load dotenv cleanly before resolving PORT or starting backend (never clobber explicit test PORT override)
    const explicitPortOverride = (process.env.PORT || '').trim();
    loadDotenvFromPath(paths.activeEnvPath, paths.backendRoot);
    if (explicitPortOverride) {
      process.env.PORT = explicitPortOverride;
    }
    process.env.ALTAF_ENV_PATH = paths.activeEnvPath;
  }

  if (!fs.existsSync(path.join(paths.adminDistDir, 'index.html'))) {
    dialog.showErrorBox(
      'ALTHAF FOOD COURT — Build Missing',
      `Admin desktop frontend assets not found at:\n${paths.adminDistDir}\n\nPlease rebuild Admin before launching.`
    );
    app.quit();
    return;
  }

  const preferredPort = Number(process.env.PORT || 5000);
  const apiPort = await findAvailablePort(preferredPort);

  process.env.ALTAF_DESKTOP_MODE = 'true';
  process.env.HOST = '127.0.0.1';
  process.env.PORT = String(apiPort);
  process.env.DESKTOP_CLIENT_ORIGIN = `http://127.0.0.1:${apiPort}`;
  process.env.ALTAF_ADMIN_DIST_DIR = paths.adminDistDir;
  process.env.LOCAL_UPLOADS_DIR = process.env.LOCAL_UPLOADS_DIR || paths.uploadsDir;
  process.env.LOCAL_BACKUPS_DIR = process.env.LOCAL_BACKUPS_DIR || paths.backupsDir;

  try {
    if (paths.isPackaged) {
      verifyPackagedBackendTree(paths.backendRoot);
    }
    const serverEntry = path.join(paths.backendRoot, 'src', 'server.js');
    const mod = await import(pathToFileURL(serverEntry).href);
    backendHandle = await mod.startBackendServer({ port: apiPort, host: '127.0.0.1' });
  } catch (err) {
    dialog.showErrorBox(
      'ALTHAF FOOD COURT — Local Backend Failed',
      `Could not start the local API service:\n\n${err.message}\n\nBackend Path: ${paths.backendRoot}\nConfiguration file: ${paths.activeEnvPath || 'Not created'}`
    );
    app.quit();
    return;
  }

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'ALTHAF FOOD COURT — Admin Control Center',
    icon: fs.existsSync(paths.iconPath) ? paths.iconPath : undefined,
    backgroundColor: '#F5F7FA',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      additionalArguments: [`--altaf-api-port=${apiPort}`],
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://127.0.0.1') || url.startsWith('http://localhost')) {
      return { action: 'allow' };
    }
    shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });

  await mainWindow.loadURL(`http://127.0.0.1:${apiPort}/`);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function shutdownCleanly() {
  if (isShuttingDown) return;
  isShuttingDown = true;
  if (backendHandle && typeof backendHandle.shutdown === 'function') {
    try {
      await backendHandle.shutdown();
    } catch {
      // ignore cleanup error
    }
    backendHandle = null;
  }
}

app.whenReady().then(() =>
  createDesktopWindow().catch((err) => {
    dialog.showErrorBox(
      'ALTHAF FOOD COURT — Startup Error',
      `Unexpected desktop startup failure:\n\n${err?.message || String(err)}`
    );
    app.quit();
  })
);

app.on('before-quit', async (e) => {
  if (!isShuttingDown && backendHandle) {
    e.preventDefault();
    await shutdownCleanly();
    app.quit();
  }
});

app.on('window-all-closed', async () => {
  await shutdownCleanly();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

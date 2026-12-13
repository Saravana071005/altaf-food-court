const { contextBridge } = require('electron');

const portArg = process.argv.find((arg) => arg.startsWith('--altaf-api-port='));
const apiPort = portArg ? portArg.split('=')[1] : '5000';

contextBridge.exposeInMainWorld('__ALTAF_DESKTOP__', {
  isDesktop: true,
  platform: process.platform,
  apiBaseUrl: `http://127.0.0.1:${apiPort}`,
});

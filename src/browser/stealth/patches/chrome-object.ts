/**
 * window.chrome stub — emits inline body. Uses _disguise from shared closure.
 *
 * Real Chrome exposes ~15 properties on chrome.runtime; a minimal
 * `{ onConnect, onMessage }` stub is itself detectable because anti-bot
 * scripts probe the long tail (getManifest, sendMessage, getPlatformInfo,
 * lastError, …). This patch provides the full surface with disguised toString.
 *
 * Skipped when a real extension context is detected (chrome.runtime.id is a
 * non-empty string only inside an extension page).
 */
export function chromeObjectPatchJs(opts?: { platform?: string }): string {
  const platform = opts?.platform ?? 'Linux x86_64';
  const osMap: Record<string, string> = {
    'Win32': 'win',
    'MacIntel': 'mac',
    'Linux x86_64': 'linux',
  };
  const archMap: Record<string, string> = {
    'Win32': 'x86-64',
    'MacIntel': 'x86-64',
    'Linux x86_64': 'x86-64',
  };
  const os = JSON.stringify(osMap[platform] ?? 'linux');
  const arch = JSON.stringify(archMap[platform] ?? 'x86-64');
  return `
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.id === 'string' && chrome.runtime.id !== '') {
        // already inside a real extension context
      } else {
        const noop = _disguise(function() {}, '');
        const noopObj = _disguise(function() { return {}; }, '');
        const noopPromise = _disguise(function() { return Promise.resolve(); }, '');
        const eventStub = function() {
          return {
            addListener: _disguise(function() {}, 'addListener'),
            removeListener: _disguise(function() {}, 'removeListener'),
            hasListener: _disguise(function() { return false; }, 'hasListener'),
            hasListeners: _disguise(function() { return false; }, 'hasListeners'),
          };
        };

        const runtimeStub = {
          connect: _disguise(function(extensionId) {
            return {
              onMessage: eventStub(),
              onDisconnect: eventStub(),
              postMessage: _disguise(function() {}, 'postMessage'),
              disconnect: _disguise(function() {}, 'disconnect'),
            };
          }, 'connect'),
          sendMessage: _disguise(function() {
            return Promise.reject(new Error('Could not establish connection.'));
          }, 'sendMessage'),
          getManifest: _disguise(function() { return {}; }, 'getManifest'),
          getURL: _disguise(function(path) { return ''; }, 'getURL'),
          onConnect: eventStub(),
          onMessage: eventStub(),
          onInstalled: eventStub(),
          onStartup: eventStub(),
          lastError: null,
          getPlatformInfo: _disguise(function() {
            return Promise.resolve({ os: ${os}, arch: ${arch}, nacl_arch: ${arch} });
          }, 'getPlatformInfo'),
          getBackgroundPage: _disguise(function() { return Promise.resolve(); }, 'getBackgroundPage'),
          setUninstallURL: _disguise(function() { return Promise.resolve(); }, 'setUninstallURL'),
          requestUpdateCheck: _disguise(function() {
            return Promise.resolve(['no_update', {}]);
          }, 'requestUpdateCheck'),
        };

        if (typeof chrome === 'undefined' || !chrome) {
          const loadTimes = _disguise(function() { return {}; }, 'loadTimes');
          const csi = _disguise(function() {
            return { startE: Date.now(), onloadT: Date.now(), pageT: 0, tran: 0 };
          }, 'csi');
          const chromeStub = { runtime: runtimeStub, loadTimes, csi };
          Object.defineProperty(globalThis, 'chrome', {
            value: chromeStub, writable: true, configurable: true, enumerable: true,
          });
        } else if (!chrome.runtime || !(typeof chrome.runtime.id === 'string' && chrome.runtime.id !== '')) {
          if (!chrome.runtime) chrome.runtime = runtimeStub;
          if (!chrome.loadTimes) {
            chrome.loadTimes = _disguise(function() { return {}; }, 'loadTimes');
          }
          if (!chrome.csi) {
            chrome.csi = _disguise(function() {
              return { startE: Date.now(), onloadT: Date.now(), pageT: 0, tran: 0 };
            }, 'csi');
          }
        }
      }
    } catch {}
  `;
}

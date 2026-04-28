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
          connect: _disguise(function connect(extensionId) {
            return {
              onMessage: eventStub(),
              onDisconnect: eventStub(),
              postMessage: _disguise(function postMessage(message) {}, 'postMessage'),
              disconnect: _disguise(function disconnect() {}, 'disconnect'),
            };
          }, 'connect'),
          sendMessage: _disguise(function sendMessage(message) {
            return Promise.reject(new Error('Could not establish connection.'));
          }, 'sendMessage'),
          getManifest: _disguise(function() { return {}; }, 'getManifest'),
          getURL: _disguise(function getURL(path) { return ''; }, 'getURL'),
          onConnect: eventStub(),
          onMessage: eventStub(),
          onInstalled: eventStub(),
          onStartup: eventStub(),
          getPlatformInfo: _disguise(function() {
            return Promise.resolve({ os: ${os}, arch: ${arch}, nacl_arch: ${arch} });
          }, 'getPlatformInfo'),
          getBackgroundPage: _disguise(function() { return Promise.resolve(); }, 'getBackgroundPage'),
          setUninstallURL: _disguise(function() { return Promise.resolve(); }, 'setUninstallURL'),
          requestUpdateCheck: _disguise(function() {
            return Promise.resolve(['no_update', {}]);
          }, 'requestUpdateCheck'),
        };

        // Brand chrome.runtime so probes do not see Object.prototype directly.
        // We do not have access to Chrome's internal Runtime prototype, so we
        // install a sentinel object that *is not* Object.prototype yet inherits
        // from it — enough to defeat \`getPrototypeOf(r) === Object.prototype\`
        // without lying about anything else.
        const _runtimeProto = Object.create(Object.prototype);
        Object.setPrototypeOf(runtimeStub, _runtimeProto);

        const _ts = (Date.now() - 1000) / 1000;
        const _hr = (offsetMs) => _ts + offsetMs / 1000;
        const _loadTimesObj = {
          requestTime: _hr(-50),
          startLoadTime: _hr(-50),
          commitLoadTime: _hr(0),
          finishDocumentLoadTime: _hr(120),
          finishLoadTime: _hr(180),
          firstPaintTime: _hr(140),
          firstPaintAfterLoadTime: 0,
          navigationType: 'Other',
          wasFetchedViaSpdy: true,
          wasNpnNegotiated: true,
          npnNegotiatedProtocol: 'h2',
          wasAlternateProtocolAvailable: false,
          connectionInfo: 'h2',
        };
        const _csiObj = {
          startE: Date.now() - 800,
          onloadT: Date.now() - 200,
          pageT: Math.random() * 100 + 200,
          tran: 15,
        };
        const loadTimes = _disguise(function loadTimes() { return _loadTimesObj; }, 'loadTimes');
        const csi = _disguise(function csi() { return _csiObj; }, 'csi');

        if (typeof chrome === 'undefined' || !chrome) {
          const chromeStub = { runtime: runtimeStub, loadTimes, csi };
          Object.defineProperty(globalThis, 'chrome', {
            value: chromeStub, writable: true, configurable: true, enumerable: true,
          });
        } else if (!chrome.runtime || !(typeof chrome.runtime.id === 'string' && chrome.runtime.id !== '')) {
          if (!chrome.runtime) chrome.runtime = runtimeStub;
          if (!chrome.loadTimes) {
            chrome.loadTimes = loadTimes;
          }
          if (!chrome.csi) {
            chrome.csi = csi;
          }
        }
      }
    } catch {}
  `;
}

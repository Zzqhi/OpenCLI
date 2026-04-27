/**
 * window.chrome stub.
 *
 * Real Chrome exposes ~15 properties on chrome.runtime; a minimal
 * `{ onConnect, onMessage }` stub is itself detectable because anti-bot
 * scripts probe the long tail (getManifest, sendMessage, getPlatformInfo,
 * lastError, …). This patch provides the full surface with disguised
 * toString output.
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
    (() => {
      try {
        if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.id === 'string' && chrome.runtime.id !== '') return;

        const noop = () => {};
        const noopObj = () => ({});
        const noopPromise = () => Promise.resolve();
        const eventStub = () => ({
          addListener: noop, removeListener: noop,
          hasListener: () => false, hasListeners: () => false,
        });

        const runtimeStub = {
          connect: function(extensionId) { return { onMessage: eventStub(), onDisconnect: eventStub(), postMessage: noop, disconnect: noop }; },
          sendMessage: function() { return Promise.reject(new Error('Could not establish connection.')); },
          getManifest: noopObj,
          getURL: function(path) { return ''; },
          onConnect: eventStub(),
          onMessage: eventStub(),
          onInstalled: eventStub(),
          onStartup: eventStub(),
          lastError: null,
          getPlatformInfo: function() { return Promise.resolve({ os: ${os}, arch: ${arch}, nacl_arch: ${arch} }); },
          getBackgroundPage: noopPromise,
          setUninstallURL: noopPromise,
          requestUpdateCheck: function() { return Promise.resolve(['no_update', {}]); },
        };

        if (typeof globalThis._$dg === 'function') {
          const dg = globalThis._$dg;
          dg(runtimeStub.connect, 'connect');
          dg(runtimeStub.sendMessage, 'sendMessage');
          dg(runtimeStub.getManifest, 'getManifest');
          dg(runtimeStub.getURL, 'getURL');
          dg(runtimeStub.getPlatformInfo, 'getPlatformInfo');
          dg(runtimeStub.getBackgroundPage, 'getBackgroundPage');
          dg(runtimeStub.setUninstallURL, 'setUninstallURL');
          dg(runtimeStub.requestUpdateCheck, 'requestUpdateCheck');
        }

        if (typeof chrome === 'undefined' || !chrome) {
          const csiFn = function() { return { startE: Date.now(), onloadT: Date.now(), pageT: 0, tran: 0 }; };
          if (typeof globalThis._$dg === 'function') {
            const dg = globalThis._$dg;
            dg(noopObj, 'loadTimes');
            dg(csiFn, 'csi');
          }
          const chromeStub = {
            runtime: runtimeStub,
            loadTimes: noopObj,
            csi: csiFn,
          };
          Object.defineProperty(globalThis, 'chrome', {
            value: chromeStub, writable: true, configurable: true, enumerable: true,
          });
        } else if (!chrome.runtime || !(typeof chrome.runtime.id === 'string' && chrome.runtime.id !== '')) {
          if (!chrome.runtime) chrome.runtime = runtimeStub;
          if (!chrome.loadTimes) {
            if (typeof globalThis._$dg === 'function') globalThis._$dg(noopObj, 'loadTimes');
            chrome.loadTimes = noopObj;
          }
          if (!chrome.csi) {
            const csiFn = function() { return { startE: Date.now(), onloadT: Date.now(), pageT: 0, tran: 0 }; };
            if (typeof globalThis._$dg === 'function') globalThis._$dg(csiFn, 'csi');
            chrome.csi = csiFn;
          }
        }
      } catch {}
    })();
  `;
}

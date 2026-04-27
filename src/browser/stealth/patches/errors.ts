/**
 * Filter CDP-injected source URLs from Error.prototype.stack.
 *
 * Runtime.evaluate runs scripts whose source URLs leak into stack traces
 * (`__puppeteer_evaluation_script__`, `pptr:`, `debugger://`, …). Anti-bot
 * scripts probe automation by reading `new Error().stack` and grepping for
 * those tokens. We override the `stack` getter on Error.prototype to drop
 * matching lines.
 *
 * Pattern list is generic (protocol-shaped) rather than product-specific so
 * we also strip frames from our own evaluate calls without leaking an
 * "opencli" identifier.
 *
 * Note: V8's `Error.prepareStackTrace` is Node-only and unavailable in
 * page context, hence the property descriptor approach.
 */
export function errorsPatchJs(): string {
  return `
    (() => {
      try {
        const _origDescriptor = Object.getOwnPropertyDescriptor(Error.prototype, 'stack');
        const _cdpPatterns = [
          'puppeteer_evaluation_script',
          'pptr:',
          'debugger://',
          '__playwright',
          '__puppeteer',
        ];
        if (_origDescriptor && _origDescriptor.get) {
          Object.defineProperty(Error.prototype, 'stack', {
            get: function () {
              const raw = _origDescriptor.get.call(this);
              if (typeof raw !== 'string') return raw;
              return raw.split('\\n').filter(line =>
                !_cdpPatterns.some(p => line.includes(p))
              ).join('\\n');
            },
            configurable: true,
          });
        }
      } catch {}
    })();
  `;
}

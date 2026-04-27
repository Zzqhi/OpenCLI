/**
 * Filter CDP-injected source URLs from Error.prototype.stack — emits inline body.
 *
 * Runtime.evaluate runs scripts whose source URLs leak into stack traces
 * (`__puppeteer_evaluation_script__`, `pptr:`, `debugger://`, …). Anti-bot
 * scripts probe automation by reading `new Error().stack` and grepping.
 *
 * Pattern list is generic (protocol-shaped) rather than product-specific so
 * we strip frames from our own evaluate calls without leaking an "opencli"
 * identifier.
 */
export function errorsPatchJs(): string {
  return `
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
  `;
}

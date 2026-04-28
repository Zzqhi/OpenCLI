# Stealth 反检测加固 — 修改报告

**分支：** `feat/stealthpool-integration`
**日期：** 2026-04-27 → 2026-04-28
**变更范围：** `2a77eefd` → `d01196ea`（22 个提交）
**改动量：** 7 文件，+637 / -242 行

---

## 一、起点

从安全工程师视角对最近的 stealth 反检测代码（P1–P3.3 共 11 个补丁）做了一次审计，找出 **23 处指纹漏洞**——anti-bot 工程师只要一两行 JS 探针就能识破自动化。漏洞分三档：

- **致命级**（一行 probe 必中）— 7 项
- **高级**（2–3 步链式 probe）— 6 项
- **中级**（结构 / 跨域 / 时序）— 10 项

---

## 二、修复策略

写了一份 17 任务的实施计划，分三阶段交付：

| 阶段 | 任务 | 主题 |
|------|------|------|
| **Tier A 致命级** | T1–T7 | 一行 probe 必中的修复 |
| **Tier B 高级** | T8–T11、T16–T17 | 链式 probe |
| **Tier C 中级** | T12–T15 | 结构 / 跨域 / 时序 |

每个任务都按 TDD 走"失败测试 → 实现 → 全套测试 → commit"的循环，子 agent 完成后两道 review（spec + 代码质量）。最后做了一次全局 review + 两轮 tidy-up。

---

## 三、按文件展开

### `src/browser/stealth.ts`（composer）
- **idempotency 哨兵**：`__opencli_stealth_v1` 防止双重注入污染 `_origToString`
- **Function.prototype.toString patch 改为 ES class static method**：天然没有 `caller` / `arguments` own 属性，且没有 `.prototype`——比原来的 function expression 更接近真实 Chrome 形状

### `src/browser/stealth/patches/navigator.ts`（最大改动）
- **5 个 instance own descriptor 全部迁到 `Navigator.prototype`**：plugins、deviceMemory、hardwareConcurrency、connection、getBattery（之前 `Object.getOwnPropertyDescriptor(navigator, 'plugins')` 直接暴露 wrap）
- **`navigator.languages` 每次返回新 frozen array**：之前 `navigator.languages === navigator.languages` 必为 true（真 Chrome 必为 false）
- **plugins / Plugin / MimeType 走 per-instance shim prototype**：name/filename/description/item/namedItem/refresh 全部迁到 shim 上，instance 只剩数字索引 + length
- **navigator.connection 字段走 shim accessor**：effectiveType/downlink/rtt/saveData 不再是 own data
- **getBattery 返回真 EventTarget + BatteryManager 品牌**：`b instanceof BatteryManager` 现在为 true，`addEventListener` 真的会触发；时延加 `Math.random()*4` 抖动让 stddev > 0
- **narrow Permissions.query wrap**：只在 `name === 'notifications' && state === 'denied'` 这一个 cross-check 点改写为 `prompt`，其它一律透传（避开 P2.4 当年那个万用 wrap 的泄漏）

### `src/browser/stealth/patches/environment.ts`
- **每个原型方法替换都过 `_disguise`**：`HTMLCanvasElement.prototype.toDataURL/toBlob`、`WebGLRenderingContext/WebGL2RenderingContext.prototype.getParameter`、`Performance.prototype.getEntries/ByType/ByName` —— 之前这些方法的 `.toString()` 直接吐出我们的源码
- **Canvas patch 在 noise=0 时透传**：默认指纹噪声为 0，老代码仍然 wrap + WeakMap 缓存导致"重绘后 dataURL 不变"，现在 noise=0 直接走原生
- **PerformanceObserver 用 ES `class extends`**：`(new PerformanceObserver(()=>{})).constructor === PerformanceObserver` 现在为 true；entry list 也品牌化为 `PerformanceObserverEntryList.prototype`
- **outerWidth/outerHeight 无条件 patch**：之前 `wd>100 || hd>200` 才触发，DevTools 关闭时漏报
- **过滤词 `'cdp'` 删除**：太宽泛，反而成了反向探测信号

### `src/browser/stealth/patches/chrome-object.ts`
- **`chrome.csi()` 返回 frozen 稳定值**：之前每次 `Date.now()`，多次调用 startE 不一致
- **`chrome.loadTimes()` 13 字段写实**（`requestTime`、`commitLoadTime`、`firstPaintTime`、`connectionInfo: 'h2'`、`wasNpnNegotiated`...），而不是空 `{}`
- **`chrome.runtime` 方法 `.length` 修正**：sendMessage/connect/getURL 现在都是 1（之前 0）；删除 `lastError: null`（真 Chrome 是 undefined）
- **`chrome.runtime` 原型间接化**：`Object.create(Object.prototype)` 替代直接 `Object.prototype`
- **删除 3 个未使用的 `noop` 死代码**

### `src/browser/stealth/patches/iframe.ts`
- **contentWindow getter 命名 + disguise**：之前是匿名函数，`Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype,'contentWindow').get.toString()` 会泄漏全部 propagate 逻辑
- **跨域 iframe 短路**：`try { void w.location.href; } catch { return w; }` 在做任何 propagation 前先探一下，跨域帧直接放过——避免 SecurityError 触发的时序差

### `src/browser/stealth/patches/globals.ts`
- **黑名单 prefix 列表审计 + 文档化 emitter**：`__opencli`、`__dFns` 都在 `src/interceptor.ts` 实际使用，必须保留；scrubber 增加哨兵 `__opencli_stealth_v1` 的 exempt

### `src/browser/stealth.test.ts`
- 新增 **17 条 Tier A/B/C 测试** + 2 条 follow-up 回归测试
- 用 JSDOM 做行为级断言（不只是字符串匹配）：identity 稳定、constructor 同一、event 真触发、own descriptor 缺失、字段不可写
- 调整 8 条原测试以反映新的 prototype shape

---

## 四、闭合的 23 项指纹漏洞

| # | 漏洞 | Probe（一行 JS） | 修复 |
|---|------|-----------------|------|
| A | 原型方法 toString 裸源码 | `Canvas.prototype.toDataURL.toString()` | T1 |
| B | languages 引用稳定 | `navigator.languages === navigator.languages` | T3 |
| C | Navigator instance own | `Object.getOwnPropertyDescriptor(navigator,'plugins')` | T2 |
| D | Observer constructor 不一致 | `new PerformanceObserver(()=>{}).constructor === PerformanceObserver` | T4 |
| E | Canvas noise=0 误 wrap | 重绘后 dataURL 相同 | T5 |
| F | csi startE 不稳定 | `chrome.csi().startE === chrome.csi().startE` | T6 |
| G | loadTimes 空对象 | `chrome.loadTimes().connectionInfo` | T6 |
| H | Battery 不是 BatteryManager | `await navigator.getBattery() instanceof BatteryManager` | T7 |
| I | connection 字段 own data | `Object.getOwnPropertyDescriptor(navigator.connection,'effectiveType')` | T11 |
| J | plugins methods own | `Object.getOwnPropertyDescriptor(plugins,'item')` | T8 |
| K | toString.caller 存在 | `Function.prototype.toString.hasOwnProperty('caller')` | T9 |
| L | outerW/H getter 没 disguise | `Object.getOwnPropertyDescriptor(Window.prototype,'outerWidth').get.toString()` | T1+T10 |
| M | chrome.runtime 原型 = Object.prototype | `Object.getPrototypeOf(chrome.runtime)` | T16 |
| N | sendMessage.length=0 | `chrome.runtime.sendMessage.length` | T16 |
| O | notifications denied 漏头无 | `permissions.query({name:'notifications'}).state` | T17 |
| P | getBattery 时延 stddev=0 | 20 次调用方差 | T7 |
| Q | iframe contentWindow getter 裸源码 | `OwnPropertyDescriptor(HTMLIFrameElement.prototype,'contentWindow').get.toString()` | T1 |
| R | Observer entry list 不是 PerformanceObserverEntryList | `list instanceof PerformanceObserverEntryList` | T4 |
| S | Performance.getEntries 裸源码 | `Performance.prototype.getEntries.toString()` | T1 |
| T | 双注入 toString 链断 | （内部状态破坏） | T14 |
| U | globals 死前缀 | （签名面冗余） | T15 |
| V | iframe 跨域时序 | 跨域 contentWindow 读取耗时 | T13 |
| W | Canvas tainted SecurityError 时序 | tainted canvas timing | T5 |

---

## 五、收尾后又补的 5 处 follow-up

整体复审又发现一批问题，已修：

1. `getBattery` 的字段还在 instance own data 上（漏修了同 T11 的同类问题）→ 加 shim
2. `chrome.csi()` / `chrome.loadTimes()` 返回 mutable 对象 → `Object.freeze`
3. chrome-object 里 3 个 `noop` 死变量 → 删
4. Permissions.query 双 wrap 边界 → guard
5. PluginArray Symbol.iterator generator 没 disguise → disguise 为 `'values'`

---

## 六、状态指标

```
22 commits
64/64 单元测试通过
typecheck 零错误
```

---

## 七、未做的事

- **未跑实战 smoke**（bot.sannysoft.com / creepjs / Cloudflare bot fight 等）—— 单元测试只能验证代码字符串和 JSDOM 行为，没法验证真 Chrome 下的 anti-bot 服务怎么打分
- **`canvas` 没装为 devDependency** —— JSDOM 没有 canvas 实现时，T5 的 runtime 检查空跑（string 检查兜底）
- **Phase 1 的 `_wdGetter`（webdriver 那个）没改成 `function get()`** —— 这是 pre-existing 而 T2 spec 明确不要扩 scope，留作后续清理
- **没合并到 main / 没开 PR** —— 22 commit 已 push 到 `Zzqhi/OpenCLI`，上游 `jackwener/OpenCLI` 没动

// 即梦页面 content script: 填入 Prompt、读取页面配置、注入参考图
const JIMENG_ORIGIN = 'https://jimeng.jianying.com';
const ACTION_FILL_PROMPT = 'FILL_PROMPT';
const ACTION_READ_PAGE_CONTEXT = 'READ_PAGE_CONTEXT';
const ACTION_INJECT_REFERENCE_BLOBS = 'INJECT_REFERENCE_BLOBS';
const ACTION_SELECTOR_HEALTH = 'SELECTOR_HEALTH';

// -- 集中管理的 DOM 选择器（即梦改版时只需更新此处）--
const SEL = {
  // 输入框
  inputProseMirror: '.tiptap.ProseMirror[contenteditable="true"]',
  inputProseMirrorDiv: 'div.ProseMirror[contenteditable="true"]',
  inputTextarea: 'textarea[class*="prompt-textarea"]',
  inputGeneric: '[contenteditable="true"]',
  // 参考图上传
  refUpload: '[class*="reference-upload"] input[type="file"]',
  refGroup: '[class*="reference-group"] input[type="file"]',
  refFileInput: 'input.file-input-tdRCSu[type="file"]',
  refMaterial: '[class*="material"] input[type="file"][accept*="image"]',
  // 页面配置
  typeSelect: '[class*="type-select"] .lv-select-view-value',
  ratioRadioGroup: '[class*="radio-group-csT79P"]',
  ratioRadioChecked: '[class*="radio-group-csT79P"] .lv-radio-checked input[type="radio"]',
  ratioFallbackLabel: '.lv-radio-group[role="radiogroup"] .lv-radio-checked .label-l6Zq3t',
  resolutionSelect: '[role="combobox"][class*="resolution-select"]',
  agentSettingsPanel: '.agentic-settings-panel-PW6SXt',
  toolbarButton: '[class*="toolbar-button-FhFnQ_"]',
  toolbarButtonGeneric: '[class*="toolbar-button"]',
  buttonText: '[class*="button-text"]',
  modelSelect: '[class*="model-select"] span',
  toolbarSelect: '[class*="toolbar-select"] .lv-select-view-value',
} as const;

// 健康检查：验证关键选择器是否能匹配到 DOM 元素
function checkSelectorHealth(): { healthy: boolean; failed: string[] } {
  const critical: Array<{ name: string; selectors: string[] }> = [
    { name: 'inputBox', selectors: [SEL.inputProseMirror, SEL.inputProseMirrorDiv, SEL.inputTextarea, SEL.inputGeneric] },
    { name: 'typeSelect', selectors: [SEL.typeSelect] },
  ];
  const failed: string[] = [];
  for (const group of critical) {
    const found = group.selectors.some((s) => document.querySelector(s) !== null);
    if (!found) failed.push(group.name);
  }
  return { healthy: failed.length === 0, failed };
}

let healthCheckDone = false;
function runHealthCheckOnce(): void {
  if (healthCheckDone) return;
  healthCheckDone = true;
  setTimeout(() => {
    const result = checkSelectorHealth();
    if (!result.healthy) {
      try {
        chrome.runtime.sendMessage({
          action: ACTION_SELECTOR_HEALTH,
          payload: { healthy: false, failed: result.failed },
        });
      } catch { /* extension context invalid */ }
    }
  }, 3000);
}

interface FillCommand {
  mode: string;
  prompt: string;
  negative: string;
  params: string;
}

interface PageContext {
  creationType: string;
  preference?: string;
  aspectRatio?: string;
  model?: string;
  resolution?: string;
  videoMode?: string;
  duration?: string;
}

// -- Panel config cache (populated by MutationObserver when user opens settings panel) --
interface PanelConfigCache {
  aspectRatio: string;
  resolution: string;
  timestamp: number;
}
let panelConfigCache: PanelConfigCache | null = null;
const CACHE_MAX_AGE_MS = 10 * 60 * 1000; // 10 min

function isCacheValid(): boolean {
  if (!panelConfigCache) return false;
  return Date.now() - panelConfigCache.timestamp < CACHE_MAX_AGE_MS;
}

function updateCacheFromPanel(): void {
  const ratio = readCheckedRatio();
  const resolution = readResolutionFromSelect() || readCheckedResolution();
  if (ratio || resolution) {
    panelConfigCache = { aspectRatio: ratio, resolution, timestamp: Date.now() };
  }
}

// MutationObserver: watch for settings panel appearing in DOM
function setupPanelObserver(): void {
  const observer = new MutationObserver(() => {
    // Check if ratio/resolution radio groups are now visible in DOM
    const ratioGroup = document.querySelector(
      '[class*="radio-group-csT79P"], .lv-radio-group[role="radiogroup"]',
    );
    const resolutionGroup = document.querySelector(
      '[class*="resolution-radio-group"], [role="combobox"][class*="resolution-select"]',
    );
    if (ratioGroup || resolutionGroup) {
      updateCacheFromPanel();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

// -- Fallback: auto-expand settings panel, read config, then close --
// Only triggered when Step 1 (direct DOM read) fails (user never opened panel)
function expandPanelAndReadConfig(): Promise<{ aspectRatio: string; resolution: string }> {
  return new Promise((resolve) => {
    let targetBtn: HTMLElement | null = null;

    // 1. Agent mode: find the "自定义" toolbar button that opens agentic-settings-panel
    const toolbarBtns = document.querySelectorAll<HTMLElement>(
      '[class*="toolbar-button-FhFnQ_"], [class*="toolbar-button"]',
    );
    for (const btn of toolbarBtns) {
      const text = btn.textContent?.trim() || '';
      if (/自定义/.test(text) && isVisible(btn)) {
        targetBtn = btn;
        break;
      }
    }

    // 2. Direct mode: button-text element showing "3:4 高清 2K" etc.
    if (!targetBtn) {
      const btnTexts = document.querySelectorAll<HTMLElement>('[class*="button-text"]');
      for (const el of btnTexts) {
        const text = el.textContent?.trim() || '';
        if (/\d+:\d+|自定义|标清|高清|超清/.test(text)) {
          targetBtn = el.closest('button, [class*="toolbar-button"], [role="button"]') as HTMLElement
            || el;
          break;
        }
      }
    }

    // 3. Broader fallback: any toolbar button whose text looks like a ratio config
    if (!targetBtn) {
      const allBtns = document.querySelectorAll<HTMLElement>(
        '[class*="toolbar-button"], [class*="toolbar"] button',
      );
      for (const btn of allBtns) {
        const text = btn.textContent?.trim() || '';
        if (/\d+:\d+|自定义|标清|高清|超清/.test(text) && isVisible(btn)) {
          targetBtn = btn;
          break;
        }
      }
    }

    if (!targetBtn) {
      resolve({ aspectRatio: '', resolution: '' });
      return;
    }

    targetBtn.click();

    // Wait for panel DOM to render, then read values and close
    setTimeout(() => {
      const ratio = readCheckedRatio();
      const resolution = readResolutionFromSelect() || readCheckedResolution();

      if (ratio || resolution) {
        panelConfigCache = { aspectRatio: ratio, resolution, timestamp: Date.now() };
      }

      // Close panel: Escape key
      document.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Escape', code: 'Escape', bubbles: true,
      }));

      // Fallback close: click button again if panel still open
      setTimeout(() => {
        const stillOpen = document.querySelector(
          '[class*="radio-group-csT79P"], [class*="resolution-radio-group"], [class*="agentic-settings-panel"]',
        );
        if (stillOpen) {
          targetBtn!.click();
        }
      }, 100);

      resolve({ aspectRatio: ratio, resolution });
    }, 400);
  });
}

// Only run on Jimeng pages
if (window.location.origin === JIMENG_ORIGIN) {
  setupPanelObserver();
  runHealthCheckOnce();

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.action === ACTION_FILL_PROMPT) {
      const command: FillCommand = message.payload;
      attemptFill(command).then(sendResponse);
      return true; // async response
    }
    if (message.action === ACTION_READ_PAGE_CONTEXT) {
      // Async: may need to expand panel as fallback
      readPageContext().then((ctx) => {
        sendResponse({ success: true, context: ctx });
      });
      return true; // keep message channel open for async sendResponse
    }
    if (message.action === ACTION_INJECT_REFERENCE_BLOBS) {
      const p = message.payload as {
        encoding?: string;
        items?: Array<{ buf?: ArrayBuffer; b64?: string; type?: string }>;
      };
      const raw = p.items ?? [];
      let normalized: Array<{ buf: ArrayBuffer; type: string }>;
      if (p.encoding === 'base64') {
        normalized = raw.map((it) => ({
          buf: it.b64 ? base64ToArrayBuffer(it.b64) : new ArrayBuffer(0),
          type: it.type?.startsWith('image/') ? it.type : 'image/jpeg',
        }));
      } else {
        normalized = raw.map((it) => ({
          buf: it.buf ?? new ArrayBuffer(0),
          type: it.type?.startsWith('image/') ? it.type! : 'image/jpeg',
        }));
      }
      injectReferenceFilesFromBuffers(normalized).then(sendResponse);
      return true;
    }
  });
}

function locateReferenceFileInput(): HTMLInputElement | null {
  const selectors = [
    '[class*="reference-upload"] input[type="file"]',
    '[class*="reference-group"] input[type="file"]',
    'input.file-input-tdRCSu[type="file"]',
    '[class*="reference-item"] input[type="file"][accept*="image"]',
    '[class*="material"] input[type="file"][accept*="image"]',
    '[class*="upload"] input[type="file"][accept*="image"]',
  ];
  for (const sel of selectors) {
    const el = document.querySelector<HTMLInputElement>(sel);
    if (el) return el;
  }
  const panels = document.querySelectorAll('[class*="reference"], [class*="Reference"], [class*="material-panel"]');
  for (const panel of panels) {
    const inp = panel.querySelector<HTMLInputElement>('input[type="file"][accept*="image"]');
    if (inp) return inp;
  }
  return null;
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function extFromMime(mime: string): string {
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('gif')) return 'gif';
  return 'jpg';
}

async function injectReferenceFilesFromBuffers(
  items: Array<{ buf: ArrayBuffer; type: string }>,
): Promise<{ success: boolean; error?: string }> {
  if (items.length === 0) return { success: false, error: 'NO_ITEMS' };
  const input = locateReferenceFileInput();
  if (!input) return { success: false, error: 'REFERENCE_INPUT_NOT_FOUND' };
  try {
    input.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    input.focus?.();
    await waitFrame();

    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if ((item.buf?.byteLength ?? 0) === 0) {
        return { success: false, error: 'BUFFER_EMPTY' };
      }
      const ab = item.buf.slice(0);
      const mime = item.type.startsWith('image/') ? item.type : 'image/jpeg';
      const ext = extFromMime(mime);
      const blob = new Blob([ab], { type: mime });
      const file = new File([blob], `copilot-ref-${i}.${ext}`, {
        type: mime,
        lastModified: Date.now(),
      });
      if (file.size === 0) {
        return { success: false, error: 'FILE_BUILD_FAILED' };
      }
      files.push(file);
    }

    try {
      input.value = '';
    } catch {
      /* 部分环境只读，忽略 */
    }

    const dt = new DataTransfer();
    for (const f of files) {
      dt.items.add(f);
    }
    const nativeFiles = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'files')?.set;
    if (nativeFiles) {
      nativeFiles.call(input, dt.files);
    } else {
      input.files = dt.files;
    }

    const n = input.files?.length ?? 0;
    if (n === 0) {
      return { success: false, error: 'FILES_NOT_HELD' };
    }
    for (let i = 0; i < n; i++) {
      if (input.files![i].size === 0) {
        return { success: false, error: 'EMPTY_FILE' };
      }
    }

    input.dispatchEvent(new Event('input', { bubbles: true }));
    try {
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    } catch {
      /* ignore */
    }
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return { success: true };
  } catch (e) {
    return { success: false, error: String(e) };
  }
}

async function attemptFill(command: FillCommand): Promise<{ success: boolean; error?: string }> {
  try {
    const inputEl = locateInputBox();
    if (!inputEl) {
      return { success: false, error: 'INPUT_NOT_FOUND' };
    }

    const text = formatPromptText(command);
    await setInputValue(inputEl, text);
    return { success: true };
  } catch (err) {
    return { success: false, error: String(err) };
  }
}

function isVisible(el: HTMLElement): boolean {
  if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function locateInputBox(): HTMLElement | null {
  const selectors = [
    // TipTap / ProseMirror editor (current Jimeng)
    '.tiptap.ProseMirror[contenteditable="true"]',
    'div.ProseMirror[contenteditable="true"]',
    // Seedance 2.0: textarea / input
    'textarea[class*="prompt-textarea"]',
    'input[class*="prompt-input"]',
    '[data-testid="prompt-input"]',
    'textarea[placeholder]',
    '[class*="content-generator"] input[placeholder]',
    // Generic contenteditable
    '[contenteditable="true"]',
    '.public-DraftEditor-content',
  ];

  for (const sel of selectors) {
    const els = document.querySelectorAll<HTMLElement>(sel);
    for (const el of els) {
      if (isVisible(el)) return el;
    }
  }
  return null;
}

function formatPromptText(command: FillCommand): string {
  const parts = [command.prompt];
  if (command.negative) {
    parts.push('', `不希望出现：${command.negative}`);
  }
  return parts.join('\n');
}

// 等待一帧，确保 focus 真正生效后再操作
function waitFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

async function setInputValue(el: HTMLElement, text: string): Promise<void> {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    const proto = el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    nativeSetter?.call(el, text);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('compositionend', { bubbles: true }));
    return;
  }

  // ProseMirror / TipTap / contenteditable
  el.focus();
  // 等一帧，确保编辑器焦点真正激活（SPA 路由切换后 focus 可能延迟生效）
  await waitFrame();

  // Select all existing content
  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(el);
  selection?.removeAllRanges();
  selection?.addRange(range);

  // Delete existing content via execCommand (ProseMirror will sync)
  document.execCommand('delete', false);

  // Insert new text via execCommand (triggers ProseMirror's input rules)
  document.execCommand('insertText', false, text);

  // 验证写入是否成功（不能只判断是否为空，原内容可能非空）
  const written = el.textContent?.trim() || '';
  if (!written.includes(text.slice(0, 10))) {
    // execCommand 未生效，用 InputEvent 强制写入
    el.textContent = text;
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
  }

  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

// -- Page Context: read current Jimeng page configuration from DOM --

async function readPageContext(): Promise<PageContext> {
  const ctx: PageContext = { creationType: '' };

  // 1. 创作类型: Agent 模式 / 图片生成 / 视频生成 / ...
  const typeSelect = document.querySelector('[class*="type-select"] .lv-select-view-value');
  ctx.creationType = typeSelect?.textContent?.trim() || '';

  // 2. 根据创作类型分支读取
  if (ctx.creationType === 'Agent 模式') {
    await readAgentModeContext(ctx);
  } else if (ctx.creationType === '视频生成') {
    readVideoModeContext(ctx);
  } else {
    await readDirectModeContext(ctx);
  }

  return ctx;
}

async function readAgentModeContext(ctx: PageContext): Promise<void> {
  // 生成偏好: image / video
  const prefRadio = document.querySelector(
    '.agentic-settings-panel-PW6SXt .lv-radio-checked input[type="radio"]',
  ) as HTMLInputElement | null;
  if (prefRadio) {
    ctx.preference = prefRadio.value;
  }

  // 模型: 从模型选择按钮读取
  const modelBtn = document.querySelector('[class*="model-select"] span');
  ctx.model = modelBtn?.textContent?.trim() || '';

  // 比例 + 分辨率: 独立读取，各自走 fallback 链
  let resolvedRatio = readCheckedRatio();
  let resolvedResolution = readResolutionFromSelect() || readCheckedResolution();

  // Step 2: try parsing from the always-visible config button text
  if (!resolvedRatio || !resolvedResolution) {
    const configBtn = document.querySelector('[class*="button-text"]');
    const btnText = configBtn?.textContent?.trim() || '';
    if (!resolvedRatio) resolvedRatio = parseRatioFromText(btnText);
    if (!resolvedResolution) resolvedResolution = parseResolutionFromText(btnText);
  }

  // Step 3: use cache
  if ((!resolvedRatio || !resolvedResolution) && isCacheValid()) {
    if (!resolvedRatio) resolvedRatio = panelConfigCache!.aspectRatio;
    if (!resolvedResolution) resolvedResolution = panelConfigCache!.resolution;
  }

  // Step 4: fallback - auto expand panel (if either still missing)
  if (!resolvedRatio || !resolvedResolution) {
    const fallback = await expandPanelAndReadConfig();
    if (!resolvedRatio) resolvedRatio = fallback.aspectRatio;
    if (!resolvedResolution) resolvedResolution = fallback.resolution;
  }

  ctx.aspectRatio = resolvedRatio;
  ctx.resolution = resolvedResolution;
}

async function readDirectModeContext(ctx: PageContext): Promise<void> {
  // 模型: 第二个 toolbar select
  const selects = document.querySelectorAll('[class*="toolbar-select"] .lv-select-view-value');
  if (selects.length >= 2) {
    ctx.model = selects[1]?.textContent?.trim() || '';
  }

  // Step 1: 独立读取比例和分辨率，各自走 fallback 链
  let resolvedRatio = readCheckedRatio();
  let resolvedResolution = readResolutionFromSelect() || readCheckedResolution();

  // Step 2: try parsing from the always-visible config button text
  if (!resolvedRatio || !resolvedResolution) {
    const configBtn = document.querySelector('[class*="button-text"]');
    const btnText = configBtn?.textContent?.trim() || '';
    if (!resolvedRatio) resolvedRatio = parseRatioFromText(btnText);
    if (!resolvedResolution) resolvedResolution = parseResolutionFromText(btnText);
  }

  // Step 3: use cache from previous MutationObserver capture
  if ((!resolvedRatio || !resolvedResolution) && isCacheValid()) {
    if (!resolvedRatio) resolvedRatio = panelConfigCache!.aspectRatio;
    if (!resolvedResolution) resolvedResolution = panelConfigCache!.resolution;
  }

  // Step 4: last resort - auto-expand panel to read (if either still missing)
  if (!resolvedRatio || !resolvedResolution) {
    const fallback = await expandPanelAndReadConfig();
    if (!resolvedRatio) resolvedRatio = fallback.aspectRatio;
    if (!resolvedResolution) resolvedResolution = fallback.resolution;
  }

  ctx.aspectRatio = resolvedRatio;
  ctx.resolution = resolvedResolution;
}

function readVideoModeContext(ctx: PageContext): void {
  // 视频模式 toolbar 按钮顺序: 模型, 生成方式(select), 比例, 时长
  const toolbarButtons = document.querySelectorAll(
    '[class*="toolbar-button-FhFnQ_"], [class*="toolbar-select"] .lv-select-view-value',
  );
  const texts = Array.from(toolbarButtons)
    .map((el) => el.textContent?.trim() || '')
    .filter(Boolean);

  // 去重 (页面可能有镜像元素导致重复)
  const unique = [...new Set(texts)];

  // 按顺序解析: 第一个是模型名, 第二个是生成方式, 第三个是比例, 第四个是时长
  // 跳过第一项 "视频生成" (创作类型 select)
  const configs = unique.filter((t) => t !== ctx.creationType);

  for (const text of configs) {
    if (/Seedance|视频\s*\d/i.test(text) && !ctx.model) {
      ctx.model = text;
    } else if (/参考|首尾帧|多帧/.test(text) && !ctx.videoMode) {
      ctx.videoMode = text;
    } else if (/^\d+:\d+$/.test(text) && !ctx.aspectRatio) {
      ctx.aspectRatio = text;
    } else if (/^\d+s$/.test(text) && !ctx.duration) {
      ctx.duration = text;
    }
  }
}

// 从 radio group 中读取选中的比例值
function readCheckedRatio(): string {
  const radio = document.querySelector(
    '[class*="radio-group-csT79P"] .lv-radio-checked input[type="radio"]',
  ) as HTMLInputElement | null;
  if (radio) {
    return radio.value || '智能';
  }
  // 降级: 查找任意比例 radio group
  const fallback = document.querySelector(
    '.lv-radio-group[role="radiogroup"] .lv-radio-checked .label-l6Zq3t',
  );
  return fallback?.textContent?.trim() || '';
}

// 从分辨率 radio group 读取
function readCheckedResolution(): string {
  // Only match dedicated resolution/clarity radio groups (narrow selectors to avoid false matches)
  const selectors = [
    '[class*="resolution-radio-group"] .lv-radio-checked input[type="radio"]',
    '[class*="clarity-radio-group"] .lv-radio-checked input[type="radio"]',
    '[class*="clarity-select"] .lv-radio-checked input[type="radio"]',
  ];
  for (const sel of selectors) {
    const radio = document.querySelector(sel) as HTMLInputElement | null;
    if (radio?.value && /标清|高清|超清|\d[kK]/.test(radio.value)) return radio.value;
  }
  return '';
}

// 从分辨率下拉选择器读取（Agent 模式常见：resolution-select-xxx）
function readResolutionFromSelect(): string {
  const selects = Array.from(
    document.querySelectorAll<HTMLElement>('[role="combobox"][class*="resolution-select"]'),
  );

  // 1) Prefer visible resolution select (avoid hidden/duplicated nodes)
  for (const select of selects) {
    if (!isVisible(select)) continue;

    const valueEl = select.querySelector('.lv-select-view-value, [class*="commercial-content"]');
    const valueText = valueEl?.textContent?.trim() || '';
    const parsedValue = parseResolutionFromText(valueText);
    if (parsedValue) return parsedValue;

    // 2) Try selected option from popup (portal DOM)
    const popupId = select.getAttribute('aria-controls') || '';
    if (popupId) {
      const popup = document.getElementById(popupId);
      if (popup) {
        const selected = popup.querySelector(
          '.lv-select-option-selected, .lv-select-option-active, [aria-selected="true"]',
        );
        const text = selected?.textContent?.trim() || '';
        const parsed = parseResolutionFromText(text);
        if (parsed) return parsed;
      }
    }
  }

  return '';
}

// 从按钮文本 "3:4 高清 2K" 解析比例
function parseRatioFromText(text: string): string {
  const match = text.match(/(\d+:\d+)/);
  return match ? match[1] : '';
}

// 从按钮文本 "3:4 高清 2K" 解析分辨率
function parseResolutionFromText(text: string): string {
  // Prefer full quality + K format (e.g. "高清 2K", "超清 4K")
  const fullMatch = text.match(/(标清|高清|超清)\s*(\d+\s*[kK])?/);
  if (fullMatch) {
    const quality = fullMatch[1] || '';
    const k = (fullMatch[2] || '').replace(/\s+/g, '').toUpperCase();
    if (quality && k) return `${quality} ${k}`;
    if (quality) return quality;
  }

  // Fallback: K only
  const kMatch = text.match(/(\d+\s*[kK])/);
  if (kMatch) {
    return kMatch[1].replace(/\s+/g, '').toUpperCase();
  }

  return '';
}

// Make this file a TS module to avoid global scope conflicts
export {};

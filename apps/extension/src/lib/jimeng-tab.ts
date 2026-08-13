import { JIMENG_ORIGIN } from '@aigc/shared';

const JIMENG_PREFIX = `${JIMENG_ORIGIN}/`;

/**
 * 侧栏操作时 `activeTab` 往往不是即梦页，必须用 URL 匹配即梦标签。
 */
export async function resolveJimengTabId(): Promise<number | undefined> {
  const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (active?.id && active.url?.startsWith(JIMENG_PREFIX)) {
    return active.id;
  }
  const jimengTabs = await chrome.tabs.query({ url: `${JIMENG_ORIGIN}/*` });
  const byActive = jimengTabs.find((t) => t.active);
  return byActive?.id ?? jimengTabs[0]?.id;
}

export async function sendMessageToJimengTab(
  tabId: number,
  message: object,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (r) => {
      if (chrome.runtime.lastError) {
        chrome.scripting.executeScript({ target: { tabId }, files: ['content-script.js'] }, () => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          setTimeout(() => {
            chrome.tabs.sendMessage(tabId, message, (r2) => {
              if (chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message));
                return;
              }
              resolve(r2);
            });
          }, 150);
        });
        return;
      }
      resolve(r);
    });
  });
}

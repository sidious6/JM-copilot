// Constants inlined to avoid chunk import issues in MV3 service worker
const ACTION_FILL_PROMPT = 'FILL_PROMPT';
const ACTION_READ_PAGE_CONTEXT = 'READ_PAGE_CONTEXT';

const JIMENG_PREFIX = 'https://jimeng.jianying.com/';

function getJimengTabId(callback: (id: number | undefined) => void): void {
  chrome.tabs.query({ active: true, lastFocusedWindow: true }, (activeTabs) => {
    const a = activeTabs[0];
    if (a?.id && typeof a.url === 'string' && a.url.startsWith(JIMENG_PREFIX)) {
      callback(a.id);
      return;
    }
    chrome.tabs.query({ url: 'https://jimeng.jianying.com/*' }, (jimengTabs) => {
      callback(jimengTabs.find((t) => t.active)?.id ?? jimengTabs[0]?.id);
    });
  });
}

// Open side panel when toolbar button is clicked
chrome.action.onClicked.addListener((tab) => {
  if (tab.id) {
    chrome.sidePanel.open({ tabId: tab.id });
  }
});

// Inject content-script into tab if not already present, then send message
function sendWithAutoInject(
  tabId: number,
  message: unknown,
  sendResponse: (r: unknown) => void,
) {
  chrome.tabs.sendMessage(tabId, message, (response) => {
    if (chrome.runtime.lastError) {
      // content-script not injected yet, inject and retry
      chrome.scripting.executeScript(
        { target: { tabId }, files: ['content-script.js'] },
        () => {
          if (chrome.runtime.lastError) {
            sendResponse({ success: false, error: 'INJECT_FAILED' });
            return;
          }
          setTimeout(() => {
            chrome.tabs.sendMessage(tabId, message, (retryResponse) => {
              void chrome.runtime.lastError; // consume to suppress Chrome warning
              sendResponse(retryResponse ?? { success: false, error: 'RETRY_FAILED' });
            });
          }, 100);
        },
      );
      return;
    }
    sendResponse(response);
  });
}

// Relay messages between side panel and content script（参考图改由侧栏直拉二进制，不再经 SW）
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === ACTION_FILL_PROMPT || message.action === ACTION_READ_PAGE_CONTEXT) {
    getJimengTabId((tabId) => {
      if (!tabId) {
        sendResponse({ success: false, error: 'NO_JIMENG_TAB' });
        return;
      }
      sendWithAutoInject(tabId, message, sendResponse);
    });
    return true;
  }
});

// Make this file a TS module to avoid global scope conflicts
export {};

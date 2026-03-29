// Constants inlined to avoid chunk import issues in MV3 service worker
const ACTION_FILL_PROMPT = 'FILL_PROMPT';
const ACTION_READ_PAGE_CONTEXT = 'READ_PAGE_CONTEXT';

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

// Relay messages between side panel and content script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === ACTION_FILL_PROMPT || message.action === ACTION_READ_PAGE_CONTEXT) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tabId = tabs[0]?.id;
      if (tabId) {
        sendWithAutoInject(tabId, message, sendResponse);
      } else {
        sendResponse({ success: false, error: 'NO_ACTIVE_TAB' });
      }
    });
    return true; // async response
  }
});

// Make this file a TS module to avoid global scope conflicts
export {};

// Light Switch: service worker.

// Keyboard shortcut: ask the active tab to cycle Original -> Light -> Dark.
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'cycle-mode') return;
  const target = tab && tab.id != null
    ? tab
    : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (!target || target.id == null) return;
  chrome.tabs.sendMessage(target.id, { type: 'cycle' }).catch(() => {});
});

// Badge on the toolbar icon: L or D for sites with a saved mode.
const BADGE = {
  light: { text: 'L', bg: '#FFD54A', fg: '#2B2F36' },
  dark: { text: 'D', bg: '#2B2F36', fg: '#FFFFFF' },
};

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== 'badge' || !sender.tab || sender.tab.id == null) return;
  const tabId = sender.tab.id;
  const b = BADGE[msg.mode];
  chrome.action.setBadgeText({ tabId, text: b ? b.text : '' });
  if (b) {
    chrome.action.setBadgeBackgroundColor({ tabId, color: b.bg });
    if (chrome.action.setBadgeTextColor) chrome.action.setBadgeTextColor({ tabId, color: b.fg });
  }
});

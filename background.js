chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({ vrlEnabled: true }, () => {
    console.log("[VRL] Extension installed. Analysis enabled by default.");
  });
});
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "GET_TAB_INFO") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs || !tabs.length) {
        sendResponse({ supported: false, url: "" });
        return;
      }
      const url = tabs[0].url || "";
      const supported = isSupportedSite(url);
      sendResponse({ supported, url });
    });
    return true;
  }
  if (message.type === "SET_ENABLED") {
    chrome.storage.local.set({ vrlEnabled: message.enabled }, () => {
      chrome.tabs.query({}, (tabs) => {
        for (const tab of tabs) {
          if (tab.url && isSupportedSite(tab.url)) {
            chrome.tabs.sendMessage(tab.id, {
              type: "TOGGLE_STATE",
              enabled: message.enabled
            }).catch(() => {});
          }
        }
      });
      sendResponse({ ok: true });
    });
    return true;
  }
  if (message.type === "ANALYZE") {
    const body = { text: message.text };
    if (message.rating !== undefined && message.rating !== null) {
      body.rating = message.rating;
    }

    fetch("http://127.0.0.1:5000/predict", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Origin": "chrome-extension://" + chrome.runtime.id
      },
      body: JSON.stringify(body)
    })
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(data => sendResponse(data))
      .catch(err => {
        console.error("[VRL] ANALYZE error:", err);
        sendResponse(null);
      });
    return true;
  }

  if (message.type === "HEALTH") {
    fetch("http://127.0.0.1:5000/health")
      .then(r => {
        if (r.ok) sendResponse({ ok: true });
        else sendResponse(null);
      })
      .catch(err => {
        console.error("[VRL] HEALTH error:", err);
        sendResponse(null);
      });
    return true;
  }
});
function isSupportedSite(url) {
  const SUPPORTED_PATTERNS = [
    "reddit.com",
    "linkedin.com",
    "google.com/maps",
    "shiksha.com",
    "collegedunia.com",
    "careers360.com"
  ];
  return SUPPORTED_PATTERNS.some(pattern => url.includes(pattern));
}

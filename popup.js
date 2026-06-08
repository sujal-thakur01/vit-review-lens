
const API_HEALTH_URL = "http://localhost:5000/health";
const toggle      = document.getElementById("enable-toggle");
const statusDot   = document.getElementById("status-dot");
const statusLabel = document.getElementById("status-label");
const statusUrl   = document.getElementById("status-url");
const toggleDesc  = document.getElementById("toggle-desc");
const statusCard  = document.getElementById("status-card");
const apiDot      = document.getElementById("api-dot");
const apiText     = document.getElementById("api-text");
function renderPageStatus(enabled, url) {
  if (enabled) {
    statusDot.className = "status-dot dot-supported";
    statusLabel.textContent = "Active on this page ✓";
    statusCard.classList.add("card-supported");
    statusCard.classList.remove("card-unsupported");
  } else {
    statusDot.className = "status-dot dot-unsupported";
    statusLabel.textContent = "Analysis paused";
    statusCard.classList.add("card-unsupported");
    statusCard.classList.remove("card-supported");
  }
  try {
    const parsed = new URL(url || "");
    statusUrl.textContent = parsed.hostname + (parsed.pathname !== "/" ? parsed.pathname.slice(0, 30) : "");
  } catch {
    statusUrl.textContent = "";
  }
}
function renderToggle(enabled) {
  toggle.checked = enabled;
  toggleDesc.textContent = enabled
    ? "Active on this page"
    : "Analysis paused";
}
function checkBackendHealth() {
  chrome.runtime.sendMessage({ type: "HEALTH" }, (response) => {
    if (chrome.runtime.lastError || !response || !response.ok) {
      apiDot.className = "api-dot dot-offline";
      apiText.textContent = "Backend offline";
    } else {
      apiDot.className = "api-dot dot-online";
      apiText.textContent = "Backend online";
    }
  });
}
async function init() {
  const stored = await new Promise(resolve =>
    chrome.storage.local.get(["vrlEnabled"], resolve)
  );
  const enabled = stored.vrlEnabled !== false;
  renderToggle(enabled);
  const tabs = await new Promise(resolve =>
    chrome.tabs.query({ active: true, currentWindow: true }, resolve)
  );
  const url = (tabs && tabs[0]) ? tabs[0].url : "";
  renderPageStatus(enabled, url);
  checkBackendHealth();
}
toggle.addEventListener("change", () => {
  const enabled = toggle.checked;
  chrome.storage.local.set({ vrlEnabled: enabled }, () => {
    renderToggle(enabled);
    chrome.runtime.sendMessage({ type: "SET_ENABLED", enabled });
  });
});
init();


const API_URL = "http://localhost:5000/predict";
const VIT_KEYWORDS = ["vit", "vishwakarma", "bibwewadi", "vit pune"];
const UNIVERSAL_SELECTORS = [
  { selector: "[class*='review-text']",      textTarget: null },
  { selector: "[class*='reviewText']",       textTarget: null },
  { selector: "[class*='review_text']",      textTarget: null },
  { selector: "[class*='review-body']",      textTarget: null },
  { selector: "[class*='reviewBody']",       textTarget: null },
  { selector: "[class*='review-content']",   textTarget: null },
  { selector: "[class*='reviewContent']",    textTarget: null },
  { selector: "[class*='comment-body']",     textTarget: null },
  { selector: "[class*='commentBody']",      textTarget: null },
  { selector: "[class*='comment-content']",  textTarget: null },
  { selector: "[class*='commentContent']",   textTarget: null },
  { selector: "[class*='answer-content']",   textTarget: null },
  { selector: "[class*='answerContent']",    textTarget: null },
  { selector: "[class*='post-body']",        textTarget: null },
  { selector: "[class*='postBody']",         textTarget: null },
  { selector: "[class*='user-review']",      textTarget: null },
  { selector: "[class*='userReview']",       textTarget: null },
  { selector: "[class*='testimonial-text']", textTarget: null },
  { selector: "[class*='testimonialText']",  textTarget: null },
  { selector: "[itemprop='reviewBody']",     textTarget: null },
  { selector: "[itemprop='description']",    textTarget: null },
  { selector: ".q-text",                     textTarget: null },
  { selector: "shreddit-comment [slot='text-body'] p", textTarget: null },
  { selector: "shreddit-comment .md p",                textTarget: null },
  { selector: "[slot='text-body'] .md p",              textTarget: null },
  { selector: "div.md > p",                            textTarget: null },
  { selector: "[data-testid='post-container'] .md p",  textTarget: null },
  { selector: ".Post .RichTextJSON-root p",            textTarget: null },
  { selector: "shreddit-comment p",          textTarget: null },
  { selector: "[slot='text-body'] p",        textTarget: null },
  { selector: "[data-testid='comment'] p",   textTarget: null },
  { selector: ".Comment p",                  textTarget: null },
  { selector: "[id^='t1_'] p",               textTarget: null },
  { selector: "div[data-click-id='text'] p", textTarget: null },
  { selector: ".RichTextJSON-root p",        textTarget: null },
  { selector: "[data-testid='comment']",     textTarget: ".RichTextJSON-root" },
  { selector: "[id^='t1_'] .md",             textTarget: null },
  { selector: "[data-testid='comment'] div[id^='t1_'] > div > div > p", textTarget: null },
  { selector: "#content-text",               textTarget: null },
  { selector: ".wiI7pd",                     textTarget: null },
  { selector: ".MyEned",                     textTarget: null },
  { selector: ".paper-card span",            textTarget: null },
  { selector: "[class*='paper-card'] span",  textTarget: null },
  { selector: ".paper-card span:not([class])",            textTarget: null },
  { selector: "[class*='paper-card'] span:not([class])",  textTarget: null },
  { selector: "span[itemprop='description']",textTarget: null },
  { selector: "span[itemprop='reviewBody']", textTarget: null },
  { selector: "[class*='review'] p",         textTarget: null },
];
const MIN_TEXT_LENGTH = 120;
const MAX_TEXT_LENGTH = 5000;
const EXCLUDED_ANCESTORS = ["NAV", "HEADER", "FOOTER", "ASIDE"];
const HEADING_TAGS = ["H1", "H2", "H3", "H4", "H5", "H6"];
const pageStats = {
  total: 0,
  positive: 0,
  negative: 0,
  mixed: 0,
  aspects: {},
  suspicious: 0,
  firstPerson: 0,
  collegeName: "",
};
function isVITReview(text) {
  const lower = text.toLowerCase();
  return VIT_KEYWORDS.some(kw => lower.includes(kw));
}
function isValidReviewElement(el) {
  if (el.tagName === "P") {
    const isReddit = el.matches("shreddit-comment [slot='text-body'] p") ||
                     el.matches("shreddit-comment .md p") ||
                     el.matches("[slot='text-body'] .md p") ||
                     el.matches("div.md > p") ||
                     el.matches("[data-testid='post-container'] .md p") ||
                     el.matches(".Post .RichTextJSON-root p") ||
                     el.matches("shreddit-comment p") ||
                     el.matches("[slot='text-body'] p") ||
                     el.matches("[data-testid='comment'] p") ||
                     el.matches(".Comment p") ||
                     el.matches("[id^='t1_'] p") ||
                     el.matches("div[data-click-id='text'] p") ||
                     el.matches(".RichTextJSON-root p");
    if (isReddit) {
      const text = (el.innerText || el.textContent || "").trim();
      if (text.length < 80) return false;
    }
  }

  if (el.tagName === "SPAN") {
    if (!el.className || el.className.length === 0) {
      const text = (el.innerText || el.textContent || "").trim();
      if (text.length > 200 && !isInsideExcludedArea(el)) {
        return true;
      }
    }
    if (el.matches("[class*='paper-card'] span") || el.matches(".paper-card span")) {
      let cur = el.parentElement;
      for (let i = 0; i < 10 && cur; i++) {
        if (cur.className && typeof cur.className === "string" && cur.className.includes("paper-card")) {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    }
  }
  return true;
}
function isInsideExcludedArea(el) {
  let cur = el.parentElement;
  while (cur) {
    if (EXCLUDED_ANCESTORS.includes(cur.tagName)) return true;
    const role = (cur.getAttribute("role") || "").toLowerCase();
    if (role === "navigation" || role === "banner" || role === "contentinfo") return true;
    let cls = "";
    try { cls = (typeof cur.className === "string" ? cur.className : cur.className?.baseVal || "").toLowerCase(); } catch {  }
    if (cls.includes("sidebar") || cls.includes("side-bar") || cls.includes("side_bar")) return true;
    cur = cur.parentElement;
  }
  return false;
}
function isInsideHeading(el) {
  let cur = el;
  while (cur) {
    if (HEADING_TAGS.includes(cur.tagName)) return true;
    cur = cur.parentElement;
  }
  return false;
}
function hasMultipleSentences(text) {
  const stripped = text.trim().replace(/[.!?]+$/, "");
  return /[.!?]/.test(stripped);
}
function isLinkHeavy(el) {
  const linkCount = el.querySelectorAll("a").length;
  const wordCount = (el.innerText || "").trim().split(/\s+/).length;
  return linkCount > (wordCount / 10);
}
function isMostlyUppercase(text) {
  const letters = text.replace(/[^a-zA-Z]/g, "");
  if (letters.length === 0) return false;
  const upper = letters.replace(/[^A-Z]/g, "").length;
  return (upper / letters.length) > 0.4;
}
function hasProcessedAncestor(el) {
  let cur = el.parentElement;
  for (let i = 0; i < 3 && cur; i++) {
    if (cur.dataset && cur.dataset.vrlDone === "true") return true;
    cur = cur.parentElement;
  }
  return false;
}
function markChildrenSkip(el) {
  const children = el.querySelectorAll("*");
  for (const child of children) {
    child.dataset.vrlSkip = "true";
  }
}

function extractStarRating(containerEl) {
  let scope = containerEl;
  for (let i = 0; i < 3 && scope.parentElement; i++) {
    scope = scope.parentElement;
  }
  const ariaEl = scope.querySelector("[aria-label*='star'], [aria-label*='Star']");
  if (ariaEl) {
    const m = ariaEl.getAttribute("aria-label").match(/(\d(?:\.\d)?)/);
    if (m) return parseFloat(m[1]);
  }
  const ratingEl = scope.querySelector("[class*='rating'], [class*='stars']");
  if (ratingEl) {
    const m = (ratingEl.textContent || ratingEl.getAttribute("aria-label") || "").match(/(\d(?:\.\d)?)\s*(?:\/\s*5|out)/i);
    if (m) return parseFloat(m[1]);
    const starText = ratingEl.textContent || "";
    const filled = (starText.match(/★|⭐/g) || []).length;
    if (filled >= 1 && filled <= 5) return filled;
  }
  const scopeText = scope.textContent || "";
  const ratingMatch = scopeText.match(/(\d(?:\.\d)?)\s*\/\s*5/);
  if (ratingMatch) return parseFloat(ratingMatch[1]);

  return null;
}

function buildBadge(label, confidence, opinion, isVIT, chunks, data) {
  const wrapper = document.createElement("div");
  wrapper.className = "vrl-badge-wrapper";

  const labelClass =
    label === "Positive" ? "vrl-positive" :
    label === "Negative" ? "vrl-negative" :
    "vrl-mixed";

  const confidencePct = Math.round((confidence || 0) * 100);
  wrapper.innerHTML = `
    <div class="vrl-badge ${labelClass}">
      <span class="vrl-label">${label}</span>
      <span class="vrl-confidence">${confidencePct}%</span>
      ${isVIT ? '<span class="vrl-vit-tag">🎓 VIT Review</span>' : ""}
    </div>
    <div class="vrl-opinion">${opinion}</div>
  `;

  const badgeDiv = wrapper.querySelector(".vrl-badge");
  if (data && data.fake_flag) {
    const fakeFlag = data.fake_flag;
    const fakeReason = data.fake_reason || "";
    if (fakeFlag === "suspicious") {
      const el = document.createElement("span");
      el.className = "vrl-tag-suspicious";
      el.title = fakeReason;
      el.textContent = "⚠️ Suspicious";
      badgeDiv.appendChild(el);
    } else if (fakeFlag === "generic" || fakeFlag === "vague") {
      const el = document.createElement("span");
      el.className = "vrl-tag-generic";
      el.title = "May be generic/spam";
      el.textContent = `🤖 ${fakeFlag === "generic" ? "Generic" : "Vague"}`;
      badgeDiv.appendChild(el);
    }
  }
  if (data && data.is_first_person === true) {
    const el = document.createElement("span");
    el.className = "vrl-tag-firstperson";
    el.textContent = "👤 Verified Attendee";
    badgeDiv.appendChild(el);
  }
  if (data && Array.isArray(data.aspects) && data.aspects.length > 0) {
    const row = document.createElement("div");
    row.className = "vrl-aspect-row";
    for (const asp of data.aspects) {
      const aspClass =
        asp.sentiment === "Positive" ? "vrl-aspect-positive" :
        asp.sentiment === "Negative" ? "vrl-aspect-negative" :
        "vrl-aspect-neutral";
      const icon =
        asp.sentiment === "Positive" ? "✓" :
        asp.sentiment === "Negative" ? "✗" : "~";
      const tag = document.createElement("span");
      tag.className = `vrl-aspect-tag ${aspClass}`;
      tag.textContent = `${asp.name} ${icon}`;
      row.appendChild(tag);
    }
    wrapper.appendChild(row);
  }
  if (Array.isArray(chunks) && chunks.length >= 2) {
    wrapper.appendChild(buildMoodFlow(chunks));
  }

  return wrapper;
}

function buildMoodFlow(chunks) {
  const container = document.createElement("div");
  container.className = "vrl-moodflow";

  const toggle = document.createElement("button");
  toggle.className = "vrl-moodflow-toggle";
  toggle.setAttribute("aria-expanded", "false");
  toggle.innerHTML = `<span class="vrl-moodflow-arrow">▶</span> Mood Flow <span class="vrl-moodflow-count">${chunks.length} segments</span>`;

  const body = document.createElement("div");
  body.className = "vrl-moodflow-body";
  body.hidden = true;

  chunks.forEach((chunk, i) => {
    const chunkPct = Math.round((chunk.confidence || 0) * 100);
    const chunkClass =
      chunk.label === "Positive" ? "vrl-positive" :
      chunk.label === "Negative" ? "vrl-negative" :
      "vrl-mixed";

    const row = document.createElement("div");
    row.className = "vrl-chunk-row";
    row.innerHTML = `
      <span class="vrl-chunk-index">#${i + 1}</span>
      <span class="vrl-badge vrl-chunk-pill ${chunkClass}">
        <span class="vrl-label">${chunk.label}</span>
        <span class="vrl-confidence">${chunkPct}%</span>
      </span>
      <span class="vrl-chunk-opinion">${chunk.opinion || ""}</span>
    `;

    const chunkText = document.createElement('div');
    chunkText.style.cssText = 'font-size:11px;color:#374151;margin-bottom:2px;font-style:normal;';
    const rawText = (chunk.text || '').trim();
    chunkText.textContent = rawText.length > 100 
      ? '"' + rawText.substring(0, 100) + '..."'
      : '"' + rawText + '"';
    
    const opinionEl = row.querySelector('.vrl-chunk-opinion');
    if (opinionEl) {
      row.insertBefore(chunkText, opinionEl);
      // Make opinion smaller and italic as requested
      opinionEl.style.cssText += 'font-size:10px;font-style:italic;color:#6b7280;display:block;margin-top:2px;';
    } else {
      row.appendChild(chunkText);
    }

    body.appendChild(row);
  });

  toggle.addEventListener("click", () => {
    const expanded = toggle.getAttribute("aria-expanded") === "true";
    toggle.setAttribute("aria-expanded", String(!expanded));
    body.hidden = expanded;
    toggle.querySelector(".vrl-moodflow-arrow").textContent = expanded ? "▶" : "▼";
  });

  container.appendChild(toggle);
  container.appendChild(body);
  return container;
}
function buildErrorBadge() {
  const wrapper = document.createElement("div");
  wrapper.className = "vrl-badge-wrapper";
  wrapper.innerHTML = `
    <div class="vrl-badge vrl-error">
      <span class="vrl-label">⚠ Analysis unavailable</span>
    </div>
  `;
  return wrapper;
}

async function analyzeReview(containerEl, textEl) {
  if (containerEl.dataset.vrlDone === "true") return;
  if (containerEl.dataset.vrlSkip === "true") return;
  if (hasProcessedAncestor(containerEl)) return;
  if (containerEl.querySelector(".vrl-badge-wrapper")) return;
  let curBadgeCheck = containerEl;
  let hasBadgeNearby = false;
  for (let i = 0; i < 2 && curBadgeCheck.parentElement; i++) {
    curBadgeCheck = curBadgeCheck.parentElement;
    if (curBadgeCheck.querySelector(".vrl-badge-wrapper")) {
      hasBadgeNearby = true;
      break;
    }
  }
  if (hasBadgeNearby) return;

  const source = textEl || containerEl;
  const text = (source.innerText || source.textContent || "").trim();
  let isTruncated = false;
  if (containerEl.classList.contains("wiI7pd")) {
    const parent = containerEl.parentElement;
    if (parent) {
      const elements = Array.from(parent.querySelectorAll("button, a"));
      if (elements.some(el => el.textContent.trim() === "More")) {
        isTruncated = true;
        containerEl.dataset.vrlTruncated = "true";
      }
    }
  }
  if (!isValidReviewElement(containerEl)) return;
  if (!isTruncated && (text.length < MIN_TEXT_LENGTH || text.length > MAX_TEXT_LENGTH)) return;
  if (isInsideExcludedArea(containerEl)) return;
  if (isInsideHeading(containerEl)) return;
  if (!isTruncated && text.length < 200 && !hasMultipleSentences(text)) return;
  if (isLinkHeavy(containerEl)) return;
  if (isMostlyUppercase(text)) return;
  containerEl.dataset.vrlDone = "true";
  markChildrenSkip(containerEl);

  const vitFlag = isVITReview(text);
  const rating = extractStarRating(containerEl);

  chrome.runtime.sendMessage(
    { type: 'ANALYZE', text: text, rating: rating },
    (response) => {
      if (chrome.runtime.lastError || !response) {
        console.warn("[VRL] Backend error:", chrome.runtime.lastError?.message || "No response");
        containerEl.appendChild(buildErrorBadge());
        return;
      }

      const data = response;
      console.log("[VRL] API response:", JSON.stringify(data, null, 2));

      console.log("[VRL] Building badge with data:", JSON.stringify({
        label: data.label,
        fake_flag: data.fake_flag,
        is_first_person: data.is_first_person,
        aspects: data.aspects
      }));

      const badge = buildBadge(
        data.label,
        data.confidence,
        data.opinion,
        vitFlag,
        data.chunks,
        data
      );

      if (isTruncated) {
        const warning = document.createElement("div");
        warning.className = "vrl-truncated-warning";
        warning.style.fontSize = "11px";
        warning.style.color = "#ff9800";
        warning.style.marginTop = "4px";
        warning.textContent = "⚠ Based on preview text only — click More for full analysis.";
        badge.appendChild(warning);
      }

      containerEl.appendChild(badge);

      // Force badge to stay visible against Google Maps re-renders
      badge.style.cssText += ';position:relative!important;z-index:9999!important;display:block!important;';

      // Re-attach if removed
      const badgeObserver = new MutationObserver(() => {
        if (!containerEl.contains(badge)) {
          containerEl.appendChild(badge);
        }
      });
      badgeObserver.observe(containerEl.parentElement || containerEl, {
        childList: true,
        subtree: false
      });

      const moreBtn = containerEl.parentElement?.querySelector(
        '.w8nwRe, [jsaction*="pane.review"], a[href="#"]'
      );
      if (moreBtn) {
        moreBtn.addEventListener('click', () => {
          setTimeout(() => {
            const parent = containerEl.closest('[data-review-id], .jJc9Ad, .MyEned')
                           || containerEl.parentElement;
            parent.querySelectorAll('[data-vrl-done]')
                  .forEach(el => el.removeAttribute('data-vrl-done'));
            const newText = parent.querySelector('.wiI7pd, .MyEned');
            if (newText) analyzeReview(newText, newText);
          }, 800);
        }, { once: true });
      }

      updatePageStats(data, text);
    }
  );
}

function updatePageStats(data, text) {
  pageStats.total++;
  if (data.label === "Positive") pageStats.positive++;
  else if (data.label === "Negative") pageStats.negative++;
  else pageStats.mixed++;

  if (data?.fake_flag === "suspicious") pageStats.suspicious++;
  if (data?.is_first_person === true) pageStats.firstPerson++;
  if (Array.isArray(data?.aspects)) {
    for (const asp of data.aspects) {
      if (!pageStats.aspects[asp.name]) {
        pageStats.aspects[asp.name] = { positive: 0, negative: 0, total: 0 };
      }
      pageStats.aspects[asp.name].total++;
      if (asp.sentiment === "Positive") pageStats.aspects[asp.name].positive++;
      else if (asp.sentiment === "Negative") pageStats.aspects[asp.name].negative++;
    }
  }
  if (!pageStats.collegeName) {
    if (isVITReview(text)) {
      pageStats.collegeName = "VIT Pune";
    } else {
      const title = document.title || "";
      const titleWords = title.split(/[-|–—:]/);
      if (titleWords.length > 0) pageStats.collegeName = titleWords[0].trim().slice(0, 40);
    }
  }
  if (pageStats.total >= 3) {
    renderDashboard();
  }
}

function generatePageSummary() {
  try {
    const total = pageStats.total;
    if (total === 0) return '';
    
    const collegeName = pageStats.collegeName || 'this college';
    const posPct = Math.round(((pageStats.positive + (pageStats.mixed * 0.5)) / total) * 100);
    
    // Find most discussed aspect
    let topAspect = '';
    let topCount = 0;
    for (const [name, data] of Object.entries(pageStats.aspects || {})) {
      if (data.total > topCount) {
        topCount = data.total;
        topAspect = name;
      }
    }
    
    let summary = '';
    if (posPct >= 60) {
      summary = `Reviews for ${collegeName} are mostly positive.`;
    } else if (posPct <= 30) {
      summary = `Reviews for ${collegeName} are largely critical.`;
    } else {
      summary = `Opinions about ${collegeName} are divided.`;
    }
    
    if (topAspect && topCount > 1) {
      summary += ` ${topAspect} is the most discussed topic (mentioned in ${topCount} reviews).`;
    }
    
    return summary;
  } catch(e) {
    return '';
  }
}

function renderDashboard() {
  observer.disconnect();

  let panel = document.getElementById("vrl-dash");
  let toggleBtn = document.getElementById("vrl-dashboard-toggle");
  if (!toggleBtn) {
    toggleBtn = document.createElement("button");
    toggleBtn.id = "vrl-dashboard-toggle";
    toggleBtn.className = "vrl-dashboard-toggle";
    toggleBtn.textContent = "VRL";
    toggleBtn.style.cssText = "position: fixed; bottom: 20px; right: 20px; z-index: 2147483647;";
    toggleBtn.addEventListener("click", () => {
      const p = document.getElementById("vrl-dash");
      if (p) p.classList.toggle("vrl-dashboard-hidden");
    });
    document.body.appendChild(toggleBtn);
    console.log("[VRL] Dashboard toggle button injected.");
  }
  if (!panel) {
    panel = document.createElement("div");
    panel.id = "vrl-dash";
    panel.className = "vrl-dashboard vrl-dashboard-hidden";
    document.body.appendChild(panel);
  }

  const pctPos = pageStats.total > 0 ? Math.round(((pageStats.positive + (pageStats.mixed * 0.5)) / pageStats.total) * 100) : 0;
  const pctNeg = pageStats.total > 0 ? Math.round((pageStats.negative / pageStats.total) * 100) : 0;
  let aspectBarsHTML = "";
  for (const [name, data] of Object.entries(pageStats.aspects)) {
    const aspPct = data.total > 0 ? Math.round((data.positive / data.total) * 100) : 0;
    aspectBarsHTML += `
      <div class="vrl-aspect-bar">
        <span class="vrl-aspect-bar-name">${name}</span>
        <div class="vrl-aspect-bar-track">
          <div class="vrl-aspect-bar-fill" style="width:${aspPct}%"></div>
        </div>
        <span class="vrl-aspect-bar-stat">${aspPct}% pos (${data.total})</span>
      </div>
    `;
  }

  panel.innerHTML = `
    <div class="vrl-dashboard-header">
      <div class="vrl-dashboard-title">🔍 VIT Review Lens</div>
      <div class="vrl-dashboard-college">${pageStats.collegeName || "Review Analysis"}</div>
    </div>
    <div class="vrl-dashboard-section">
      <div class="vrl-dashboard-stat-row">
        <span>Overall Sentiment</span>
        <span class="vrl-dashboard-pct">${pctPos}% positive leaning</span>
      </div>
      <div class="vrl-aspect-bar-track vrl-overall-bar">
        <div class="vrl-aspect-bar-fill vrl-fill-green" style="width:${pctPos}%"></div>
        <div class="vrl-aspect-bar-fill vrl-fill-red" style="width:${pctNeg}%"></div>
      </div>
      <div class="vrl-dashboard-counts">
        <span>✅ ${pageStats.positive}</span>
        <span>❌ ${pageStats.negative}</span>
        <span>🔶 ${pageStats.mixed}</span>
        <span>📊 ${pageStats.total} total</span>
      </div>
    </div>
    ${aspectBarsHTML ? `<div class="vrl-dashboard-section"><div class="vrl-dashboard-subtitle">Aspect Breakdown</div>${aspectBarsHTML}</div>` : ""}
    <div class="vrl-dashboard-section vrl-dashboard-meta">
      ${pageStats.suspicious > 0 ? `<div>⚠️ ${pageStats.suspicious} suspicious review${pageStats.suspicious > 1 ? "s" : ""}</div>` : ""}
      ${pageStats.firstPerson > 0 ? `<div>👤 ${pageStats.firstPerson} of ${pageStats.total} from verified attendees</div>` : ""}
    </div>
    <div class="vrl-dashboard-summary">${generatePageSummary()}</div>
  `;

  console.log("[VRL] Dashboard updated. Stats:", JSON.parse(JSON.stringify(pageStats)));
  observer.observe(document.body, { childList: true, subtree: true });
}

function gatherContainers() {
  const found = [];
  const seen = new Set();

  for (const { selector, textTarget } of UNIVERSAL_SELECTORS) {
    try {
      const els = document.querySelectorAll(selector);
      for (const el of els) {
        if (seen.has(el)) continue;
        if (el.dataset.vrlDone === "true") continue;
        if (el.dataset.vrlSkip === "true") continue;
        seen.add(el);
        const textEl = textTarget ? el.querySelector(textTarget) : null;
        found.push({ containerEl: el, textEl });
      }
    } catch {
    }
  }

  return found;
}

async function scanPage() {
  const result = await new Promise(resolve =>
    chrome.storage.local.get(["vrlEnabled"], resolve)
  );
  if (result.vrlEnabled === false) return;

  const reviews = gatherContainers();
  for (const { containerEl, textEl } of reviews) {
    analyzeReview(containerEl, textEl);
  }

  if (window.location.hostname.includes('reddit.com')) {
    document.querySelectorAll('p').forEach(el => {
      const text = (el.innerText || '').trim();
      if (text.length < 80) return;
      if (el.dataset.vrlDone === 'true') return;
      if (el.dataset.vrlSkip === 'true') return;
      let parent = el.parentElement;
      let depth = 0;
      let inExcluded = false;
      while (parent && depth < 15) {
        const tag = parent.tagName?.toLowerCase();
        if (['nav','header','footer','aside'].includes(tag)) {
          inExcluded = true; break;
        }
        parent = parent.parentElement;
        depth++;
      }
      if (inExcluded) return;
      
      analyzeReview(el, el);
    });
  }
}

const observer = new MutationObserver((mutations) => {
  // Re-analyze expanded Google Maps reviews immediately
  mutations.forEach(mutation => {
    mutation.addedNodes.forEach(node => {
      if (node.nodeType !== 1) return;
      // Check if this is an expanded Google Maps review text
      const isGoogleMapsReview = 
        node.classList?.contains('wiI7pd') ||
        node.classList?.contains('MyEned') ||
        node.querySelector?.('.wiI7pd, .MyEned');
      
      if (isGoogleMapsReview) {
        const textEl = node.classList?.contains('wiI7pd') 
          ? node 
          : node.querySelector('.wiI7pd, .MyEned');
        if (textEl && !textEl.dataset.vrlDone) {
          setTimeout(() => analyzeReview(textEl, textEl), 300);
        }
      }
    });
  });

  let needsScan = false;
  for (const mutation of mutations) {
    if (mutation.addedNodes.length > 0) {
      needsScan = true;
      for (const node of mutation.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          const isReviewNode = UNIVERSAL_SELECTORS.some(s => node.matches(s.selector) || node.querySelector(s.selector));
          const isGoogleMaps = node.classList.contains("wiI7pd") || node.querySelector(".wiI7pd");
          
          if (isReviewNode || isGoogleMaps) {
            const parent = node.parentElement;
            if (parent) {
              const hasAnalyzedSibling = Array.from(parent.children).some(c => c.dataset && c.dataset.vrlDone === "true");
              const isAnalyzedParent = parent.dataset && parent.dataset.vrlDone === "true";
              
              if (hasAnalyzedSibling || isAnalyzedParent || isGoogleMaps) {
                parent.removeAttribute("data-vrl-done");
                parent.removeAttribute("data-vrl-skip");
                parent.removeAttribute("data-vrl-truncated");
                parent.querySelectorAll("[data-vrl-done], [data-vrl-skip], [data-vrl-truncated]").forEach(el => {
                  el.removeAttribute("data-vrl-done");
                  el.removeAttribute("data-vrl-skip");
                  el.removeAttribute("data-vrl-truncated");
                });
                parent.querySelectorAll(".vrl-badge-wrapper").forEach(b => b.remove());
              }
            }
          }
        }
      }
    }
  }
  if (needsScan) {
    clearTimeout(observer._debounce);
    observer._debounce = setTimeout(scanPage, 500);
  }
});

(async function init() {
  await scanPage();
  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });

  document.addEventListener('click', (e) => {
    // Only on Google Maps
    if (!window.location.hostname.includes('google.com/maps') &&
        !window.location.href.includes('google.com/maps')) return;
    
    // Check if a "More" button was clicked
    const target = e.target;
    const isMoreBtn = target.textContent?.trim() === 'More' ||
                      target.closest('[jsaction*="review"]') ||
                      target.classList?.contains('w8nwRe');
    
    if (!isMoreBtn) return;
    
    // Wait for DOM to update then re-scan
    setTimeout(() => {
      document.querySelectorAll('.wiI7pd, .MyEned').forEach(el => {
        if (!el.dataset.vrlDone && (el.innerText || '').length > 50) {
          analyzeReview(el, el);
        }
      });
    }, 1000);
  }, true); // useCapture = true to catch before Google's handlers
})();

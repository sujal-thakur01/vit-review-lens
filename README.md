# VIT Review Lens 🔍

A Chrome extension that performs **real-time sentiment analysis** on college reviews across the web, with special tagging for VIT (Vishwakarma Institute of Technology) mentions.

---

## Project Structure

```
vit-review-lens/
├── manifest.json        Manifest V3 — permissions, host rules, content scripts
├── content.js           Injected script — detects reviews, calls API, injects badges
├── background.js        Service worker — install defaults, message routing
├── popup.html           Extension popup UI
├── popup.js             Popup logic — toggle, site status, backend health
├── popup.css            Popup dark-theme styles
├── styles.css           Badge styles injected into supported pages
├── icons/               Extension icons (16px, 48px, 128px)
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── backend/
    ├── app.py           Flask API stub — /predict & /health endpoints
    └── requirements.txt
```

---

## Supported Sites

| Site | Selectors used |
|---|---|
| reddit.com | `[data-testid='comment']`, `shreddit-comment` |
| linkedin.com | `.review-card`, `.feed-shared-update-v2` |
| google.com/maps | `.jftiEf`, `[data-review-id]` |
| shiksha.com | `.review-section`, `.reviewCard` |
| collegedunia.com | `.review_box`, `.reviewCard` |
| careers360.com | `.review-card`, `.reviewBlock` |

---

## Badge Colours

| Sentiment | Colour |
|---|---|
| Positive | 🟢 Green |
| Negative | 🔴 Red |
| Mixed | 🟠 Orange |
| Unavailable | ⚪ Grey |

---

## API Contract

### `POST /predict`
```json
// Request
{ "text": "Great college, amazing faculty" }

// Response
{
  "label":      "Positive",
  "confidence": 0.91,
  "opinion":    "This review highlights strong faculty and campus experience."
}
```

### `GET /health`
```json
{ "status": "ok" }
```

---

## How to Load the Extension

1. Open Chrome → `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **"Load unpacked"**
4. Select the `vit-review-lens/` folder
5. The extension icon appears in the toolbar

---

## How to Run the Backend

```bash
cd backend
pip install -r requirements.txt
python app.py
# Flask runs on http://localhost:5000
```

**Plug your existing model** into `app.py` inside the `predict()` function — replace the placeholder with your model's inference call.

---

## VIT Detection Keywords

Reviews are tagged with 🎓 **VIT Review** if the text contains:
- `vit`
- `vishwakarma`
- `bibwewadi`
- `vit pune`

---

## Notes

- Uses **MutationObserver** to handle dynamically loaded reviews (Reddit, LinkedIn infinite scroll)
- Uses `data-vrl-done="true"` attribute to prevent re-processing
- Gracefully shows **"Analysis unavailable"** badge if the backend is offline
- Toggle state persisted via `chrome.storage.local`
- Zero external JS dependencies — vanilla JS only

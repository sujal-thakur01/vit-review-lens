# VIT Review Lens 🎓

A Chrome Extension that performs real-time sentiment analysis 
on college reviews across Google Maps, Shiksha, Quora, 
Collegedunia, and Careers360.

Built as a Machine Learning & Deep Learning project at 
Vishwakarma Institute of Technology, Pune.

---

## Features

- **Sentiment Badge** — Positive / Negative / Mixed on every review
- **Mood Flow** — Sentence-level chunk analysis
- **Aspect Tags** — Faculty / Placements / Infrastructure / Fees / Campus Life
- **Fake Review Detector** — Flags rating-text mismatches
- **Verified Attendee** — Detects first-person reviews
- **Reputation Dashboard** — Page-level sentiment summary

---

## Project Structure
vit-review-lens/
├── content.js        # DOM scraping, badge injection, dashboard
├── background.js     # Service worker, routes API calls
├── manifest.json     # Chrome Extension config (Manifest V3)
├── popup.html/js/css # Extension popup UI
├── styles.css        # Badge and dashboard styling
└── backend/
├── app.py        # Flask API with inference pipeline
├── model.py      # BiLSTM architecture + predict function
├── train.py      # Training script (SST-2 dataset)
└── requirements.txt

---

## Setup Instructions

### 1. Train the Model

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python train.py
```

This will generate:
- `best_model.pth` — best checkpoint (epoch 8, 84.63% accuracy)
- `model.pth` — final epoch model
- `vocab.pkl` — vocabulary file

Training takes ~15 minutes on Apple M-series GPU (MPS).

### 2. Start the Flask Server

```bash
cd backend
source venv/bin/activate
python app.py
```

Server runs at `http://127.0.0.1:5000`

### 3. Load the Chrome Extension

1. Open Chrome → `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select the `vit-review-lens/` folder (root, not backend)

---

## Model Details

| Metric | Value |
|--------|-------|
| Architecture | BiLSTM (2 layers, hidden=256, bidirectional) |
| Dataset | SST-2 (Stanford Sentiment Treebank) |
| Training samples | 67,349 |
| Validation accuracy | 84.63% |
| F1 Score | 85.04% |
| Parameters | 4,330,114 |

---

## Tech Stack

- **ML Model** — PyTorch BiLSTM
- **Backend** — Flask + flask-cors
- **Frontend** — Vanilla JS, Chrome Manifest V3
- **Dataset** — HuggingFace SST-2 (glue/sst2)

---

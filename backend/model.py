"""
VIT Review Lens — model.py
===========================
BiLSTM-based binary sentiment classifier (Positive / Negative).

Classes:
    BiLSTMSentiment  — the PyTorch model

Functions:
    predict_sentiment(text, model, vocab, device, max_len)
        → { "label": str, "confidence": float }
"""

import torch
import torch.nn as nn
import torch.nn.functional as F



class BiLSTMSentiment(nn.Module):
    """
    Embedding → BiLSTM (2 layers) → FC → ReLU → Dropout → FC

    Final hidden states from both directions are concatenated (2 × 256 = 512)
    and passed through two fully-connected layers to produce 2-class logits.
    """

    def __init__(self, vocab_size, embed_dim=128, hidden_dim=256,
                 num_layers=2, num_classes=2, dropout=0.3, pad_idx=0):
        super().__init__()

        self.embedding = nn.Embedding(
            num_embeddings=vocab_size,
            embedding_dim=embed_dim,
            padding_idx=pad_idx,
        )

        self.lstm = nn.LSTM(
            input_size=embed_dim,
            hidden_size=hidden_dim,
            num_layers=num_layers,
            batch_first=True,
            bidirectional=True,
            dropout=dropout if num_layers > 1 else 0.0,
        )

        self.fc1 = nn.Linear(hidden_dim * 2, 128)
        self.relu = nn.ReLU()
        self.dropout = nn.Dropout(dropout)
        self.fc2 = nn.Linear(128, num_classes)

    def forward(self, x):
        """
        Args:
            x: (batch, seq_len) — padded token-index tensor

        Returns:
            logits: (batch, num_classes)
        """
        embedded = self.embedding(x)

        _, (h_n, _) = self.lstm(embedded)

        hidden = torch.cat((h_n[-2], h_n[-1]), dim=1)

        out = self.fc1(hidden)
        out = self.relu(out)
        out = self.dropout(out)
        out = self.fc2(out)
        return out



LABEL_MAP = {0: "Negative", 1: "Positive"}


def _tokenize(text):
    """Lowercase + whitespace split — mirrors the training preprocessor."""
    return text.lower().split()


def _encode(tokens, vocab, max_len):
    """Convert token list → padded/truncated index tensor."""
    unk_idx = vocab.get("<UNK>", 1)
    ids = [vocab.get(tok, unk_idx) for tok in tokens]

    ids = ids[:max_len]

    pad_idx = vocab.get("<PAD>", 0)
    ids += [pad_idx] * (max_len - len(ids))

    return ids


def predict_sentiment(text, model, vocab, device, max_len=128):
    """
    Run inference on a single raw text string.

    Args:
        text:    Raw review string.
        model:   Trained BiLSTMSentiment instance.
        vocab:   dict mapping token → index.
        device:  torch device (cpu / cuda / mps).
        max_len: Maximum sequence length.

    Returns:
        dict with:
            label      — "Positive" or "Negative"
            confidence — float ∈ [0, 1], softmax probability of predicted class
    """
    model.eval()

    tokens = _tokenize(text)
    ids = _encode(tokens, vocab, max_len)
    tensor = torch.tensor([ids], dtype=torch.long, device=device)

    with torch.no_grad():
        logits = model(tensor)
        probs = F.softmax(logits, dim=1)
        confidence, predicted = torch.max(probs, 1)

    label = LABEL_MAP[predicted.item()]
    return {
        "label": label,
        "confidence": round(confidence.item(), 4),
    }

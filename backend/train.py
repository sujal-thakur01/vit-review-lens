"""
VIT Review Lens — train.py
============================
Trains a BiLSTM binary sentiment classifier on SST-2 (GLUE).

Usage:
    cd backend/
    python train.py

Outputs:
    best_model.pth  — checkpoint with the highest validation accuracy
    model.pth       — final checkpoint after all epochs
    vocab.pkl       — word→index mapping used for inference
"""

import os
import pickle
import time
from collections import Counter

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader
from datasets import load_dataset
from sklearn.metrics import accuracy_score, precision_recall_fscore_support

from model import BiLSTMSentiment



MAX_VOCAB_SIZE = 20_000
MAX_SEQ_LEN    = 128
EMBED_DIM      = 128
HIDDEN_DIM     = 256
NUM_LAYERS     = 2
DROPOUT        = 0.3
NUM_CLASSES    = 2

BATCH_SIZE     = 64
EPOCHS         = 10
LEARNING_RATE  = 1e-3

SAVE_DIR       = os.path.dirname(os.path.abspath(__file__))



def tokenize(text: str) -> list[str]:
    """Lowercase + whitespace split."""
    return text.lower().split()



def build_vocab(texts, max_size=MAX_VOCAB_SIZE):
    """
    Build a word→index dict from a list of raw strings.
    Index 0 = <PAD>, index 1 = <UNK>.
    """
    counter = Counter()
    for text in texts:
        counter.update(tokenize(text))

    most_common = counter.most_common(max_size - 2)

    vocab = {"<PAD>": 0, "<UNK>": 1}
    for idx, (word, _) in enumerate(most_common, start=2):
        vocab[word] = idx

    return vocab



def encode(tokens, vocab, max_len=MAX_SEQ_LEN):
    """Convert token list → padded/truncated index list."""
    unk = vocab["<UNK>"]
    ids = [vocab.get(tok, unk) for tok in tokens]
    ids = ids[:max_len]
    ids += [vocab["<PAD>"]] * (max_len - len(ids))
    return ids



class SST2Dataset(Dataset):
    """Wraps a HuggingFace SST-2 split into a map-style Dataset."""

    def __init__(self, hf_split, vocab, max_len=MAX_SEQ_LEN):
        self.texts  = hf_split["sentence"]
        self.labels = hf_split["label"]
        self.vocab  = vocab
        self.max_len = max_len

    def __len__(self):
        return len(self.labels)

    def __getitem__(self, idx):
        tokens = tokenize(self.texts[idx])
        ids    = encode(tokens, self.vocab, self.max_len)
        return (
            torch.tensor(ids, dtype=torch.long),
            torch.tensor(self.labels[idx], dtype=torch.long),
        )



def train_one_epoch(model, loader, criterion, optimizer, device):
    model.train()
    total_loss = 0.0

    for inputs, labels in loader:
        inputs, labels = inputs.to(device), labels.to(device)

        optimizer.zero_grad()
        logits = model(inputs)
        loss = criterion(logits, labels)
        loss.backward()
        optimizer.step()

        total_loss += loss.item() * inputs.size(0)

    return total_loss / len(loader.dataset)



@torch.no_grad()
def evaluate(model, loader, device):
    model.eval()
    all_preds, all_labels = [], []

    for inputs, labels in loader:
        inputs = inputs.to(device)
        logits = model(inputs)
        preds = torch.argmax(logits, dim=1).cpu().numpy()
        all_preds.extend(preds)
        all_labels.extend(labels.numpy())

    acc = accuracy_score(all_labels, all_preds)
    precision, recall, f1, _ = precision_recall_fscore_support(
        all_labels, all_preds, average="binary", zero_division=0
    )
    return acc, precision, recall, f1



def main():
    if torch.cuda.is_available():
        device = torch.device("cuda")
    elif hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
        device = torch.device("mps")
    else:
        device = torch.device("cpu")
    print(f"[INFO] Using device: {device}")

    print("[INFO] Loading SST-2 dataset...")
    dataset = load_dataset("glue", "sst2")
    train_split = dataset["train"]
    val_split   = dataset["validation"]
    print(f"[INFO] Train samples: {len(train_split)}  |  Val samples: {len(val_split)}")

    print("[INFO] Building vocabulary...")
    vocab = build_vocab(train_split["sentence"], max_size=MAX_VOCAB_SIZE)
    vocab_size = len(vocab)
    print(f"[INFO] Vocabulary size: {vocab_size}")

    vocab_path = os.path.join(SAVE_DIR, "vocab.pkl")
    with open(vocab_path, "wb") as f:
        pickle.dump(vocab, f)
    print(f"[INFO] Vocabulary saved to {vocab_path}")

    train_ds = SST2Dataset(train_split, vocab)
    val_ds   = SST2Dataset(val_split, vocab)

    train_loader = DataLoader(train_ds, batch_size=BATCH_SIZE, shuffle=True)
    val_loader   = DataLoader(val_ds,   batch_size=BATCH_SIZE, shuffle=False)

    model = BiLSTMSentiment(
        vocab_size=vocab_size,
        embed_dim=EMBED_DIM,
        hidden_dim=HIDDEN_DIM,
        num_layers=NUM_LAYERS,
        num_classes=NUM_CLASSES,
        dropout=DROPOUT,
        pad_idx=0,
    ).to(device)

    total_params = sum(p.numel() for p in model.parameters())
    print(f"[INFO] Model parameters: {total_params:,}")

    criterion = nn.CrossEntropyLoss()
    optimizer = torch.optim.Adam(model.parameters(), lr=LEARNING_RATE)

    best_val_acc = 0.0
    best_model_path = os.path.join(SAVE_DIR, "best_model.pth")
    final_model_path = os.path.join(SAVE_DIR, "model.pth")

    print("\n" + "=" * 70)
    print(f"{'Epoch':>6}  {'Train Loss':>12}  {'Val Acc':>10}  {'Val F1':>10}  {'Time':>8}")
    print("=" * 70)

    for epoch in range(1, EPOCHS + 1):
        t0 = time.time()

        train_loss = train_one_epoch(model, train_loader, criterion, optimizer, device)
        val_acc, val_prec, val_rec, val_f1 = evaluate(model, val_loader, device)

        elapsed = time.time() - t0

        if val_acc > best_val_acc:
            best_val_acc = val_acc
            torch.save(model.state_dict(), best_model_path)

        print(
            f"  {epoch:4d}  "
            f"  {train_loss:10.4f}  "
            f"  {val_acc:8.4f}  "
            f"  {val_f1:8.4f}  "
            f"  {elapsed:5.1f}s"
        )

    print("=" * 70)

    torch.save(model.state_dict(), final_model_path)
    print(f"\n[INFO] Final model saved to {final_model_path}")
    print(f"[INFO] Best model saved to  {best_model_path}  (val acc = {best_val_acc:.4f})")

    model.load_state_dict(torch.load(best_model_path, map_location=device))
    acc, prec, rec, f1 = evaluate(model, val_loader, device)

    print("\n" + "─" * 40)
    print("  Final Evaluation (best checkpoint)")
    print("─" * 40)
    print(f"  Accuracy  : {acc:.4f}")
    print(f"  Precision : {prec:.4f}")
    print(f"  Recall    : {rec:.4f}")
    print(f"  F1 Score  : {f1:.4f}")
    print("─" * 40)


if __name__ == "__main__":
    main()

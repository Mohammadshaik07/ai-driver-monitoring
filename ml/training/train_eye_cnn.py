"""Lightweight PyTorch CNN trainer for binary eye-state classification (open vs closed).

Expected ImageFolder dataset layout (e.g. MRL Eye Dataset, subject-wise split):
    ml/datasets/mrl_eye/train/{open,closed}/
    ml/datasets/mrl_eye/val/{open,closed}/
"""
from __future__ import annotations

import argparse
import os


def build_eye_cnn():
    import torch.nn as nn  # type: ignore

    return nn.Sequential(
        nn.Conv2d(1, 16, kernel_size=3, padding=1),
        nn.BatchNorm2d(16),
        nn.ReLU(inplace=True),
        nn.MaxPool2d(2),
        nn.Conv2d(16, 32, kernel_size=3, padding=1),
        nn.BatchNorm2d(32),
        nn.ReLU(inplace=True),
        nn.MaxPool2d(2),
        nn.Conv2d(32, 64, kernel_size=3, padding=1),
        nn.BatchNorm2d(64),
        nn.ReLU(inplace=True),
        nn.AdaptiveAvgPool2d((1, 1)),
        nn.Flatten(),
        nn.Dropout(0.3),
        nn.Linear(64, 2),
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Train Eye-State CNN (Open/Closed).")
    parser.add_argument("--data-dir", default="ml/datasets/mrl_eye")
    parser.add_argument("--epochs", type=int, default=20)
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--out", default="ml/weights/eye_state_cnn.pt")
    args = parser.parse_args()

    train_dir = os.path.join(args.data_dir, "train")
    val_dir = os.path.join(args.data_dir, "val")
    if not os.path.isdir(train_dir) or not os.path.isdir(val_dir):
        raise FileNotFoundError(
            "Dataset directories not found under {0}. See ml/datasets/README.md.".format(
                args.data_dir
            )
        )

    import torch  # type: ignore
    import torch.nn as nn  # type: ignore
    from torch.utils.data import DataLoader  # type: ignore
    from torchvision import datasets, transforms  # type: ignore

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    tf_train = transforms.Compose([
        transforms.Grayscale(num_output_channels=1),
        transforms.Resize((48, 48)),
        transforms.RandomHorizontalFlip(),
        transforms.ColorJitter(brightness=0.35, contrast=0.3),
        transforms.ToTensor(),
    ])
    tf_val = transforms.Compose([
        transforms.Grayscale(num_output_channels=1),
        transforms.Resize((48, 48)),
        transforms.ToTensor(),
    ])

    train_ds = datasets.ImageFolder(train_dir, transform=tf_train)
    val_ds = datasets.ImageFolder(val_dir, transform=tf_val)
    train_loader = DataLoader(train_ds, batch_size=args.batch_size, shuffle=True, num_workers=2)
    val_loader = DataLoader(val_ds, batch_size=args.batch_size, shuffle=False, num_workers=2)

    model = build_eye_cnn().to(device)
    criterion = nn.CrossEntropyLoss()
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr)

    best_acc = 0.0
    for epoch in range(1, args.epochs + 1):
        model.train()
        for xb, yb in train_loader:
            xb, yb = xb.to(device), yb.to(device)
            optimizer.zero_grad()
            loss = criterion(model(xb), yb)
            loss.backward()
            optimizer.step()

        model.eval()
        correct, total = 0, 0
        with torch.no_grad():
            for xb, yb in val_loader:
                xb, yb = xb.to(device), yb.to(device)
                preds = model(xb).argmax(dim=1)
                correct += int((preds == yb).sum().item())
                total += int(yb.size(0))
        acc = correct / float(max(1, total))
        print("Epoch {0}/{1} - Val Acc: {2:.4f}".format(epoch, args.epochs, acc))
        if acc > best_acc:
            best_acc = acc
            os.makedirs(os.path.dirname(args.out), exist_ok=True)
            torch.save({"state_dict": model.state_dict(), "classes": train_ds.classes}, args.out)

    print("Best validation accuracy: {0:.4f} | Saved to {1}".format(best_acc, args.out))


if __name__ == "__main__":
    main()

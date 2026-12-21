"""Evaluate EAR threshold tuning and binary drowsiness metrics from a labeled CSV.

Expected CSV columns:
    ear,label   (label: 1 = closed/drowsy, 0 = open/alert)
"""
from __future__ import annotations

import argparse
import csv
import json
import os

from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--csv", required=True, help="Labeled CSV with columns: ear,label")
    parser.add_argument("--out", default="ml/evaluation/ear_threshold_sweep.json")
    args = parser.parse_args()

    if not os.path.isfile(args.csv):
        raise FileNotFoundError("CSV file not found: {0}".format(args.csv))

    ears, labels = [], []
    with open(args.csv, "r", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            ears.append(float(row["ear"]))
            labels.append(int(row["label"]))

    results = []
    for thr in [0.18, 0.20, 0.22, 0.24, 0.26, 0.28]:
        preds = [1 if e < thr else 0 for e in ears]
        results.append({
            "ear_threshold": thr,
            "accuracy": round(float(accuracy_score(labels, preds)), 4),
            "precision": round(float(precision_score(labels, preds, zero_division=0)), 4),
            "recall": round(float(recall_score(labels, preds, zero_division=0)), 4),
            "f1_score": round(float(f1_score(labels, preds, zero_division=0)), 4),
        })

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(results, fh, indent=2)
    print("Saved EAR threshold sweep to {0}".format(args.out))


if __name__ == "__main__":
    main()

"""Expose the actual Python engine to an independent JavaScript verifier."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from proof.analysis import analyze, contrast, threshold
from proof.source import initial_document, published_tokens


def main():
    request = json.load(sys.stdin)
    output = {
        "report": analyze(initial_document(), published_tokens()),
        "colors": [
            contrast(item["foreground"], item["background"], item["canvas"])[0]
            for item in request["colors"]
        ],
        "thresholds": [threshold(item) for item in request["thresholds"]],
    }
    json.dump(output, sys.stdout, allow_nan=False)


if __name__ == "__main__":
    main()

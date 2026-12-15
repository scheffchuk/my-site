"""Pack the approved Footsteps v2 kit as one gzip-compressed mono WAV."""

import gzip
import hashlib
import io
import json
import sys
import wave
from pathlib import Path

RATE = 48000
# Each take has a fixed slot, including a silent guard at the end. See audio.ts.
GROUPS = [
    ("steps/stone", 8, 0.5),
    ("steps/path", 6, 0.5),
    ("steps/timber", 6, 0.5),
    ("steps/flowers", 6, 0.5),
    ("movement/coat", 6, 1),
    ("movement/leaves", 4, 1.5),
    ("movement/settle", 2, 0.5),
]


def pack(folder):
    manifest = json.loads((folder / "manifest.json").read_text())["sounds"]
    out = io.BytesIO()
    with wave.open(out, "wb") as target:
        target.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        for group, count, seconds in GROUPS:
            for i in range(1, count + 1):
                name = f"{group}-{i:02}.wav"
                data = (folder / name).read_bytes()
                if hashlib.sha256(data).hexdigest() != manifest[name]["sha256"]:
                    raise ValueError(f"Checksum mismatch for {name}")
                with wave.open(io.BytesIO(data)) as source:
                    if source.getparams()[:3] != (1, 2, RATE):
                        raise ValueError(f"Expected 48 kHz 16-bit mono PCM in {name}")
                    frames = source.readframes(source.getnframes())
                size = int(seconds * RATE) * 2
                if not frames or len(frames) >= size:
                    raise ValueError(f"Invalid clip length for {name}")
                target.writeframesraw(frames.ljust(size, b"\0"))
    return gzip.compress(out.getvalue(), compresslevel=9, mtime=0)


if __name__ == "__main__":
    destination = Path(__file__).resolve().parents[2] / "public/prototypes/hunters-dream"
    (destination / "footsteps-v2.bin").write_bytes(pack(Path(sys.argv[1])))

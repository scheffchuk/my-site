"""Pack the CC0 environmental recordings for the Hunter's Dream mixer."""

import hashlib
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import maximum_filter1d
from scipy.signal import butter, resample_poly, sosfilt

RATE = 32_000
OUTPUT = (
    Path(__file__).resolve().parents[2]
    / "public/prototypes/hunters-dream/ambience-v1.mp3"
)

# These selections and gain settings depend on the original cuts. Source
# credits and the Freesound recording IDs are in HOW_IT_WORKS.md.
SOURCES = {
    "318064.mp3": "633f65aa915de7c83aca9d6100cb6a497000f4e39c36b6bef9cdefed06612313",
    "680476.mp3": "029125f44935a8bce56b0f6c5cd52742927a31b3ffd0cb38f366563b1613106c",
    "707262.mp3": "6d9cb4c76483081395ce76829e70bf31f1bb7ad0af27ac4a7658083090641def",
    "846435.mp3": "42b3ef12f8c7d3a34b2a1e5408f7f4b6b10a5e37e0166b4037448e52bcabba87",
    "hearth-loop.wav": "3c33def4ef8e11be091cc2c160e3981c7e9080d06781e28a857dc47b1680c70a",
    "iron-hinge-01.wav": "cacad140d4bcf43f3663cc75fb9ad75194ddc16ad16610df6542a5631205847a",
    "latch-01.wav": "6e9807a270f07c7854a39881fd9d9d503d551032b22355473f6dfd81a0b94360",
    "latch-02.wav": "4a407f34be1f8626456758ff5368317426d5b001409e2e6f2ee3af679fc6bec0",
    "wind-loop.wav": "60c0f34698abcc834d30f8a2aca0832d9beb38d3221e51d0f80e3db476f44a7f",
}


def read(folder, name, low, high):
    path = folder / name
    if hashlib.sha256(path.read_bytes()).hexdigest() != SOURCES[name]:
        raise ValueError(f"Unexpected recording for {name}")
    pcm = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-i",
            str(path),
            "-ac",
            "1",
            "-ar",
            str(RATE),
            "-f",
            "f32le",
            "pipe:1",
        ]
    )
    band = butter(2, [low, high], btype="bandpass", fs=RATE, output="sos")
    return sosfilt(band, np.frombuffer(pcm, dtype="<f4"))


def level(x, db):
    # Leave the quiet passages quiet. Ride down individual hot sparks with a
    # short look-ahead envelope, keeping their attacks clear of hard clipping.
    x = x * (10 ** (db / 20) / np.sqrt(np.mean(x**2)))
    peaks = maximum_filter1d(abs(x), size=RATE // 40)
    gain = np.minimum(1, 0.60 / np.maximum(peaks, 1e-8))
    window = np.hanning(RATE // 80)
    half = len(window) // 2
    envelope = np.pad(gain, (half, len(window) - half - 1), mode="edge")
    return x * np.convolve(envelope, window / window.sum(), "valid")


def loop(x, start, seconds, db):
    # Crossfade the tail over the beginning. Half a second of circular audio
    # on both sides protects the join from MP3 encoder delay and neighbouring takes.
    n = seconds * RATE
    first = round(start * RATE)
    take = level(x[first : first + n + RATE], db)
    fade = np.linspace(0, np.pi / 2, RATE)
    take[:RATE] = take[n:] * np.cos(fade) + take[:RATE] * np.sin(fade)
    return np.pad(take[:n], RATE // 2, mode="wrap")


def gate(folder):
    # The gate turns for one second. Weight the hinge towards mid-swing,
    # with a separate release at the start and iron settling at the stop.
    swing = read(folder, "iron-hinge-01.wav", 95, 8000)
    swing = resample_poly(swing[round(0.41 * RATE) : round(1.13 * RATE)], 5, 4)
    swing *= np.sin(np.linspace(0, np.pi, len(swing))) ** 1.3
    out = np.zeros(2 * RATE)
    for start, take in [
        (0.06, level(swing, -25)),
        (0.00, level(read(folder, "latch-01.wav", 85, 8500), -27)),
        (0.93, level(resample_poly(read(folder, "latch-02.wav", 85, 8500), 4, 3), -25)),
    ]:
        i = round(start * RATE)
        out[i : i + len(take)] += take
    return out


def pack(folder):
    # The shallow stream supplies individual drops above the quieter, lower
    # ripples. Leave several stretches of just water movement between groups.
    ripples = read(folder, "318064.mp3", 280, 6800)[27 * RATE : 45 * RATE]
    drops = read(folder, "846435.mp3", 600, 9800)
    bath = level(ripples, -25)
    bath[3 * RATE : 3 * RATE + len(drops)] += (
        level(drops, -34) * np.hanning(len(drops)) ** 0.4
    )
    return np.concatenate(
        [
            loop(read(folder, "hearth-loop.wav", 62, 9400), 0.9, 23, -24),
            # The loudest pop at 16.06 s in this recording is clipped.
            loop(read(folder, "707262.mp3", 420, 10500), 17.6, 19, -29),
            loop(read(folder, "wind-loop.wav", 75, 8400), 0.5, 37, -24),
            loop(bath, 0, 17, -25),
            loop(read(folder, "680476.mp3", 350, 7600), 27, 13, -28),
            gate(folder),
        ]
    ).astype("<f4")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(f"Usage: {sys.argv[0]} <directory of ambience recordings>")
    samples = pack(Path(sys.argv[1]))
    if len(samples) != 116 * RATE or not np.max(abs(samples)) < 0.95:
        raise ValueError("Check the clip lengths and headroom before encoding")
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-y",
            "-ar",
            str(RATE),
            "-ac",
            "1",
            "-f",
            "f32le",
            "-i",
            "pipe:0",
            "-codec:a",
            "libmp3lame",
            "-b:a",
            "64k",
            str(OUTPUT),
        ],
        input=samples.tobytes(),
        check=True,
    )

"""Make streamable, single-pass loops from the supplied extended MP3s."""

import hashlib
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

RATE = 44_100
OUTPUT = Path(__file__).resolve().parents[2] / "public/prototypes/hunters-dream"


@dataclass(frozen=True)
class Track:
    filename: str
    title: str
    artist: str
    start: int
    end: int
    # Pairs of (quiet join in source samples, length of the repeated passage).
    repeats: tuple[tuple[int, int], ...]
    gain_db: float = 0


# The offsets are specific to these masterings. A different source needs new
# measurements, even if its title matches.
TRACKS = {
    "8433104a8c1715017938435d4bc51ae09c5eb9f02c201da1f92cf648c8ac7302": Track(
        "dream.m4a",
        "Hunter's Dream",
        "Ryan Amon",
        start=3 * RATE // 5,
        end=408 * RATE,
        repeats=((153 * RATE, 8_657_924),),
    ),
    "cb49cc831b43d7cbea07c5d05953c805ddc2d6b12ebedb58a39de2177776b406": Track(
        "first-hunter.m4a",
        "The First Hunter",
        "Tsukasa Saitoh",
        start=3 * RATE // 10,
        end=549 * RATE,
        repeats=((71 * RATE, 7_358_288), (452 * RATE, 3_219_399)),
        gain_db=-11.3,  # Match Hunter's Dream at -24.4 LUFS without compression.
    ),
}


def music_filter(track: Track) -> str:
    # Each join overlaps two phase-aligned copies with complementary fades.
    overlap = 3 * RATE // 5
    fade = RATE // 10
    starts = [track.start] + [at + period for at, period in track.repeats]
    ends = [at + overlap for at, _ in track.repeats] + [track.end]
    length = track.end - track.start - sum(period for _, period in track.repeats)
    count = len(starts)
    graph = [f"[0:a:0]asplit={count}" + "".join(f"[s{i}]" for i in range(count))]
    for i, (start, end) in enumerate(zip(starts, ends)):
        graph.append(
            f"[s{i}]atrim=start_sample={start}:end_sample={end},"
            f"asetpts=PTS-STARTPTS[p{i}]"
        )
    output = "[p0]"
    for i in range(1, count):
        graph.append(f"{output}[p{i}]acrossfade=ns={overlap}:c1=tri:c2=tri[j{i}]")
        output = f"[j{i}]"
    gain = f"volume={track.gain_db}dB," if track.gain_db else ""
    graph.append(
        f"{output}{gain}afade=t=in:ss=0:ns={fade},"
        f"afade=t=out:ss={length - fade}:ns={fade}[music]"
    )
    return ";".join(graph)


def encode(source: Path, destination: Path | None = None) -> None:
    track = TRACKS.get(hashlib.sha256(source.read_bytes()).hexdigest())
    if not track:
        raise ValueError(
            "Expected the original extended Hunter's Dream or The First Hunter MP3"
        )
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-y",
            "-i",
            str(source),
            "-filter_complex",
            music_filter(track),
            "-map",
            "[music]",
            "-map_metadata",
            "-1",
            "-metadata",
            f"title={track.title}",
            "-metadata",
            f"artist={track.artist}",
            "-c:a",
            "aac",
            "-profile:a",
            "aac_low",
            "-b:a",
            "160k",
            # Retain an index for native players and support byte-range appends.
            "-movflags",
            "+empty_moov+default_base_moof+global_sidx",
            "-frag_duration",
            "6000000",
            str(destination or OUTPUT / track.filename),
        ],
        check=True,
    )


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(f"Usage: {sys.argv[0]} <extended MP3>")
    encode(Path(sys.argv[1]))

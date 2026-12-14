"""Make a streamable, single-pass loop from the supplied extended MP3."""

import hashlib
import subprocess
import sys
from pathlib import Path

SOURCE = "8433104a8c1715017938435d4bc51ae09c5eb9f02c201da1f92cf648c8ac7302"
RATE = 44_100
PERIOD = 8_657_924
OUTPUT = Path(__file__).resolve().parents[2] / "public/prototypes/hunters-dream/dream.m4a"


def encode(source: Path, destination: Path) -> None:
    # These sample positions are specific to this mastering.
    if hashlib.sha256(source.read_bytes()).hexdigest() != SOURCE:
        raise ValueError("Expected the original Hunter's Dream (Extended) MP3")

    # Preserve the original entrance and decay. The two quiet passages at
    # 153 s and 349.325 s are phase aligned, so use complementary linear fades.
    start = overlap = 3 * RATE // 5
    join = 153 * RATE
    end = 408 * RATE
    fade = RATE // 10
    length = end - start - PERIOD
    graph = (
        "[0:a:0]asplit=2[intro][outro];"
        f"[intro]atrim=start_sample={start}:end_sample={join + overlap},"
        "asetpts=PTS-STARTPTS[a];"
        f"[outro]atrim=start_sample={join + PERIOD}:end_sample={end},"
        "asetpts=PTS-STARTPTS[b];"
        f"[a][b]acrossfade=ns={overlap}:c1=tri:c2=tri,"
        f"afade=t=in:ss=0:ns={fade},afade=t=out:ss={length - fade}:ns={fade}[music]"
    )
    subprocess.run(
        [
            "ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(source),
            "-filter_complex", graph, "-map", "[music]", "-map_metadata", "-1",
            "-metadata", "title=Hunter's Dream", "-metadata", "artist=Ryan Amon",
            "-c:a", "aac", "-profile:a", "aac_low", "-b:a", "160k",
            # Retain an index for native players and support byte-range appends.
            "-movflags", "+empty_moov+default_base_moof+global_sidx",
            "-frag_duration", "6000000", str(destination),
        ],
        check=True,
    )


if __name__ == "__main__":
    encode(Path(sys.argv[1]), OUTPUT)

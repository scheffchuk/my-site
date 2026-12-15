#!/usr/bin/env bash
# Use a separate working directory. The Blender project and archive are read-only inputs.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
export DREAM_PROJECT="$(realpath "${1:?Supply the Blender project}")"
textures="$(realpath "${2:?Supply the 7z texture archive}")"
export OPENBLAS_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
python="${PYTHON:-python3}"
command -v "${BASISU:-basisu}" >/dev/null
tmp="$(mktemp -d "${XDG_CACHE_HOME:-$HOME/.cache}/dream-build.XXXXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
cd "$tmp"
bsdtar -xf "$textures"
mkdir -p mapped/{raw,baked} output/basis
cp "$root"/node_modules/three/examples/jsm/libs/basis/{basis_transcoder.js,basis_transcoder.wasm,README.md} output/basis/
for phase in raw textures bake; do "$python" "$here/$phase.py"; done
"$python" "$here/radiance.py" "$tmp/output"
"$python" "$here/finish.py" "$tmp/output"
"$python" "$here/detail.py" "$tmp/output"
ln -s "$tmp"/raw/*.npy mapped/raw/
ln -s "$tmp"/baked/*.npz mapped/baked/
ln -s "$tmp"/{raw.json,webp} mapped/
ln -s "$tmp/output/radiance.bin" mapped/radiance.bin
cd mapped
for phase in bake-gate nav lighting lod; do "$python" "$here/$phase.py"; done
for part in horizon garden foliage flowers workshop; do "$python" "$here/pack.py" "$part"; done
cp ./*.glb ground.bin surface.bin lod.bin "$tmp/output/"
cp -r "$root/public/prototypes/hunters-dream/bodycam" "$tmp/output/"
"$python" "$here/verify.py" "$tmp/output"
destination="${DREAM_OUTPUT:-$root/public/prototypes/hunters-dream}"
mkdir -p "$destination"
cp -r "$tmp/output/." "$destination/"

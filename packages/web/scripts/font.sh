#!/bin/sh
# THE APP'S TYPE, CUT DOWN TO WHAT THE APP DRAWS WITH
#
# Allo (https://allo.joshpuckett.me), by Josh Puckett, under the SIL Open Font
# License 1.1, which lets it be cut and reserves no name. The package's
# smaller variable font, whose roundness is fixed, is 295 KB, as much as the
# app's whole script compressed, and the page waits for it as it launches.
# What is kept of it, in `src/assets/allo.woff2`, is 183 KB:
#
# - the weights the app sets its words in, 400 to 800, and every optical size;
# - the letters of every language Allo writes, since what the catalog names
#   can be in any of them, and their punctuation. Its symbols for interfaces
#   are left out: the app draws its own icons;
# - the features a browser turns on by itself, and the figures of one width
#   (`tabular-nums`). Its alternate letters are left out.
#
# A weight outside 400 to 800 would be drawn as the nearest of the two: change
# the range here, and in `styles.css`, before a class list asks for one.
#
# Needs uv (https://docs.astral.sh/uv), which brings fontTools. Run it with
# `pnpm --filter @bafle/web font`, after `allo-font` moves in the catalog: the
# pictures of the visual tests are drawn again after it.
set -eu
cd "$(dirname "$0")/.."

FONTTOOLS="fonttools[woff]==4.60.2"
SOURCE="node_modules/allo-font/fonts/webfonts/AlloVariableFriendly.woff2"
LETTERS="U+0020-024F,U+0259,U+02B0-036F,U+1E00-1EFF,U+2000-206F,U+2070-20BF,U+2100-214F,U+2190-2199,U+2212,U+2215,U+221E,U+2605,U+2665,U+FB00-FB06"
FEATURES="calt,case,ccmp,clig,kern,liga,locl,mark,mkmk,tnum"

WEIGHTS="$(mktemp -d)"
trap 'rm -rf "$WEIGHTS"' EXIT

uvx --from "$FONTTOOLS" fonttools varLib.instancer "$SOURCE" wght=400:800 \
  --no-recalc-timestamp --quiet --output "$WEIGHTS/allo.ttf"

# Every name is kept, so that the file served says whose it is and under what
# licence.
uvx --from "$FONTTOOLS" pyftsubset "$WEIGHTS/allo.ttf" \
  --unicodes="$LETTERS" --layout-features="$FEATURES" --name-IDs="*" \
  --flavor=woff2 --output-file=src/assets/allo.woff2

cp node_modules/allo-font/OFL.txt src/assets/allo-OFL.txt

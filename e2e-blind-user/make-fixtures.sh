#!/bin/sh
# Makes the fake-camera videos used by the tests from the sample terminal image. Needs ffmpeg.
set -e
cd "$(dirname "$0")"
IMG=../docs/test-images/terminal-correct-180.png
ffmpeg -y -loglevel error -loop 1 -i $IMG -t 2 -vf "scale=640:480,fps=10" -pix_fmt yuv420p good.y4m
ffmpeg -y -loglevel error -loop 1 -i $IMG -t 2 -vf "scale=640:480,eq=brightness=-0.8,fps=10" -pix_fmt yuv420p dark.y4m
ffmpeg -y -loglevel error -loop 1 -i $IMG -t 2 -vf "gblur=sigma=14,scale=640:480,fps=10" -pix_fmt yuv420p blurry.y4m
echo "fixtures ready"

#!/bin/sh
# Makes the fake-camera videos used by the tests from the sample terminal image. Needs ffmpeg.
set -e
cd "$(dirname "$0")"
IMG=../docs/test-images/terminal-correct-180.png
ffmpeg -y -loglevel error -loop 1 -i $IMG -t 2 -vf "scale=640:480,fps=10" -pix_fmt yuv420p good.y4m
ffmpeg -y -loglevel error -loop 1 -i $IMG -t 2 -vf "scale=640:480,eq=brightness=-0.8,fps=10" -pix_fmt yuv420p dark.y4m
ffmpeg -y -loglevel error -loop 1 -i $IMG -t 2 -vf "gblur=sigma=14,scale=640:480,fps=10" -pix_fmt yuv420p blurry.y4m
echo "fixtures ready"
# Aiming: terminal too far away (small, centred) and terminal cut off on the right (phone needs to move right).
ffmpeg -y -loglevel error -loop 1 -i $IMG -t 2 -vf "scale=176:132,pad=640:480:232:174:black,fps=10" -pix_fmt yuv420p small.y4m
ffmpeg -y -loglevel error -loop 1 -i $IMG -t 2 -vf "scale=1100:825,crop=640:480:0:200,fps=10" -pix_fmt yuv420p cutright.y4m
echo "aiming fixtures ready"

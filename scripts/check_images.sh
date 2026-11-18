#!/usr/bin/env bash
# Verify every pinned image in .env publishes both linux/amd64 and linux/arm64.
# Reads only the *_IMAGE= lines from .env (nothing in the file is executed).
# Works with macOS bash 3.2.
set -u

root="$(cd "$(dirname "$0")/.." && pwd)"
envfile="${1:-$root/.env}"

if [ ! -f "$envfile" ]; then
  echo "FAIL: $envfile not found" >&2
  exit 2
fi

images="$(grep -E '^[A-Z_]+_IMAGE=' "$envfile" | cut -d= -f2-)"
if [ -z "$images" ]; then
  echo "FAIL: no *_IMAGE= lines in $envfile" >&2
  exit 2
fi

status=0
for image in $images; do
  if ! manifest="$(docker manifest inspect "$image" 2>&1)"; then
    echo "FAIL $image (missing: manifest not found or registry unreachable)"
    status=1
    continue
  fi
  missing=""
  echo "$manifest" | grep -q '"architecture": *"amd64"' || missing="amd64"
  if ! echo "$manifest" | grep -q '"architecture": *"arm64"'; then
    missing="${missing:+$missing, }arm64"
  fi
  if [ -n "$missing" ]; then
    echo "FAIL $image (missing: $missing)"
    status=1
  else
    echo "OK $image"
  fi
done
exit $status

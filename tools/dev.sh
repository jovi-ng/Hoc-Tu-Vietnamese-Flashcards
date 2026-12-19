#!/bin/sh
# Serve this folder at http://127.0.0.1:8800, the practice address: its own pretend data, shown by a PRACTICE DATA badge.
# Live Server uses the same port (see .vscode/settings.json). Load pretend data with tools/make_practice_backup.py.
cd "$(dirname "$0")/.." && echo "Practice copy: http://127.0.0.1:8800" && exec python3 -m http.server 8800 --bind 127.0.0.1

#!/bin/sh
# Serve the study copy (../hoc-tu-study) at http://127.0.0.1:5500, where your real progress lives.
# No auto-reload: it only changes when you bring in a tested branch:
#   git -C ../hoc-tu-study merge --ff-only <branch>
# Stop Live Server first (it would hold port 5500), and always open 127.0.0.1, not localhost: they keep separate data.
cd "$(dirname "$0")/../../hoc-tu-study" || { echo "No study copy. Make one with: git worktree add -b study ../hoc-tu-study <tested branch>"; exit 1; }
echo "Study copy: http://127.0.0.1:5500  (branch $(git branch --show-current))"
exec python3 -m http.server 5500 --bind 127.0.0.1

#!/usr/bin/env python3
"""Claude Code PreToolUse hook: stop Claude from changing files that update.py generates.

data/words.js and data/audio.js are built from the spreadsheet; vocab/ids.json holds permanent IDs.
Blocks Edit/Write on them, and Bash commands that write to them (>, >>, sed -i, perl -i, tee, truncate, rm, mv, cp onto them,
git rm/mv). Reading them, and running update.py, still work. Exit code 2 = blocked; the message goes back to Claude.
"""
import json, os, re, shlex, sys

ROOT = os.path.realpath(os.environ.get("CLAUDE_PROJECT_DIR") or os.path.join(os.path.dirname(__file__), "..", ".."))
PROTECTED = {os.path.join(ROOT, p) for p in ("data/words.js", "data/audio.js", "vocab/ids.json")}
MESSAGE = ("Blocked: this file is protected. data/words.js (and data/audio.js) are built by update.py from the spreadsheet, "
           "and vocab/ids.json holds permanent IDs. Change the spreadsheet and run update.py instead.")


def protected(path, cwd):
    if not path or path.startswith("-"):
        return False
    path = os.path.expanduser(path.strip("'\""))
    return os.path.realpath(os.path.join(cwd, path)) in PROTECTED


def words(segment):
    try:
        return shlex.split(segment, comments=True)
    except ValueError:
        return segment.split()


def bash_writes(command, cwd):
    for segment in re.split(r"&&|\|\||[;|\n]", command):
        # Redirections: > file, >> file, &> file, 2> file (not 2>&1)
        for m in re.finditer(r"(?<![<>&\d])(?:\d|&)?>>?\|?\s*(?!&)(\"[^\"]*\"|'[^']*'|[^\s;&|<>()]+)", segment):
            if protected(m.group(1), cwd):
                return True
        w = words(segment)
        while w and (re.match(r"^\w+=", w[0]) or w[0] in ("sudo", "env", "command", "nohup", "time")):
            w = w[1:]
        if not w:
            continue
        prog, args = os.path.basename(w[0]), w[1:]
        if prog in ("cd", "pushd") and args:
            cwd = os.path.join(cwd, os.path.expanduser(args[0]))
            continue
        files = [a for a in args if protected(a, cwd)]
        if not files:
            continue
        if prog in ("rm", "mv", "tee", "truncate", "shred", "unlink", "dd"):
            return True
        if prog in ("sed", "perl", "ruby") and any(a.startswith("-i") or a == "--in-place" or (a.startswith("-") and not a.startswith("--") and "i" in a) for a in args):
            return True
        if prog in ("cp", "install", "rsync", "ln") and protected(args[-1], cwd):
            return True
        if prog == "git" and args and args[0] in ("rm", "mv"):
            return True
    return False


def main():
    try:
        data = json.load(sys.stdin)
    except ValueError:
        return 0
    tool, inp, cwd = data.get("tool_name", ""), data.get("tool_input") or {}, data.get("cwd") or ROOT
    if tool in ("Edit", "Write", "MultiEdit", "NotebookEdit"):
        hit = protected(inp.get("file_path") or inp.get("notebook_path"), cwd)
    elif tool == "Bash":
        hit = bash_writes(inp.get("command", ""), cwd)
    else:
        hit = False
    if hit:
        print(MESSAGE, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())

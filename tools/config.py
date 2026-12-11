"""Project paths and the user's settings (config.json)."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG_FILE = ROOT / "config.json"
VOCAB_DIR = ROOT / "vocab"
WORDS_JS = ROOT / "data" / "words.js"
AUDIO_JS = ROOT / "data" / "audio.js"
AUDIO_DIR = ROOT / "audio"

DEFAULTS = {
    # Path to your spreadsheet, relative to the project folder.
    # Leave empty to use the only .xlsx file inside vocab/.
    "spreadsheet": "vocab/Vietnamese_Vocabulary.xlsx",
    # Record audio for new words automatically (needs `pip install vieneu`).
    "audio": True,
    # VieNeu preset voice. Run `python update.py --list-voices` to see them all.
    "voice": "Thục Đoan",
    # Or clone a voice from a 3-5 second clip (path to a .wav). Overrides "voice".
    "ref_audio": "",
    # "v3turbo" = best quality, "v3nano" = about 3x faster, lower quality.
    "vieneu_mode": "v3turbo",
    # Delete audio files for words you removed from the spreadsheet.
    "prune_audio": True,
}


def load_config() -> dict:
    cfg = dict(DEFAULTS)
    if CONFIG_FILE.exists():
        try:
            cfg.update(json.loads(CONFIG_FILE.read_text(encoding="utf-8")))
        except json.JSONDecodeError as e:
            raise SystemExit(f"config.json has a typo: {e}")
    else:
        save_config(cfg)
    return cfg


def save_config(cfg: dict) -> None:
    CONFIG_FILE.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def spreadsheet_path(cfg: dict) -> Path:
    if cfg.get("spreadsheet"):
        p = Path(cfg["spreadsheet"]).expanduser()
        p = p if p.is_absolute() else ROOT / p
        if p.exists():
            return p
        raise SystemExit(f"Spreadsheet not found: {p}\nFix the \"spreadsheet\" path in config.json.")
    found = [f for f in VOCAB_DIR.glob("*.xlsx") if not f.name.startswith("~$")]
    if len(found) == 1:
        return found[0]
    raise SystemExit(
        "Put your spreadsheet in the vocab/ folder (or set \"spreadsheet\" in config.json)."
        if not found else f"Several .xlsx files in vocab/: {[f.name for f in found]}. Set \"spreadsheet\" in config.json."
    )

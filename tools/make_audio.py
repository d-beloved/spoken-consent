# /// script
# requires-python = ">=3.11,<3.13"
# dependencies = ["omnivoice==0.2.1", "torch==2.6.0", "torchaudio==2.6.0", "soundfile"]
# ///
"""Speaks the script lines that are new or have changed, and saves them in public/audio. Runs on your own computer.

    npm run audio            # new and changed lines
    npm run audio -- pcm     # every Pidgin line again, such as after changing its voice

The voices in tools/voices were made by the model, so no real person's voice is copied. Needs uv and ffmpeg.
"""

import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUDIO = ROOT / "public/audio"
MANIFEST = AUDIO / "manifest.json"
VOICES = ROOT / "tools/voices"  # for each language: a short recording of the voice, and the words it says

BASE = ("k2-fsa/OmniVoice", "c5fdb5ccb189668d56333f77ba2629f4cd7535f4")
YORUBA = ("Sam4rano/omnivoice-yoruba-tts", "921de7d7364c308c83eb3a857370d288deb68427")  # keeps the tones
MODELS = {"en": BASE, "pcm": BASE, "yo": YORUBA}
TAKES = VOICES / "takes.json"  # sentences whose first take had a slip, and the take that came out right
PAUSE = 0.35  # seconds between sentences
SPEED = 0.92  # a little slower than the model's own pace, for people hearing this once
FILES = ["config.json", "model.safetensors", "tokenizer*.json", "chat_template.jinja", "audio_tokenizer/*"]


def text_hash(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()[:16]  # the same as textHash in src/audio.ts


def sentences(text: str) -> list[str]:
    """The model repeats or drops words in long passages, so each sentence is spoken on its own."""
    return re.split(r"(?<=[.?!])\s+", text.replace('"', ""))


def main(redo: list[str]) -> None:
    if unknown := set(redo) - MODELS.keys():
        sys.exit(f"Unknown language: {', '.join(unknown)}. Choose from {', '.join(MODELS)}.")
    AUDIO.mkdir(parents=True, exist_ok=True)
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    todo: dict[str, list[tuple[str, str]]] = {}
    for lang in MODELS:
        for key, text in json.loads((ROOT / f"script/{lang}.json").read_text())["lines"].items():
            name = f"{lang}-{key}"
            if lang in redo or manifest.get(name) != text_hash(text) or not (AUDIO / f"{name}.mp3").exists():
                todo.setdefault(lang, []).append((name, text))
    if not todo:
        return print("Every line has a current voice file.")

    import numpy as np
    import torch
    from huggingface_hub import snapshot_download
    from omnivoice import OmniVoice

    takes = json.loads(TAKES.read_text()) if TAKES.exists() else {}
    device = "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"
    for lang, lines in todo.items():
        repo, revision = MODELS[lang]
        model = OmniVoice.from_pretrained(
            snapshot_download(repo, revision=revision, allow_patterns=FILES), device_map=device, dtype=torch.float32
        )
        voice = model.create_voice_clone_prompt(
            str(VOICES / f"{lang}.wav"), ref_text=(VOICES / f"{lang}.txt").read_text().strip()
        )
        for name, text in lines:
            print(f"Speaking {name}…", flush=True)
            parts = []
            for sentence in sentences(text):
                torch.manual_seed(takes.get(sentence, 1))  # the same take always comes out the same way
                spoken = model.generate(text=sentence, language=lang, voice_clone_prompt=voice, speed=SPEED)[0]
                parts += [spoken, np.zeros(int(PAUSE * model.sampling_rate), spoken.dtype)]
            speech = np.concatenate(parts[:-1])
            subprocess.run(
                ["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(model.sampling_rate), "-i", "pipe:0",
                 "-af", "loudnorm=I=-18:TP=-2", "-ar", "24000", "-ac", "1", "-b:a", "64k", str(AUDIO / f"{name}.mp3")],
                input=speech.astype("float32").tobytes(), check=True,
            )
            manifest[name] = text_hash(text)
            MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n")
        del model
    print("Every line has a current voice file.")


if __name__ == "__main__":
    main(sys.argv[1:])

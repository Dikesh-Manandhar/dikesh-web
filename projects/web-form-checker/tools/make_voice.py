"""Rebuild Formwise's spoken cues with Kokoro (Apache 2.0). Not needed to run the site.

    pip install kokoro-onnx soundfile        (also needs ffmpeg)
    python make_voice.py MODEL.onnx VOICES.bin [voice]

Model files: github.com/thewh1teagle/kokoro-onnx, release model-files-v1.0
Writes assets/voice.mp3 and assets/voice.json, which maps each cue to [start, length] in seconds.
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

ONES = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen "
        "fifteen sixteen seventeen eighteen nineteen").split()
TENS = "x x twenty thirty forty fifty sixty seventy eighty ninety".split()
GAP = 0.15


def words(n):
    if n == 100:
        return "one hundred"
    if n < 20:
        return ONES[n]
    return TENS[n // 10] + ("-" + ONES[n % 10] if n % 10 else "")


CUES = {str(n): words(n).capitalize() + "!" for n in range(1, 101)}
CUES.update({
    "ready": "Ready.",
    "lower": "Go lower.",
    "higher": "Pull higher.",
    "lost": "I can't see you.",
})


def trim(audio, rate):
    """Cut silence so each cue starts the moment it is triggered."""
    loud = np.flatnonzero(np.abs(audio) > 0.012 * np.abs(audio).max())
    start = max(0, loud[0] - int(0.01 * rate))
    end = min(len(audio), loud[-1] + int(0.06 * rate))
    clip = audio[start:end].copy()
    fade = int(0.008 * rate)
    clip[:fade] *= np.linspace(0, 1, fade)
    clip[-fade:] *= np.linspace(1, 0, fade)
    return clip


def level(audio):
    """Match loudness between cues without clipping."""
    active = audio[np.abs(audio) > 0.05 * np.abs(audio).max()]
    audio = audio * (0.2 / np.sqrt(np.mean(active ** 2)))
    return np.tanh(audio * 1.1) * 0.95


def main(model, voices, voice="af_heart"):
    assets = Path(__file__).resolve().parent.parent / "assets"
    kokoro = Kokoro(model, voices)
    parts, index, position = [], {}, 0
    for key, text in CUES.items():
        audio, rate = kokoro.create(text, voice=voice, speed=1.1, lang="en-us")
        clip = level(trim(np.squeeze(audio), rate))
        gap = np.zeros(int(GAP * rate), dtype=clip.dtype)
        index[key] = [round((position + len(gap)) / rate, 3), round(len(clip) / rate, 3)]
        parts += [gap, clip]
        position += len(gap) + len(clip)
    parts.append(gap)
    wav = assets / "voice.wav"
    sf.write(wav, np.concatenate(parts), rate)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(wav), "-ac", "1", "-b:a", "56k",
                    str(assets / "voice.mp3")], check=True)
    wav.unlink()
    (assets / "voice.json").write_text(json.dumps(index, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:])

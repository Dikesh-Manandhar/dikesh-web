"""Rebuild Formwise's spoken cues with Kokoro (Apache 2.0). Not needed to run the site.

    pip install kokoro-onnx soundfile        (also needs ffmpeg)
    python make_voice.py MODEL.onnx VOICES.bin [voice]  # defaults to am_michael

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
    "pushups": "Push-ups.",
    "squats": "Squats.",
    "pullups": "Pull-ups.",
    "planks": "Plank.",
    "lunges": "Lunges.",
    "jacks": "Jumping jacks.",
    "bridges": "Glute bridges.",
    "wallsits": "Wall sit.",
    "next-pushups": "Next up, push-ups.",
    "next-squats": "Next up, squats.",
    "next-pullups": "Next up, pull-ups.",
    "next-planks": "Next up, plank.",
    "next-lunges": "Next up, lunges.",
    "next-jacks": "Next up, jumping jacks.",
    "next-bridges": "Next up, glute bridges.",
    "next-wallsits": "Next up, wall sit.",
    "position-pushups": "Place your phone low and side on.",
    "position-front": "Face the camera. Keep one whole arm and your hips in view.",
    "position-squats": "Set your phone at hip height, side on.",
    "position-pullups": "Move your phone back until your hands and hips are in view.",
    "position-planks": "Set your phone low and side on. Keep your whole body in view.",
    "position-lunges": "Turn sideways and leave room to step forward.",
    "position-jacks": "Face the camera. Leave room above your head.",
    "position-bridges": "Set your phone on the floor, side on.",
    "position-wallsits": "Place your phone beside the wall, facing your side.",
    "holding": "Hold it there.",
    "hold-paused": "Timer paused. Get back into position.",
    "open-hold": "Open hold.",
    "open": "Open set.",
    "rest": "Time to rest.",
    "ten-left": "Ten seconds left.",
    "manual": "Camera tracking stopped. Continue manually.",
    "complete": "Workout complete. Nice work!",
    "ended": "Workout ended.",
})
for n in range(1, 101):
    number = words(n).capitalize()
    CUES[f"reps-{n}"] = "One rep." if n == 1 else f"{number} reps."
    if n <= 60:
        CUES[f"set-{n}"] = f"Set {words(n)}."
        CUES[f"seconds-{n}"] = "One second." if n == 1 else f"{number} seconds."
    if n <= 10:
        CUES[f"minutes-{n}"] = "One minute." if n == 1 else f"{number} minutes."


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


def main(model, voices, voice="am_michael"):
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

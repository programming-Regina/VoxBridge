"""Native Messaging host for Chrome. Audio stays in this process."""
import json
import struct
import sys

import sounddevice as sd
import numpy as np
from faster_whisper import WhisperModel

SAMPLE_RATE = 16000
MAX_SAMPLES = 150 * SAMPLE_RATE


def receive():
    header = sys.stdin.buffer.read(4)
    if not header:
        return None
    size, = struct.unpack("<I", header)
    if size > 1024:
        raise ValueError("Request too large.")
    return json.loads(sys.stdin.buffer.read(size))


def reply(**message):
    data = json.dumps(message, ensure_ascii=False).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("<I", len(data)) + data)
    sys.stdout.buffer.flush()


def main():
    if receive() != {"action": "start"}:
        return
    audio = np.empty(MAX_SAMPLES, dtype=np.float32)
    samples = 0

    def capture(indata, frames, time_info, status):
        nonlocal samples
        count = min(frames, MAX_SAMPLES - samples)
        audio[samples:samples + count] = indata[:count, 0]
        samples += count

    # Closing the browser port closes stdin, which also stops the microphone.
    with sd.InputStream(samplerate=SAMPLE_RATE, channels=1, dtype="float32", callback=capture):
        reply(state="recording")
        command = receive()
    if command != {"action": "finish"}:
        return
    if samples == 0:
        reply(state="transcribed", text="")
        return

    model = WhisperModel("small", device="cpu", compute_type="int8", local_files_only=True)
    segments, _ = model.transcribe(audio[:samples], language="es", vad_filter=True)
    reply(state="transcribed", text=" ".join(segment.text.strip() for segment in segments).strip())


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        reply(state="error", error=str(error))

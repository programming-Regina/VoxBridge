"""VoxBridge Native Messaging host for Chrome. Audio stays in this process."""
import json
import struct
import sys
from queue import SimpleQueue
from threading import Thread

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


class SilenceDetector:
    """Calibrate on ambient noise, then require sustained speech before timing silence."""

    CALIBRATION_SECONDS = 1.0
    MIN_SPEECH_SECONDS = 0.24
    BLOCK_SAMPLES = 320
    MIN_THRESHOLD = 0.004

    def __init__(self, silence_seconds):
        self.calibration_samples = round(self.CALIBRATION_SECONDS * SAMPLE_RATE)
        self.silence_samples = round(silence_seconds * SAMPLE_RATE)
        self.speech_samples = round(self.MIN_SPEECH_SECONDS * SAMPLE_RATE)
        self.calibration_blocks = []
        self.calibrated_samples = 0
        self.threshold = None
        self.voiced = 0
        self.quiet = 0
        self.heard_speech = False
        self.finished = False

    def update(self, audio):
        count = len(audio)
        if not count or self.finished:
            return ()
        level = float(np.sqrt(np.dot(audio, audio) / count))
        if self.threshold is not None:
            event = self.detect(level, count)
            return (event,) if event else ()

        self.calibration_blocks.append((level, count))
        self.calibrated_samples += count
        if self.calibrated_samples < self.calibration_samples:
            return ()

        # Estimate the background from the quietest part of calibration so a
        # short question near the start doesn't raise its own detection threshold.
        levels = [level for level, _ in self.calibration_blocks]
        ambient = float(np.percentile(levels, 20, method="lower"))
        self.threshold = max(self.MIN_THRESHOLD, ambient * 2.5)
        events = ["calibrated"]
        for level, count in self.calibration_blocks:
            event = self.detect(level, count)
            if event:
                events.append(event)
        self.calibration_blocks.clear()
        return tuple(events)

    def detect(self, level, count):
        if level >= self.threshold:
            self.voiced += count
            if self.voiced >= self.speech_samples:
                self.quiet = 0
                if not self.heard_speech:
                    self.heard_speech = True
                    return "speech"
        else:
            # Short clicks or background transients do not restart the quiet interval.
            self.quiet += self.voiced + count if self.voiced < self.speech_samples else count
            self.voiced = 0
            if self.heard_speech and self.quiet >= self.silence_samples:
                self.finished = True
                return "silence"
        return None


def publish_recording_events(events):
    while (state := events.get()) is not None:
        try:
            reply(state=state)
        except BrokenPipeError:
            return


def main():
    start = receive()
    if not isinstance(start, dict) or start.get("action") != "start":
        return
    silence_seconds = start.get("silenceSeconds")
    if silence_seconds is not None and (
        type(silence_seconds) not in (int, float) or not 1 <= silence_seconds <= 30
    ):
        raise ValueError("Silence must be between 1 and 30 seconds.")
    detector = SilenceDetector(silence_seconds) if silence_seconds is not None else None
    events = SimpleQueue()
    publisher = Thread(target=publish_recording_events, args=(events,))
    audio = np.empty(MAX_SAMPLES, dtype=np.float32)
    samples = 0

    def capture(indata, frames, time_info, status):
        nonlocal samples
        if detector is not None and detector.finished:
            return
        count = min(frames, MAX_SAMPLES - samples)
        audio[samples:samples + count] = indata[:count, 0]
        samples += count
        if detector is not None:
            for state in detector.update(indata[:count, 0]):
                events.put(state)

    # Closing the browser port closes stdin, which also stops the microphone.
    try:
        with sd.InputStream(samplerate=SAMPLE_RATE, channels=1, dtype="float32",
                            blocksize=SilenceDetector.BLOCK_SAMPLES, callback=capture):
            reply(state="recording")
            publisher.start()
            command = receive()
    finally:
        if publisher.ident is not None:
            events.put(None)
            publisher.join()
    if command != {"action": "finish"}:
        return
    reply(state="processing")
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

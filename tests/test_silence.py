"""Offline tests for audio thresholds and microphone/transcription ordering."""
import io
import json
from pathlib import Path
import runpy
import struct
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import numpy as np

HOST = runpy.run_path(str(Path(__file__).resolve().parents[1] / "native" / "whisper_host.py"))
SilenceDetector = HOST["SilenceDetector"]


def feed(detector, level, blocks):
    block = np.full(detector.BLOCK_SAMPLES, level, dtype=np.float32)
    return [event for _ in range(blocks) for event in detector.update(block)]


def frame(message):
    data = json.dumps(message).encode("utf-8")
    return struct.pack("<I", len(data)) + data


class SilenceTests(unittest.TestCase):
    def test_background_and_short_noises_do_not_trigger_a_turn(self):
        detector = SilenceDetector(5)
        self.assertEqual(feed(detector, 0.015, 45), [])
        self.assertEqual(feed(detector, 0.15, 5), ["calibrated"])
        self.assertEqual(feed(detector, 0.020, 300), [])
        self.assertEqual(feed(detector, 0.15, 2), [])
        self.assertEqual(feed(detector, 0.020, 300), [])
        self.assertFalse(detector.heard_speech)

    def test_short_question_during_calibration_can_finish_automatically(self):
        detector = SilenceDetector(1)
        self.assertEqual(feed(detector, 0.01, 10), [])
        self.assertEqual(feed(detector, 0.08, 30), [])
        self.assertEqual(feed(detector, 0.01, 10), ["calibrated", "speech"])
        self.assertEqual(feed(detector, 0.01, 39), [])
        self.assertEqual(feed(detector, 0.01, 1), ["silence"])

    def test_five_seconds_after_speech_and_brief_click(self):
        detector = SilenceDetector(5)
        self.assertEqual(feed(detector, 0.01, 50), ["calibrated"])
        self.assertEqual(feed(detector, 0.10, 12), ["speech"])
        self.assertEqual(feed(detector, 0.01, 200), [])
        self.assertEqual(feed(detector, 0.20, 3), [])
        self.assertEqual(feed(detector, 0.01, 46), [])
        self.assertEqual(feed(detector, 0.01, 1), ["silence"])
        self.assertEqual(feed(detector, 0.01, 250), [])

    def test_new_speech_resets_configured_interval(self):
        detector = SilenceDetector(2)
        feed(detector, 0.01, 50)
        feed(detector, 0.10, 12)
        self.assertEqual(feed(detector, 0.01, 95), [])
        self.assertEqual(feed(detector, 0.10, 12), [])
        self.assertEqual(feed(detector, 0.01, 99), [])
        self.assertEqual(feed(detector, 0.01, 1), ["silence"])


class HostTests(unittest.TestCase):
    def exercise_host(self, silence_seconds, finish):
        microphone = False
        outgoing = io.BytesIO()
        incoming = frame({"action": "start", "silenceSeconds": silence_seconds})
        if finish:
            incoming += frame({"action": "finish"})

        class FakeStream:
            def __init__(self, *, callback, blocksize, **_):
                self.callback = callback
                self.blocksize = blocksize

            def __enter__(self):
                nonlocal microphone
                microphone = True
                for level, blocks in [(0.01, 50), (0.10, 12), (0.01, 250)]:
                    block = np.full((self.blocksize, 1), level, dtype=np.float32)
                    for _ in range(blocks):
                        self.callback(block, self.blocksize, None, None)

            def __exit__(self, *_):
                nonlocal microphone
                microphone = False

        def load_model(*args, **kwargs):
            self.assertFalse(microphone)
            self.assertTrue(kwargs["local_files_only"])
            return SimpleNamespace(transcribe=lambda *a, **kw: ([SimpleNamespace(text="Hola")], None))

        main = HOST["main"]
        with patch.object(HOST["sd"], "InputStream", FakeStream), \
                patch.dict(main.__globals__, WhisperModel=load_model), \
                patch.object(sys, "stdin", SimpleNamespace(buffer=io.BytesIO(incoming))), \
                patch.object(sys, "stdout", SimpleNamespace(buffer=outgoing)):
            main()

        self.assertFalse(microphone)
        outgoing.seek(0)
        messages = []
        while header := outgoing.read(4):
            size, = struct.unpack("<I", header)
            messages.append(json.loads(outgoing.read(size)))
        return messages

    def test_auto_events_and_mic_closure_before_transcription(self):
        self.assertEqual(self.exercise_host(5, True), [
            {"state": "recording"}, {"state": "calibrated"}, {"state": "speech"},
            {"state": "silence"}, {"state": "processing"}, {"state": "transcribed", "text": "Hola"},
        ])

    def test_manual_recording_and_disconnect(self):
        self.assertEqual(self.exercise_host(None, True), [
            {"state": "recording"}, {"state": "processing"}, {"state": "transcribed", "text": "Hola"},
        ])
        self.assertEqual(self.exercise_host(None, False), [{"state": "recording"}])


if __name__ == "__main__":
    unittest.main()

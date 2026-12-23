"""Capture mic + system audio via PipeWire, transcribe with faster-whisper,
and push the transcript live to the dashboard backend as a Meeting.
Remote voices are told apart (speakers.py); each chunk of audio is dropped once processed.

CLI:  .venv/bin/python recorder.py      (Ctrl+C to stop)
"""
import os
import queue
import signal
import subprocess
import threading
import time
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np
import requests

import mic_echo
import speakers

def _load_root_env():
    """Pick up BE_PORT/FE_PORT from the repo's .env (real env vars win)."""
    f = Path(__file__).resolve().parent.parent / ".env"
    if f.exists():
        for line in f.read_text().splitlines():
            k, sep, v = line.partition("=")
            if sep and not k.strip().startswith("#"):
                os.environ.setdefault(k.strip(), v.strip())


_load_root_env()
API = os.getenv("MEET_API", f"http://localhost:{os.getenv('BE_PORT', '8000')}")
DASHBOARD = os.getenv("DASHBOARD_URL", f"http://localhost:{os.getenv('FE_PORT', '5173')}")
MODEL = os.getenv("WHISPER_MODEL", "small")  # tiny|base|small|medium|large-v3-turbo
LANG = os.getenv("WHISPER_LANG") or None     # e.g. "en"; None = auto-detect
CHUNK_SEC = int(os.getenv("CHUNK_SEC", "30"))
OUT_DIR = Path(os.getenv("TRANSCRIPT_DIR", Path.home() / "MeetTranscripts"))
RATE = 16000

SOURCES = {
    "You": ["pw-record", "--rate", str(RATE), "--channels", "1", "--format", "s16", "-"],
    "Others": ["pw-record", "-P", "{ stream.capture.sink=true }",
               "--rate", str(RATE), "--channels", "1", "--format", "s16", "-"],
}

_model = None
_model_name = None
_model_lock = threading.Lock()


def get_model(name: str | None = None):
    """Load (and cache) a Whisper model; switching name replaces the cached one."""
    global _model, _model_name
    name = name or MODEL
    with _model_lock:
        if _model is None or _model_name != name:
            from faster_whisper import WhisperModel
            print(f"[transcriber] loading model '{name}' (first run downloads it)…")
            _model, _model_name = WhisperModel(name, device="cpu", compute_type="int8"), name
        return _model


def fetch_settings() -> dict:
    """Settings page values from the backend; env vars / defaults if it's unreachable."""
    cfg = {"model": MODEL, "language": LANG, "chunk_sec": CHUNK_SEC}
    try:
        d = requests.get(f"{API}/settings", timeout=3).json()
        cfg["model"] = d.get("transcriber.model") or cfg["model"]
        if "transcriber.language" in d:
            cfg["language"] = d["transcriber.language"] or None
        cfg["chunk_sec"] = max(5, int(d.get("transcriber.chunk_sec") or cfg["chunk_sec"]))
    except (requests.RequestException, ValueError, TypeError):
        pass
    return cfg


def ts(d: datetime) -> str:
    return d.strftime("%Y-%m-%dT%H:%M:%S")


class Recorder:
    def __init__(self, on_status=lambda s: None):
        self.on_status = on_status
        self.running = False
        self.meeting_id = None
        self.lines: list[tuple] = []   # (time, speaker or voice number, text)
        self._procs: dict[str, subprocess.Popen] = {}
        self._bufs: dict[str, bytearray] = {}
        self._buf_lock = threading.Lock()
        self._jobs: queue.Queue = queue.Queue()
        self._worker = None

    # ---- public ----
    def start(self):
        if self.running:
            return
        self.cfg = fetch_settings()
        threading.Thread(target=get_model, args=(self.cfg["model"],), daemon=True).start()
        print(f"[transcriber] settings: {self.cfg}")
        self.start_at = datetime.now()
        self._chunk_t0 = self.start_at
        self.lines = []
        self._tracker = speakers.Tracker()
        try:
            r = requests.post(f"{API}/meetings", json={
                "title": f"Meeting {self.start_at:%H:%M}", "start": ts(self.start_at), "status": "live"}, timeout=5)
            r.raise_for_status()
            self.meeting_id = r.json()["id"]
        except requests.RequestException as e:
            print(f"[transcriber] backend unreachable ({e}); saving locally only")
            self.meeting_id = None

        self._bufs = {k: bytearray() for k in SOURCES}
        for name, cmd in SOURCES.items():
            p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            self._procs[name] = p
            threading.Thread(target=self._read, args=(name, p), daemon=True).start()

        self.running = True
        self._worker = threading.Thread(target=self._work, daemon=True)
        self._worker.start()
        threading.Thread(target=self._ticker, daemon=True).start()
        self.on_status("recording")
        print(f"[transcriber] recording started (meeting id={self.meeting_id})")

    def stop(self):
        if not self.running:
            return
        self.running = False
        for p in self._procs.values():
            p.terminate()
        self._procs.clear()
        self.end_at = datetime.now()
        self._flush_chunk()            # last partial chunk
        self.on_status("processing")
        self._patch(status="processing", end=ts(self.end_at))
        self._jobs.put(None)           # sentinel → worker finalises
        print("[transcriber] stopped; finishing transcription…")

    def wait(self):
        if self._worker:
            self._worker.join()

    # ---- internals ----
    def _read(self, name, proc):
        while True:
            data = proc.stdout.read(RATE)  # 0.5s of s16 mono
            if not data:
                break
            with self._buf_lock:
                self._bufs[name].extend(data)

    def _ticker(self):
        while self.running:
            time.sleep(1)
            if self.running and datetime.now() - self._chunk_t0 >= timedelta(seconds=self.cfg["chunk_sec"]):
                self._flush_chunk()

    def _flush_chunk(self):
        with self._buf_lock:
            chunk = {k: bytes(v) for k, v in self._bufs.items()}
            for v in self._bufs.values():
                v.clear()
        t0, self._chunk_t0 = self._chunk_t0, datetime.now()
        self._jobs.put((t0, chunk))

    def _work(self):
        model = get_model(self.cfg["model"])
        while (job := self._jobs.get()) is not None:
            t0, chunk = job
            # "You" is the mic, with any sound of the call removed; every voice in the call is a Speaker.
            segs, heard, echo = [], [], False  # heard: (time, word) from the call
            sound = {k: np.frombuffer(raw[: len(raw) // 2 * 2], np.int16).astype(np.float32) / 32768.0
                     for k, raw in chunk.items()}
            try:
                sound["You"], echo = mic_echo.remove(sound["You"], sound["Others"])
            except Exception as e:
                print(f"[transcriber] call sound not removed from the mic: {e}")
            for speaker in ("Others", "You"):
                audio = sound[speaker]
                if len(audio) < RATE // 2:
                    continue
                if np.abs(audio).max() < 0.003:  # silence
                    continue
                remote = speaker == "Others"
                result, _ = model.transcribe(audio, language=self.cfg["language"], vad_filter=True, beam_size=5,
                                             word_timestamps=remote)
                result = [s for s in result if s.text.strip()]
                if remote:
                    heard = [(w.start, w.word) for s in result for w in s.words or []]
                elif echo:
                    result = [s for s in result if not mic_echo.is_copy(s.text, s.start, s.end, heard)]
                turns = self._turns(audio) if remote and result else []
                for s in result:
                    parts = speakers.split(s, turns) if remote else [(s.start, None, s.text.strip())]
                    segs += [(t0 + timedelta(seconds=float(t)), speaker if v is None else v, txt) for t, v, txt in parts]
            if segs:
                self.lines += sorted(segs, key=lambda s: s[0])
                text = self._text()
                print("\n".join(text.split("\n")[-len(segs):]))
                self._patch(transcript=text)
        self._finish()

    def _turns(self, audio):
        try:
            return self._tracker.turns(audio)
        except Exception as e:  # keep the transcript, just without separate speakers
            print(f"[transcriber] speakers could not be told apart: {e}")
            return []

    def _text(self) -> str:
        """Earlier lines are relabelled too, as voices become clearer."""
        names = self._tracker.labels()
        out, last = [], "Speaker 1"
        for t, who, txt in self.lines:
            if who != "You":  # a call voice that could not be analysed counts as whoever spoke last
                last = who = names[who] if isinstance(who, int) else last
            out.append(f"[{t:%H:%M:%S}] {who}: {txt}")
        return "\n".join(out)

    def _finish(self):
        text = self._text()
        self._tracker = speakers.Tracker()  # forget the voiceprints
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        path = OUT_DIR / f"meeting_{self.start_at:%Y-%m-%d_%H%M}.txt"
        path.write_text(text or "(no speech detected)")
        self._patch(transcript=text, status="done", end=ts(self.end_at))
        self.on_status("idle")
        print(f"[transcriber] done → {path}")

    def _patch(self, **body):
        if self.meeting_id is None:
            return
        try:
            requests.patch(f"{API}/meetings/{self.meeting_id}", json=body, timeout=5)
        except requests.RequestException as e:
            print(f"[transcriber] patch failed: {e}")


if __name__ == "__main__":
    rec = Recorder()
    threading.Thread(target=lambda: get_model(fetch_settings()["model"]), daemon=True).start()  # warm up
    rec.start()
    print("Press Ctrl+C to stop.")
    try:
        signal.pause()
    except KeyboardInterrupt:
        pass
    rec.stop()
    rec.wait()

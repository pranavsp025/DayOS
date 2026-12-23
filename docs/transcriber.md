# Transcriber

Ubuntu top-bar app that records **any** call (Google Meet, Slack, Zoom, Teams, or any app or browser tab), transcribes it **locally** with Whisper, and sends it live to the [backend](backend.md) as a `Meeting`, which shows up on the [frontend](frontend.md) calendar.

## Stack

| Area | Tool | Version / notes |
|---|---|---|
| Audio capture | PipeWire `pw-record` | PipeWire 1.0; raw s16 mono 16 kHz to stdout |
| Speech-to-text | **faster-whisper** (Whisper on CTranslate2) | 1.2.1 / ctranslate2 4.9; CPU, `int8` |
| Speaker detection | **sherpa-onnx** | CPU; matches voices across chunks |
| Silence filtering | Silero VAD (built into faster-whisper, `vad_filter=True`) | plus a simple peak-level check |
| Audio arrays | NumPy | 2.5 |
| HTTP | requests | 2.31 |
| Tray icon | Ayatana AppIndicator 3 + GTK 3 through PyGObject | system packages |
| Runtime | Python 3.12 venv with `--system-site-packages` (needed to import `gi`) | — |

Files: [`recorder.py`](../transcriber/recorder.py) (capture, transcription and API sync; also a CLI), [`tray.py`](../transcriber/tray.py) (top-bar icon), [`meet-transcriber.desktop`](../transcriber/meet-transcriber.desktop) (launcher and autostart).

## Setup

```bash
cd transcriber
python3 -m venv --system-site-packages .venv && .venv/bin/pip install -r requirements.txt
sudo apt install gir1.2-ayatanaappindicator3-0.1        # one-time, for the tray icon

.venv/bin/python tray.py        # top-bar icon
.venv/bin/python recorder.py    # or CLI: records until Ctrl+C
```
`./start.sh` at the repo root starts it together with the backend and frontend (skip it with `--no-tray`).
To start it at login: `cp transcriber/meet-transcriber.desktop ~/.config/autostart/`. The `Exec=` line assumes the repo is at `~/test-proj/DayOS`.

The **Whisper model downloads on first use** to `~/.cache/huggingface/` (`small` ≈ 480 MB).

## Configuration (environment variables)

| Var | Default | Meaning |
|---|---|---|
| `WHISPER_MODEL` | `small` | `tiny` · `base` · `small` · `medium` · `large-v3-turbo` (best quality; may fall behind live calls on CPU) |
| `WHISPER_LANG` | auto-detect | e.g. `en`; setting it is faster and more accurate |
| `CHUNK_SEC` | `30` | How often audio is transcribed and sent |
| `MEET_API` | `http://localhost:8000` | Backend URL |
| `TRANSCRIPT_DIR` | `~/MeetTranscripts` | Local `.txt` copies |

## How it works

```
Tray "Start recording"
  └─ POST /meetings {title:"Meeting HH:MM", start, status:"live"}
  └─ pw-record (default mic)              → "You"     ┐ two separate streams,
     pw-record (default output monitor,   → "Others"  ┘ buffered in memory
       stream.capture.sink=true)
  every CHUNK_SEC:
     each stream → silence check → faster-whisper (VAD) → timestamped segments
     "Others" → who is speaking (Speaker 1, 2, …)
     merge by time → "[14:02:10] Speaker 1: …"
     PATCH /meetings/{id} {transcript: <full text so far>}
Tray "Stop recording"
  └─ stop capture → transcribe last partial chunk
  └─ PATCH {status:"processing", end}  →  … → PATCH {transcript, status:"done", end}
  └─ save ~/MeetTranscripts/meeting_YYYY-MM-DD_HHMM.txt
```

- **Speaker labels**: your mic is always **You**. Voices in the system audio are told apart on this computer by [`speakers.py`](../transcriber/speakers.py) (sherpa-onnx: pyannote segmentation + WeSpeaker voiceprints) and labelled **Speaker 1**, **Speaker 2**…, consistently across the meeting. Labels can change while recording as voices become clearer; a very short remark goes to the most similar speaker. Rename or merge speakers in the meeting editor.
- **No audio is kept**: each chunk is dropped once processed, and the voiceprints are dropped when the meeting ends. Models (33 MB) live in `transcriber/models/` and download if missing.
- Transcription runs in **one worker thread** with a queue, so capture never blocks. The model loads in the background at tray start.
- **Tray states**: idle 🎤 · recording ● REC · processing … (Start is disabled while processing). Menu: Start/Stop recording, Open dashboard (`http://localhost:5173`), Quit (finishes the current recording first).
- The dashboard shows the meeting live (pulsing), polls every 5s, and lets you rename it or edit the transcript afterwards. Edits keep the original; see [backend.md](backend.md#transcript-versions).

## Why faster-whisper

Open source (MIT), the best accuracy among local options, about 4× faster than the original Whisper, no PyTorch needed, and good CPU performance with `int8`. Alternatives considered:

| Option | Why not (for now) |
|---|---|
| WhisperX | Adds word timestamps and real speaker diarization, but needs PyTorch, pyannote and a Hugging Face token; worth adding as an after-call pass |
| whisper.cpp | Similar speed and accuracy; faster-whisper is simpler to use from Python |
| Vosk | Real-time streaming, but clearly lower accuracy |
| Gemini / cloud APIs | Better with accents and mixed languages, but meeting audio leaves the machine and costs money; a good option for an after-call summary of the transcript text |

## Known limitations

- **Manual Start/Stop**: calls aren't detected yet. Planned: watch PipeWire for call apps opening a mic stream.
- **The backend must be running when you press Start**. If it isn't, the transcript is only saved locally and isn't sent later. Planned: a local queue in `pending/` that retries every 60s.
- Generic titles (`Meeting HH:MM`) until Google Calendar sync is added (iCal feed or the Calendar API).
- Without headphones, the mic also picks up the call. [`mic_echo.py`](../transcriber/mic_echo.py) removes that sound from the mic before transcribing and drops any **You** line that only repeats the call. Headphones still give the cleanest result.
- Chunk boundaries every 30s can occasionally split a word.
- If the process is killed mid-recording, the meeting stays `processing` with the transcript sent so far.
- **Recording consent**: depending on company policy and local law, you may need participants' consent. The tray shows ● REC while recording.

"""Take the call's own sound out of the microphone.

When a call plays on loudspeakers the mic hears it too, and other people's words would show up as "You".
We know exactly what was played, so we find it in the mic signal and remove it. With headphones nothing
is found and the mic is left as it is."""
from difflib import SequenceMatcher

import numpy as np

RATE = 16000
N, HOP = 512, 128
TAPS = 24            # how much room echo to model: 24 × 8 ms
MAX_DELAY = RATE     # look for the call up to 1 s earlier or later in the mic
CLEAR_PEAK = 12      # how far the match must stand out from chance
_WIN = np.hanning(N + 1)[:-1].astype(np.float32)


def _stft(x):
    x = np.pad(x, (N, N + -len(x) % HOP))
    return np.fft.rfft(np.lib.stride_tricks.sliding_window_view(x, N)[::HOP] * _WIN, axis=1).astype(np.complex64)


def _istft(X, size):
    frames = np.fft.irfft(X, N, axis=1) * _WIN
    out, norm = np.zeros(N + HOP * len(X)), np.zeros(N + HOP * len(X))
    for i, f in enumerate(frames):
        out[i * HOP:i * HOP + N] += f
        norm[i * HOP:i * HOP + N] += _WIN ** 2
    return (out / np.maximum(norm, 1e-3))[N:N + size].astype(np.float32)


def _delay(mic, call):
    """Samples by which the call arrives late in the mic, or None if it cannot be heard there."""
    n = 1 << int(np.ceil(np.log2(len(mic) + len(call))))
    M, C = np.fft.rfft(mic, n), np.fft.rfft(call, n)
    f = np.fft.rfftfreq(n, 1 / RATE)
    cross = M * np.conj(C) * ((f > 200) & (f < 4000))
    c = np.fft.irfft(cross / (np.abs(cross) + 1e-9), n)
    c = np.concatenate([c[-MAX_DELAY:], c[:MAX_DELAY]])
    c = np.abs(c)
    at = int(c.argmax())
    return at - MAX_DELAY if c[at] > CLEAR_PEAK * np.sqrt(np.mean(c ** 2)) else None


def remove(mic, call):
    """→ (mic without the call's sound, whether the call was heard in it)"""
    size = min(len(mic), len(call))
    if size < RATE or np.abs(call).max() < 0.003:
        return mic, False
    late = _delay(mic[:size], call[:size])
    if late is None:
        return mic, False
    ref = np.zeros(len(mic), np.float32)     # the call, moved to where the mic heard it (32 ms early for safety)
    shift = late - 4 * HOP
    src = call[max(0, -shift):][:len(mic) - max(0, shift)]
    ref[max(0, shift):max(0, shift) + len(src)] = src

    M, R = _stft(mic), _stft(ref)
    past = np.stack([np.pad(R, ((k, 0), (0, 0)))[:len(R)] for k in range(TAPS)], axis=2).transpose(1, 0, 2)
    guess = np.zeros_like(M)
    weight = np.ones(M.shape, np.float32)
    for _ in range(2):  # second pass: count moments where you were talking less
        A = past * weight.T[:, :, None]
        G = A.conj().transpose(0, 2, 1) @ past
        G += np.eye(TAPS) * (np.trace(G, axis1=1, axis2=2).real[:, None, None] / TAPS * 1e-3 + 1e-6)
        h = np.linalg.solve(G, A.conj().transpose(0, 2, 1) @ M.T[:, :, None])
        guess = (past @ h)[:, :, 0].T
        left = np.abs(M - guess) ** 2
        weight = 1 / (left + left.mean(0) * 0.1 + 1e-6)
    rest = M - guess

    smooth = lambda p: np.apply_along_axis(np.convolve, 0, p, np.ones(5) / 5, "same")
    pr, pg = smooth(np.abs(rest) ** 2), smooth(np.abs(guess) ** 2)
    clean = rest * np.sqrt(np.maximum(1 - 0.5 * pg / (pr + 1e-9), 0.003))
    # Silence stretches (about 0.2 s) where nearly everything the mic heard was the call.
    wide = lambda X: np.convolve((np.abs(X[:, 6:128]) ** 2).sum(1), np.ones(25) / 25, "same")
    clean[wide(clean) < 0.06 * wide(M)] = 0
    return _istft(clean, len(mic)), True


def _words(text):
    return "".join(c if c.isalnum() else " " for c in text.lower().replace("'", "")).split()


def is_copy(text, start, end, heard):
    """Last check, only used when the call was heard in the mic: does this mic line just repeat it?
    heard: [(time, word)] from the call."""
    mine = _words(text)
    theirs = [w for t, word in heard if start - 2 <= t <= end + 2 for w in _words(word)]
    same = sum(b.size for b in SequenceMatcher(None, mine, theirs, autojunk=False).get_matching_blocks())
    return bool(mine) and same >= 0.6 * len(mine)

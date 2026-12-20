"""Local Mandarin text-to-speech server (Qwen3-TTS via mlx-audio). Runs only on this Mac.

GET /voices                      -> {"voices": [...], "default": "..."}
GET /tts?text=你好&voice=vivian&slow=1  -> audio/wav (cached in tts-cache/)
"""
import hashlib
import io
import json
import os
import sys
import threading
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import numpy as np
from mlx_audio.tts.utils import load_model

ROOT = Path(__file__).resolve().parent
MODEL_DIR = ROOT / "models" / "qwen3-tts-1.7b-customvoice-8bit"
CACHE = ROOT / "tts-cache"
CACHE.mkdir(exist_ok=True)
PORT = int(os.environ.get("TTS_PORT", 8179))
DEFAULT_VOICE = "vivian"
SLOW_INSTRUCT = "用很慢、很清楚的语速朗读，像老师教初学者一样。"
NORMAL_INSTRUCT = "用自然、清楚的普通话朗读。"

print("Loading Qwen3-TTS…", flush=True)
model = load_model(str(MODEL_DIR))
lock = threading.Lock()
try:
    VOICES = sorted(v.lower() for v in model.get_supported_speakers())
except Exception:
    VOICES = [DEFAULT_VOICE]
print("Voices:", ", ".join(VOICES), flush=True)


def to_wav(samples: np.ndarray, rate: int) -> bytes:
    pcm = (np.clip(samples, -1, 1) * 32767).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm.tobytes())
    return buf.getvalue()


def synth(text: str, voice: str, slow: bool) -> bytes:
    key = hashlib.sha1(f"{voice}|{slow}|{text}".encode()).hexdigest()
    path = CACHE / f"{key}.wav"
    if path.exists():
        return path.read_bytes()
    with lock:
        results = list(model.generate_custom_voice(
            text=text, speaker=voice, language="chinese",
            instruct=SLOW_INSTRUCT if slow else NORMAL_INSTRUCT,
        ))
    audio = np.concatenate([np.array(r.audio, dtype=np.float32).reshape(-1) for r in results])
    rate = getattr(results[0], "sample_rate", None) or getattr(model, "sample_rate", 24000)
    data = to_wav(audio, int(rate))
    path.write_bytes(data)
    return data


class Handler(BaseHTTPRequestHandler):
    def _send(self, code, body, ctype):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "max-age=86400")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path == "/voices":
            return self._send(200, json.dumps({"voices": VOICES, "default": DEFAULT_VOICE}).encode(), "application/json")
        if u.path == "/tts":
            text = (q.get("text") or [""])[0].strip()[:300]
            voice = (q.get("voice") or [DEFAULT_VOICE])[0].lower()
            if voice not in VOICES:
                voice = DEFAULT_VOICE
            slow = (q.get("slow") or ["0"])[0] == "1"
            if not text:
                return self._send(400, b"missing text", "text/plain")
            try:
                return self._send(200, synth(text, voice, slow), "audio/wav")
            except Exception as e:
                print("TTS error:", e, file=sys.stderr, flush=True)
                return self._send(500, str(e).encode(), "text/plain")
        self._send(404, b"not found", "text/plain")

    def log_message(self, fmt, *args):
        pass


if __name__ == "__main__":
    print(f"Qwen3-TTS ready on http://127.0.0.1:{PORT}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()

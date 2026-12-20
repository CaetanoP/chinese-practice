#!/bin/zsh
# Starts local Whisper (listening), Qwen3-TTS (speaking) and Qwen3-4B (translating), then opens the practice page.
# Everything runs on this Mac. Ctrl+C stops all of them.
cd "$(dirname "$0")"
PORT=8178
MODEL=models/ggml-large-v3-turbo.bin

if [[ ! -f $MODEL ]]; then
  echo "Models missing. Run the one-time setup first:"
  echo "  ./setup.sh          (everything, ~7 GB)"
  echo "  ./setup.sh --lite   (speech recognition only, ~1.6 GB)"
  exit 1
fi

# Qwen3-TTS voice server (optional: the page falls back to Mac voices without it)
if [[ -x .venv/bin/python && -d models/qwen3-tts-1.7b-customvoice-8bit ]]; then
  .venv/bin/python tts_server.py &
  TTS_PID=$!
else
  echo "Qwen3-TTS not installed; using Mac voices. (./setup.sh adds it)"
fi

# Qwen3-4B translator for live captions (optional: captions work without it)
LLM=models/Qwen3-4B-Q4_K_M.gguf
if [[ -f $LLM ]]; then
  llama-server -m "$LLM" --host 127.0.0.1 --port 8180 -c 4096 -ngl 99 \
    --chat-template-kwargs '{"enable_thinking":false}' \
    --cors-origins "http://127.0.0.1:$PORT" --log-disable >/dev/null 2>&1 &
  LLM_PID=$!
else
  echo "Translator model missing; live captions won't be translated. (./setup.sh adds it)"
fi
trap "kill $TTS_PID $LLM_PID 2>/dev/null" EXIT

(sleep 3 && open -a Safari "http://127.0.0.1:$PORT") &
whisper-server -m "$MODEL" -l zh --host 127.0.0.1 --port $PORT --public public \
  --prompt "以下是普通话的句子。"

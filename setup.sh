#!/bin/zsh
# One-time setup: installs the tools and downloads the models (they're too big for git).
# Safe to run again: anything already installed or downloaded is skipped.
#
#   ./setup.sh          everything: speech recognition + AI voice + caption translator (~7 GB)
#   ./setup.sh --lite   speech recognition only (~1.6 GB); the app uses Mac voices
#
# Pick parts with: --no-voice (skip Qwen3-TTS) · --no-translator (skip Qwen3-4B)
set -e
cd "$(dirname "$0")"

VOICE=1 TRANSLATOR=1
for arg in "$@"; do
  case $arg in
    --lite) VOICE=0 TRANSLATOR=0 ;;
    --no-voice) VOICE=0 ;;
    --no-translator) TRANSLATOR=0 ;;
    -h|--help) sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $arg (try --help)"; exit 1 ;;
  esac
done

bold() { print -P "\n%B==> $1%b"; }
need_brew() { # install a Homebrew formula if its command is missing
  command -v "$1" >/dev/null || { bold "Installing $2"; brew install "$2"; }
}
download() { # url, destination: resumable, skipped when the file is already there
  if [[ -f $2 ]]; then echo "✓ $2 already downloaded"; return; fi
  bold "Downloading $(basename "$2")"
  curl -L --fail -C - -o "$2.part" "$1" && mv "$2.part" "$2"
}

[[ $(uname -s) == Darwin && $(uname -m) == arm64 ]] || { echo "This app needs a Mac with Apple Silicon."; exit 1; }
command -v brew >/dev/null || { echo "Homebrew is required: https://brew.sh"; exit 1; }
mkdir -p models

# 1. Speech recognition (required): whisper.cpp + large-v3-turbo
need_brew whisper-server whisper-cpp
download https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin models/ggml-large-v3-turbo.bin

# 2. AI teacher voice (optional): Qwen3-TTS on mlx-audio
if (( VOICE )); then
  need_brew uv uv
  if [[ ! -x .venv/bin/python ]]; then bold "Creating Python environment"; uv venv --python 3.12 .venv; fi
  if ! .venv/bin/python -c "import mlx_audio, huggingface_hub" 2>/dev/null; then
    bold "Installing mlx-audio"
    uv pip install --python .venv/bin/python mlx-audio "huggingface_hub[cli]"
  fi
  TTS_DIR=models/qwen3-tts-1.7b-customvoice-8bit
  if [[ -f $TTS_DIR/config.json ]]; then echo "✓ $TTS_DIR already downloaded"
  else bold "Downloading Qwen3-TTS (about 3 GB)"; .venv/bin/hf download mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit --local-dir $TTS_DIR
  fi
fi

# 3. Live caption translator (optional): Qwen3-4B on llama.cpp
if (( TRANSLATOR )); then
  need_brew llama-server llama.cpp
  download https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf models/Qwen3-4B-Q4_K_M.gguf
fi

bold "All set! Start the app with: ./start.sh"

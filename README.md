# 中 Chinese practice

**A Mandarin speaking and typing coach that runs entirely on your Mac.**
Say a phrase and get every syllable and tone checked. Chat out loud with a virtual teacher, play
typing puzzles, collect characters, and caption real conversations. Speech recognition, the
teacher's voice and the translator all run locally, so nothing goes to the internet.

![Home screen](docs/home.jpg)

<table>
  <tr>
    <td><img src="docs/practice.jpg" alt="Practice: tone-colored pinyin over each character, Listen and Record"></td>
    <td><img src="docs/keyboard.jpg" alt="Chinese keyboard puzzle: type pinyin, pick the right character"></td>
  </tr>
  <tr>
    <td align="center"><b>Practice</b>: tone-colored pinyin, listen, record, get scored</td>
    <td align="center"><b>Chinese keyboard</b>: type pinyin, avoid the same-sound traps</td>
  </tr>
</table>

## Quick start

Needs a Mac with Apple Silicon and [Homebrew](https://brew.sh).

```bash
git clone https://github.com/CaetanoP/chinese-practice.git
cd chinese-practice
./setup.sh      # one time: installs the tools and downloads the models
./start.sh      # opens the app in Safari
```

The models are too big for git, so `setup.sh` downloads them from Hugging Face. It skips
anything you already have, and you can run it again to resume an interrupted download.

| Command | Downloads | You get |
| --- | --- | --- |
| `./setup.sh` | ~7 GB | Everything: speech recognition, the AI teacher voice and the live caption translator |
| `./setup.sh --lite` | ~1.6 GB | Speech recognition only; the app speaks with the Mac's built-in voices |
| `./setup.sh --no-voice` / `--no-translator` | | Leave out one of the optional parts |

Press <kbd>Ctrl</kbd>+<kbd>C</kbd> in the terminal to stop the app.

## Features

| Mode | What you do |
| --- | --- |
| 🎙️ **Practice** | Pick a topic, press **Listen**, then **Record** (or hold <kbd>Space</kbd>). Whisper writes down what it heard and colors each syllable: green = right sound and tone, yellow = right sound but a different tone, red = not heard. Up to 3 stars per phrase. |
| 💬 **Dialogue** | The teacher asks out loud and you answer. Only an exact answer passes: the same syllables and tones, nothing missing or extra. Hints are available. |
| 🎭 **Role-play** | Answer questions about yourself. Every round brings new questions in a new order, and the teacher sometimes guesses wrong on purpose (你姓陈吗？ → 我不姓陈，我姓 …). |
| 🧩 **Puzzle** | Three games, each with a play-style picker:<br>• **Sentence builder**: tap shuffled characters into order (*against the clock* or *no clock*)<br>• **Pinyin speller**: see the characters and type the pinyin with tone numbers (`ni3hao3`)<br>• **Chinese keyboard**: see the English and type it like a real pinyin keyboard, picking the right character from the candidates<br>Typing styles: ⏱ *Time attack*, ♥ *3 hearts* (no clock, 3 mistakes and you're out) or 🍵 *Zen* (10 sentences, no pressure). |
| 📖 **Collection** | Every character you can be asked, numbered. Say one right to catch it, then level it up to Silver and Gold. You get per-character accuracy and tone stats, and can sync with **Anki** (via AnkiConnect, read-only). |
| 🎬 **Live captions** | Transcribes the mic every few seconds in characters and pinyin, word-by-word meanings and a full English translation. Use headphones during a call. |
| ⚙️ **Settings** | One teacher's voice for every exercise (AI or Mac voices, with ▶ previews), speaking speed and sound effects. |

You also get XP, levels (新手 → 大师), a daily goal and streak, combos and confetti. Progress is saved in the browser.

> Whisper guesses the most likely words, so the score tells you whether a listener would
> understand you. It's not a strict tone judge.

## How it works

```
Safari ── http://127.0.0.1:8178 ──► whisper-server   speech → text (whisper.cpp, large-v3-turbo)
   │                                serves public/
   ├──── http://127.0.0.1:8179 ──► tts_server.py     text → speech (Qwen3-TTS via mlx-audio)
   └──── http://127.0.0.1:8180 ──► llama-server      captions → English (Qwen3-4B)
```

| Model | Size | Used for |
| --- | --- | --- |
| [whisper large-v3-turbo](https://huggingface.co/ggerganov/whisper.cpp) | 1.6 GB | Hearing you (required) |
| [Qwen3-TTS 1.7B CustomVoice](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit) | 3 GB | The teacher's voice: Vivian, Serena, Uncle Fu, Dylan (optional) |
| [Qwen3-4B](https://huggingface.co/Qwen/Qwen3-4B-GGUF) | 2.5 GB | Translating live captions (optional) |

The page is plain HTML, CSS and JavaScript with no build step. Pinyin comes from
[pinyin-pro](https://github.com/zh-lx/pinyin-pro) (MIT, vendored in `public/vendor/`).
Without the optional models the page uses the Mac's Mandarin voices, and captions aren't
translated. For better Mac voices, go to System Settings → Accessibility → Spoken Content →
System voice → Manage Voices → Chinese (Mandarin), and pick a Premium or Enhanced voice.

## Make it yours

Everything you practice lives in [`public/phrases.js`](public/phrases.js). Write in simplified
characters; the pinyin is generated for you.

- `PHRASES`: practice phrases, grouped into topics. They feed Practice, the puzzles and the Collection.
- `NOTES`: questions and answers shown at the top of a topic.
- `DIALOGUE`: the teacher's questions and the accepted answers.
- `ROLEPLAY`: who you are (nationality) and the wrong guesses the teacher can make.

The phrases use a placeholder name (Lucas Silva). To practice with your own, create
`public/me.js`. It's git-ignored, so your name never ends up in the repo:

```js
window.ME_NAME = { surname: "Li", given: "Ming" };
```

New characters automatically show up in the Chinese keyboard's candidates. To add more
same-sound distractors, extend `HOMOPHONES` in [`public/app.js`](public/app.js).

## Project layout

```
public/          the web app (index.html, app.js, style.css, phrases.js)
setup.sh         one-time install + model downloads
start.sh         starts everything and opens the app
tts_server.py    local Qwen3-TTS voice server
docs/            screenshots
models/          downloaded models (not in git)
```

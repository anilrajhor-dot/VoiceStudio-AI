# VoiceStudio AI — version 2.5.0

**Create Voices • Podcasts • Audiobooks • Dubbing • Music**

VoiceStudio AI is a browser-based audio workspace. It runs entirely on the user's device (HTML5 / CSS3 / plain JavaScript, no build step), works offline as an installable app, and can later be connected to real AI providers through a backend, without changing the interface.

App developed by Anil Sharma, Former General Manager, Central Bank of India.

---

## 1. Files (all in the repository root — no folders)

| File | What it does |
|---|---|
| `index.html` | The page: every studio, settings and help |
| `style.css`, `responsive.css` | Look and phone layout |
| `app.js` | Starts the app and wires every studio |
| `ui.js` | Navigation, messages, project and voice cards |
| `speech.js` | **New in 2.0.0** — free "Listen" engine using the device's own voices (24 languages) |
| `audio.js` | Players, waveform, recording helpers and all Audio Editor operations |
| `music-engine.js` | **New in 2.0.0** — offline rule-based composer for backing tracks |
| `docreader.js` | **New in 2.0.0** — reads Word (.docx) and ePub files on the device |
| `backup.js` | **New in 2.0.0** — backup and restore of all projects, voices and audio |
| `offline-voice.js` | **New in 2.2.0** — on-device voices that save a whole book or each chapter as MP3/WAV files |
| `offline-voice-worker.js` | **New in 2.2.0** — runs the on-device voice in the background |
| `storage.js`, `projects.js`, `settings.js` | Saving data on the device, projects and voices, settings |
| `recorder.js` | Microphone recording |
| `api-client.js` and `*-service.js` | One file per AI capability; DEMO MODE or a connected backend |
| `service-worker.js`, `manifest.json` | Offline use and "Add to Home Screen" |
| `icon.svg`, `icon-180.png`, `icon-192.png`, `icon-512.png` | App icons (PNG icons are needed by iPhone and Android) |
| `CHANGELOG.md` | What changed in each version |

## 2. Deploying to GitHub Pages

1. Upload all the files above to the root of the repository (replace the old ones with the same names).
2. Settings → Pages → deploy from the main branch, root folder.
3. Open the site once with internet; after that it also opens offline.

When you change any file later, raise the version number in `service-worker.js` (`VERSION`) and in the `?v=` numbers in `index.html`, so phones fetch the new files.

## 3. What works free, on the device, with no API key

- **9 built-in voices** (male, female, narrator, news, teacher, friendly, professional, child, character) that choose a matching male or female voice installed on the phone — preview them all in Voice Studio.
- **🔊 Listen** everywhere (Text to Speech, Podcast, Audiobook, Dubbing, Character Voices, My Projects) with the device's own voices — 24 languages if the voice is installed on the phone, chosen per language and remembered. Long texts are read sentence by sentence with Pause / Resume / Skip / Stop on a shared bar.
- **DEMO MODE results are real**: "Generate" saves a project that plays with the device voice (marked "Device voice"). Download gives the script as a .txt, because device voices cannot be saved as audio files by browsers.
- **Audio Editor**: import or record; selection with Cut, Keep, Play selection; Split at playhead (saves two projects); Merge another file; Trim silence; Fade in/out; Normalize; basic noise reduction; background music mixing; Undo/Redo (20 steps); WAV export at 44.1 / 48 / 96 kHz.
- **Music Studio**: a real instrumental backing track composed on the device from genre, mood, tempo and duration (10–180 s), with New Variation and WAV download. Rule-based, not AI, no vocals.
- **Audiobook Studio**: reads TXT, text-based PDF (pdf.js, downloaded once), Word .docx and ePub; smart chapter detection; continuous reading with Resume; the manuscript is kept on the device while working.
- **💾 Save as audio file** (new in 2.2.0): saves the whole book as one MP3/WAV file, or each chapter as its own numbered file, with natural on-device voices (Indian English and Hindi, female and male, also American and British English, plus 9 more languages). Each voice is a one-time download of about 63 MB, plus about 30 MB once for the voice engine; then it works offline.
- **Voice Cloning (demo)**: records or uploads a consented sample and keeps it as the voice profile's preview.
- **Backup & Restore** of everything as one .json file.
- Installable app, offline use, light/dark theme.

## 4. What needs an AI provider (backend)

AI speech in every language and studio (on-device audio files cover the Audiobook Studio in 11 languages), real voice cloning, automatic transcription and translation for dubbing, AI-written outlines, scripts and lyrics, AI songs with vocals.

This app never puts secret API keys in client-side code. Put provider keys on your own backend, then set **Settings → API Configuration → API_BASE_URL** and untick DEMO MODE. The app sends `POST` JSON requests to these paths on that address:

| Path | Request (JSON) | Expected answer (JSON) |
|---|---|---|
| `/tts` | text, language, voiceId, speed, pitch, volume, emotion, pauseMs | `{ audioUrl, durationSec }` |
| `/clone` | name, description, language | `{ voiceId, name, previewUrl }` |
| `/voice` | name, description, age, gender, emotion, language | `{ voiceId, name, audioUrl, durationSec }` |
| `/transcribe` | fileName, language | `{ text, detectedLanguage }` |
| `/translate` | text, targetLanguage | `{ translatedText }` |
| `/dubbing` | translatedText, targetVoiceId, targetLanguage | `{ audioUrl, durationSec }` |
| `/podcast/outline`, `/podcast/script` | title, topic, description, speakers, audience, style, tone | `{ outline }` / `{ script }` |
| `/podcast/audio` | the same plus script | `{ audioUrl, durationSec }` |
| `/audiobook/chapter`, `/audiobook/combine` | chapter text / chapter list, narrator | `{ audioUrl, durationSec }` |
| `/music`, `/music/lyrics` | description, genre, mood, tempo, duration, vocal / topic, structure | `{ audioUrl, durationSec, licenseNote }` / `{ lyrics }` |

## 5. Data and privacy

Projects, voices, settings and audio are stored only in this browser (localStorage for small records, IndexedDB for audio and long texts). Nothing is uploaded unless a backend is connected. All of Anil Sharma's apps on `anilrajhor-dot.github.io` share one browser storage area; VoiceStudio only uses keys that start with `vs_` and its own IndexedDB databases (`voicestudio_ai` for your work, `voicestudio_voices` for downloaded on-device voices), and the storage meter counts only VoiceStudio's own data.

## 6. Safety & responsible use

- Voice cloning requires an explicit consent tick before any clone request is sent.
- Character voices are for fictional use; the app is not designed to imitate a real, identifiable person without authorization.
- Generated music is never labelled royalty-free or commercially cleared; a connected provider's own license applies.
- No fake success states: results are either real (device voice, on-device audio) or come from a connected provider.

## 7. Browser support

Tested in Chromium (desktop and a 390-pixel phone-sized window). Word/ePub reading needs Chrome/Edge 80+, Safari 16.4+ (iPhone iOS 16.4+) or Firefox 113+. Which languages "Listen" can speak depends on the voices installed on each phone (Settings → App → Check available voices).

## 8. Open-source parts used by "Save as audio file"

Loaded from public CDNs the first time, then kept on the device:

| Part | Licence | Used for |
|---|---|---|
| ONNX Runtime Web 1.18.0 (cdn.jsdelivr.net, cdnjs as backup) | MIT | runs the voice model |
| piper-phonemize 1.0.0 (@diffusionstudio/piper-wasm, with espeak-ng data) | GPL-3.0 | turns text into speech sounds (English, Hindi and other languages) |
| lamejs 1.2.1 | LGPL-3.0 | MP3 encoding |
| Piper voices (huggingface.co/rhasspy/piper-voices) | each voice has its own model card and licence | the voices themselves |

Check each voice's model card before selling audio made with it.


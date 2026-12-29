# VoiceStudio AI — Changelog

## 2.5.0 — 29 December 2026

### Added
- **Developer credit and version on every screen.**
- **New-version highlight**: a bar with "Update now" when a newer version is on the server, and "Updated to version …" the first time you open it after an update.

## 2.4.0 — 29 December 2026

### Fixed
- **"Save as audio file" stopped with "Aborted()"** on a long book. The voice engine is now restarted automatically and carries on from the same sentence; a sentence that still fails is read in two halves. It also uses less memory.
- **Audiobook page wider than the iPhone screen**: cards and buttons now stay inside it, and chapter buttons sit below the chapter title.

## 2.3.0 — 29 December 2026

### Added
- **Audiobook → Save as audio file: Indian English voices**, female (Priyamvada) and male (Pratham, Rohan). The open-source voice library has no Indian English voice, so these are its Hindi (Indian) voices reading English with Indian sounds. Listen to a short sample before saving a whole book. A voice already downloaded for Hindi is not downloaded again.

## 2.2.1 — 29 December 2026

### Fixed
- **Numbers and short forms were broken apart** by Listen and by saved audio files: "Rs. 3.5 lakh" was read as three separate sentences.
- **Installing or updating the app deleted the offline copies of other apps** on the same github.io address. Only VoiceStudio's own old copies are removed now.
- Opening another file of the site could replace the saved offline page with that file.
- **Cancel did not stop** "Save as audio file" while the voice engine was still downloading.
- Splitting, clearing or loading a new book while audio was being saved is now refused, so the save is not disturbed.
- **Character Voices** matched parts of words ("speaking" gave a male voice, "golden" sounded old, "Young Adult" sounded like a child). The Gender box now comes first.
- A save on a full device could wait for ever; it now reports failure to the app.

### Added
- The two missing app icons, `icon-192.png` and `icon-512.png`.

## 2.2.0 — 29 December 2026

### Added
- **Audiobook Studio → 💾 Save as audio file.** Makes real MP3 or WAV files with a natural voice that runs inside the app on the phone or computer — no AI account, no server, no cost.
  - **Save whole book (one file):** every chapter in order, in one file.
  - **Save each chapter (separate files):** one file per chapter, numbered 01, 02, 03 … so they stay in order in any player.
  - **💾 Audio file** on each chapter saves just that chapter.
  - Voices: English (female and male, American and British), Hindi (female Priyamvada, male Pratham and Rohan), and one or two voices each for Nepali, French, German, Spanish, Italian, Portuguese, Russian, Arabic and Chinese.
  - Each voice is a one-time download (about 63 MB) plus a one-time voice engine (about 30 MB, shared by all voices). After that it works offline.
  - MP3 is about 22 MB per hour of audio; WAV is about 160 MB per hour.
  - Progress bar with time left, and Cancel. Finished chapters are kept, so saving again carries on where it stopped. The screen is kept awake while saving (where the phone allows it).
  - Option to keep the audio in My Projects as well.
- **Settings → Backup & Restore → On-device voices:** shows how much space the downloaded voices use, with "Remove all downloaded voices".
- Help updated for the new feature.

### New files
- `offline-voice.js` — voice downloads, MP3/WAV files, joining chapters into one book.
- `offline-voice-worker.js` — runs the voice in the background so the screen stays responsive.

### Notes
- The voices are the open-source Piper voices (huggingface.co/rhasspy/piper-voices). The engine uses ONNX Runtime Web (MIT), piper-phonemize / espeak-ng (GPL-3) and lamejs (LGPL-3), loaded from public CDNs the first time.
- Downloaded voices are kept in the app's own on-device database, not in the backup file.

## 2.1.0 — 29 December 2026

### Fixed
- **Male, female and other voices did not change the free voice.** Choosing Arjun (male), Meera (female), Rhea (narrator), Vikram (news), Sunita (teacher), Kabir (friendly), Alia (professional), Chintu (child) or Draco (character), or tapping a voice-category chip, only mattered with a paid provider; Listen always used the same device voice. Each built-in voice now picks a male or female voice installed on the phone for that language and its own speaking style (speed and pitch). If the phone has no male (or female) voice for a language, the app uses the voice it has with a lower (or higher) pitch and says so on screen.
- The Voice list and the category chips in Text to Speech are now one choice and stay in step.
- Podcast hosts now default to a male and a female voice (HOST 1 Arjun, HOST 2 Meera, HOST 3 Vikram, HOST 4 Alia), each shown with the device voice it will use.
- Audiobook narrator, Dubbing voice and Character Voices (words like "woman", "king", "grandmother" in the description) now choose a male or female device voice too.
- **Audiobook:** a first sentence that began with "Introduction", "Preface" or "Foreword" was taken as a chapter heading, so it was read as a title. Such words now count as a heading only on a short line that is not a sentence (Hindi प्रस्तावना / भूमिका also recognised). Chapter titles no longer get a doubled full stop.

### Added
- **Voice Studio → Built-in voices:** all 9 voices with a Preview button each, the device voice each one uses, and "Preview all voices one after another".
- Settings → App → Check available voices now shows which voices are male or female.

### Tested
- Every built-in voice in English and Hindi picks the expected male/female voice; a 15-chapter book (600+ sentences) is read from the first to the last sentence in order, both from the chapter list and from the saved project; a single chapter is read start to end when "Keep reading" is off.

## 2.0.0 — 28 December 2026

### Fixed
- **Wrong language when listening:** Listen only knew Hindi and English, so the other 22 languages (Tamil, Bengali, Punjabi, French…) were read with an English voice. A new speech engine (`speech.js`) maps all 24 languages and picks an installed voice for each.
- **Long text stopped part-way:** chapters were spoken as one long piece, which Chrome cuts off after about 15 seconds. Text is now read sentence by sentence.
- **Pause / Resume did nothing on Android:** replaced with the app's own pause and resume, plus a shared bar with Pause, Previous, Next and Stop.
- **"Pause between sentences" and "Pause between paragraphs" were ignored:** they now work.
- **Podcast Listen ignored the language and the host voice choices**, and only used two voices: each host now has their own device-voice choice in the podcast language (up to 4 hosts; pitch changes if a phone has only one voice).
- **Audiobook chapter splitting dropped all text before "Chapter 1"** and only recognised "Chapter" + digits: it now keeps the introduction and recognises "Chapter One", "CHAPTER IV", "Part 2", "Prologue", "अध्याय 3"; books without headings are split at paragraph ends.
- **PDF text came in as one line per page**, so headings were never found: line breaks are now kept.
- **Audio Editor Undo after Fade did nothing** (the saved copy was changed too): every edit now keeps a separate copy; Redo added.
- **iPhone recordings were saved as .webm** although they are .m4a: file names now match the real format.
- **Bottom bar showed on the welcome page and did nothing:** hidden there. Returning users now go straight to their workspace.
- **Storage meter counted other apps:** all apps on anilrajhor-dot.github.io share one storage area; the meter now shows VoiceStudio's own data only.
- **Settings that did nothing:** default speed, default language, default provider voice and audio quality now take effect, and saved values show again when Settings is reopened. The Hindi interface option is marked "coming soon".
- **Six sample projects looked like finished work** ("Ready", with durations) but had no audio: they are now labelled "Sample". New users get two short samples that really play.
- **Updates did not reach phones** because the page was always served from the offline cache: the page now loads fresh when online; files carry version numbers; one missing file no longer breaks offline install.
- **Help and README pointed to folders (`/api`, `css/`, `js/`) that do not exist** in the flat repository: updated.
- **iPhone home-screen icon:** iPhone ignores SVG icons; PNG icons added.
- Dashboard had two buttons ("Create Voice", "Clone Voice") that opened the same page: one is now "Character Voice"; "Edit Audio" added.
- The DEMO MODE label showed only as a dot on phones: the words are now visible.
- Messages appeared behind the bottom bar on phones: moved above it.

### Changed
- **DEMO MODE no longer produces beeps.** Text to Speech, Podcast, Audiobook, Dubbing and Character "Generate" results play with the device voice and are saved as "Device voice" projects (Download gives the script). Combine Chapters saves the whole book this way.
- **Voice Cloning (demo)** keeps your consented sample as the profile's Preview.
- **Dubbing (demo):** the Original and Translated boxes are editable; "Listen in target language" reads your translation; "Play original" plays the uploaded file; a real source-language list.
- Project cards: Play/Stop toggle, Rename, Download (correct file type), and a ••• menu with Duplicate (now copies the audio), Open in Audio Editor, Delete.
- Fonts no longer block the first paint.

### Added
- **Audio Editor:** selection (start/end sliders, set from playhead, select all, play selection), Cut selection, Keep selection, Split at playhead (saves two projects), Merge (append a file), Normalize volume, Reduce noise (basic), background music mixing with level (or the last Music Studio track), moving playhead and real waveform, Save to My Projects, WAV export at the quality chosen in Settings.
- **Music Studio:** offline composer (`music-engine.js`) that makes a real instrumental backing track (chords, bass, melody, drums; drone and tabla-style rhythm for Indian, Devotional and Meditation), 10–180 seconds, with New Variation. Lyric templates now follow the chosen song structure.
- **Audiobook Studio:** Word (.docx) and ePub import (`docreader.js`, on the device), "Keep reading into the next chapter", Resume where you stopped, the manuscript is kept while you work, per-language device voice.
- **Text to Speech:** device voice picker per language (remembered), missing-voice warning, Stop button, reading-time estimate, emotion shaping for device voices.
- **Settings → Backup & Restore** (`backup.js`): one file with all projects, voices and audio; restore adds only missing items. The API address is checked (must be https, no keys in it).
- **Accessibility:** labels on icon buttons, screen-reader announcements for messages, Escape closes menus and dialogs, visible keyboard focus, skip link, tab and chip states announced.
- Version number shown on the welcome page and in Settings → About.

## 1.0.0 — 24 September 2026
- First release on GitHub Pages (flat file layout).

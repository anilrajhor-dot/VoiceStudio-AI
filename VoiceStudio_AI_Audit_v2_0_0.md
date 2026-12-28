# VoiceStudio AI — audit and upgrade to v2.0.0 (28 Dec 2026)

This note is for you, not for the repository.

## How it was checked
- Read every file of the live repository (version 1.0.0, uploaded 24 Sep 2026).
- Opened the live site in a phone-sized browser window (500 px wide) to confirm the welcome-page problem.
- Tested v2.0.0 three ways: 59 checks on the calculations (speech splitting, chapter finding, every editor operation, the music composer, Word/ePub reading), 85 checks clicking through every studio in a simulated browser (including a returning v1 user's saved data), and a real Chromium browser at iPhone size (390 px): every page with no sideways scrolling, real audio decoding, editor cut/undo/export, Word and ePub import, backup download, and opening offline.

## What I could not test
- **Real phones.** Nothing was tested on an iPhone or Android. Please check Listen, recording and Add to Home Screen on both.
- **Real speech.** The test browser has no voices installed, so I checked that the right voice and language are *requested* for each sentence, not how it sounds.
- **PDF import.** The PDF reader downloads from cdnjs (with jsDelivr as a backup); both were blocked from my test machine, so PDF reading was not re-tested. The code change there only keeps line breaks.
- **Listening quality of the music composer.** I checked the tracks are real, varied, not clipped and fast to make (about 0.6 s for 3 minutes on a computer), but I could not listen to them.
- **Paid-provider mode.** No backend exists, so only DEMO MODE was tested.

## Problems found in v1.0.0 (all fixed in v2.0.0)
**Serious**
1. Listen spoke English for 22 of 24 languages (only Hindi and English were mapped).
2. Long text (chapters) stopped after ~15 seconds in Chrome/Android — spoken as one piece.
3. Every "Generate" in DEMO MODE produced a short beep saved as if it were a result — looked fake.
4. Audio Editor: Undo after Fade did nothing; Cut, Split, Merge, noise reduction and background music did nothing.
5. Audiobook splitting threw away all text before "Chapter 1" and missed "Chapter One", Roman numerals and Hindi headings; PDF text arrived as one line per page so headings were never found.
6. Your work lives only in the browser and there was no backup.

**Medium**
7. Bottom bar showed on the welcome page and did nothing when tapped.
8. Pause/Resume of Listen did nothing on Android; the sentence/paragraph pause settings were ignored.
9. Podcast Listen ignored language and host voice choices, used only 2 voices.
10. Settings for default speed, language, voice and audio quality were saved but never used, and reopened blank; the Hindi interface option did nothing.
11. The storage meter counted every app on anilrajhor-dot.github.io (all your apps share one storage area).
12. Offline cache always served the old page, so updates could fail to reach phones; one missing file broke offline install.
13. Six sample projects said "Ready" with durations but had no audio.
14. iPhone recordings were saved with the wrong file type (.webm instead of .m4a).
15. iPhone home-screen icon missing (iPhone ignores SVG icons).

**Minor**
16. Help and README referred to folders that do not exist in your flat repository.
17. Two dashboard buttons opened the same page; DEMO label was only a dot on phones; messages hid behind the bottom bar; icon buttons had no labels for screen readers.

## Main additions
Device-voice picker per language, shared speech bar, offline music composer, full Audio Editor, Word/ePub import, continuous audiobook reading with Resume, Backup & Restore, PNG icons, accessibility labels. Details are in CHANGELOG.md.

## Your saved data
Existing projects, voices and settings keep working. The six old sample cards are relabelled "Sample" (they can be deleted from the ••• menu). Projects with real audio are unchanged.

## Still needs a paid provider (unchanged)
Downloadable AI voices (MP3/WAV), true voice cloning, automatic transcription/translation, AI lyrics/scripts, songs with vocals. Browsers cannot save device-voice speech as a file, so "Download" of device-voice projects gives the text.

## Possible next steps
- Hindi interface (the option is marked "coming soon").
- A small backend (for example a Cloudflare Worker) if you want real AI voices; keys would live there, never in the app.

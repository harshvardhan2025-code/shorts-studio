# Sample Basic short: what each step produces

A 12-second Hindi short (lion and mouse) made on 17 Dec 2026 with `experiments/basic-sample.mjs`, the throwaway spike of the Basic pipeline in [the design](../../superpowers/specs/2026-12-17-basic-video-and-credits-design.md). Every step's output is kept here, in the order the pipeline makes them. Use it as the reference for what the real pipeline should produce.

Final video: [6-final/final.mp4](6-final/final.mp4) (1080×1920, 30 fps, H.264 + AAC, 12.34s). VS Code's preview may play it silent; open it in a media player.

![frames at 1s, 5s and 10s](6-final/frames.jpg)

## Models and cost

| Step | Model | Estimated cost |
|---|---|---|
| Script | Assumed (hand-written); the pipeline will use Gemini | $0 |
| Voice | `microsoft/mai-voice-2.1`, voice `hi-IN-Arjun` (Pollinations, Quest credit) | $0.0051 |
| Images | `black-forest-labs/flux.1-schnell`, seed 7 (Pollinations, Quest credit) | $0.0060 |
| Word timings | `openai/whisper-large-v3` (Pollinations, Quest credit) | $0.0006 |
| Assembly | ffmpeg, local | $0 |
| **Total** | | **$0.0117** |

Voice cost is estimated at 25 audio tokens per second; Pollinations doesn't return it. Requests for each model are in [docs/pollinations.md](../../pollinations.md).

## 1. Script

[1-script/script.json](1-script/script.json): three scenes, each with the Hindi line to speak and an English picture description. The same style words are added to every picture description, so the scenes look alike.

| Scene | Spoken line | Picture |
|---|---|---|
| 1 | जंगल का राजा शेर, गहरी नींद में सो रहा था। | Lion sleeping under a banyan tree |
| 2 | तभी एक नन्हा चूहा, उसकी पीठ पर दौड़ने लगा। | Mouse running across the sleeping lion's back |
| 3 | शेर की आँख खुली, और चूहा डर से काँप गया! | Lion opens its eyes; mouse trembles |

## 2. Voice, one clip per scene

[2-voice/](2-voice/): `sceneN-raw.mp3` is what Pollinations returned. `sceneN-trimmed.mp3` is after ffmpeg cut the silence at the start, shortened any pause over 0.3s to 0.2s, and added 0.15s at the end.

| Scene | Raw | Trimmed (= time on screen) |
|---|---|---|
| 1 | 4.18s | 3.94s |
| 2 | 3.84s | 3.92s |
| 3 | 4.75s | 4.48s |

The trimmed length is what sets how long each picture stays on screen, which is how picture and voice stay in sync.

## 3. Images, one per scene

[3-images/](3-images/): `scene1.jpg` to `scene3.jpg`, 576×1024 as returned (requested 1080×1920; this model caps the size). Enlarged to 1080×1920 during assembly.

## 4. Word timings

[4-timings/timings.json](4-timings/timings.json), per scene:
- `startsAt`, `seconds`: where the scene sits in the final video.
- `whisperHeard`: the words Whisper heard, with start and end in seconds inside that scene's clip.
- `captionWords`: the script's own words with Whisper's times, shifted by `startsAt`, so they're times in the final video. Whisper sometimes spells a word differently, so captions show the script's spelling.
- `captionTiming`: `whisper` when Whisper heard the same number of words as the script (all 3 scenes here); `estimated` when the times had to be spread by word length instead.

## 5. Captions

[5-captions/captions.ass](5-captions/captions.ass): subtitle file burned in by ffmpeg. Up to 4 words on screen at once, white text in Nirmala UI with a black outline, the spoken word in yellow. One line per word, timed from `captionWords`.

## 6. Final

[6-final/](6-final/):
- `final.mp4`: each scene's picture shown for its trimmed voice length with a slow zoom (in, out, in), scenes joined, captions burned in.
- `thumb.jpg`: frame at 1s.
- `frames.jpg`: frames at 1s, 5s and 10s.
- `run.json`: models, seed, size and cost of this run.

## What this sample shows is still wrong

- 12.3s instead of the 10s asked for: the voice sets the length, so the script step needs to aim for a target length.
- The lion looks different in each scene, and scene 3 has two mice: keeping a character the same needs reference images (deferred).
- Captions sit over the animals: move them lower or add a dark band behind them.

## Remake it

```bash
node experiments/basic-sample.mjs            # new voice and images (~$0.012 of Quest credit)
REUSE=1 node experiments/basic-sample.mjs    # keep voice and images, redo timings and assembly
```

Output goes to `data/samples/basic-sample/` (git-ignored). Copy it here by hand if it should replace this sample.

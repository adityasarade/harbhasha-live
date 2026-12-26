# HarBhasha Live broadcaster

Turn a video with live commentary into HLS with a language menu. The default audio is the original mix. Each requested language gets WebVTT captions, and languages with a Bulbul voice also get a dubbed audio track. When the source language is also requested, its captions use the original audio track.

```text
Video input ──► FFmpeg H.264 + original AAC ────────► HLS video + default audio
     │                      live hold                        ▲
     └─► 16 kHz PCM ─► pause splitter ─► runLine ─────────────┤ WebVTT
                                           └─► timed mix ────┘ alternate AAC
                                                  ▲
                                            optional ambience
```

Use Node 22 or newer, the repo's installed dependencies, and `ffmpeg` and `ffprobe` on PATH. FFmpeg needs libx264. SRT inputs also need a build with libSRT. The Sarvam engine uses the core pipeline's credentials.

```sh
npm run broadcast -- --input match.mp4 --out out/ --source en-IN \
  --langs hi-IN,mr-IN,ta-IN,ur-IN --domain cricket --names "A,B"

npm run broadcast -- --input match.mp4 --out demo/ --source en-IN \
  --langs hi-IN,ta-IN,ur-IN --engine fake --live --hold 12
```

Add `--commentary commentary.wav` to transcribe a separate stem aligned to the beginning of the video. The embedded audio remains the default, or the commentary stem becomes the default for a local video with no audio. Add `--ambience crowd.wav` for a time-aligned bed under the dubs. The bed ducks during speech and goes silent at EOF. Choose a fresh output directory for each run. Fake output has labeled placeholder captions and test tones.

The command reads your Sarvam key from `.env`.

Each commentator gets one voice of their own, and each dub follows how the line was said. Use `--domain auto` to let the engine work out the sport. The tool works out who is speaking from the sound. If you know how many people are in the box, pass it with `--crew 2` (up to 4), which helps when two voices are alike. The report lists the people it heard and how many lines each one spoke.

URL inputs run in live mode automatically. Use `--live` to pace a local file in real time. Live output retains six two-second segments in the playlist and holds completed input segments for `--hold` seconds before mixing. Segment look-ahead and AAC buffering add publication latency. A dub that misses the mix deadline moves forward with its caption. If the engine falls behind, the live queue skips new lines when full and records them in the report. Ctrl+C stops capture and closes the playlists. It may leave queued lines or the last dub unaired. At normal EOF the video can hold its final frame to finish a scheduled dub.

Start a local preview server and open `http://127.0.0.1:8080/master.m3u8` in Safari or another HLS player that supports alternate audio and WebVTT. Use the player's audio and subtitle menus.

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory out
ffprobe -allowed_extensions ALL out/master.m3u8
```

The CLI prints and writes `report.json` with line and status counts, skipped lines, late dub counts, worst drift, recent placements, and the rupee total from engine completion events.

# Audio & Voice Credits (UCL East First-Person Experience v2.1)

## Ambient Voices TTS Generation

- **Generated lines**: 320 lines across 29 active scenes
- **Total audio footprint**: 1.84 MB (1934395 bytes; strict budget ≤ 6.00 MB)
- **Format**: Mono 24 kHz AAC (`.m4a`, ~20k bitrate), loudness normalized to ≤ -20 dBFS RMS and ≤ -6 dBFS peak per clip
- **Tooling**: macOS `say` + `ffmpeg` via `first-person/tools/gen-voices.mjs`

> **Coursework-Only Licensing Notice**: The pre-generated `.m4a` clips in `assets/audio/voices/` use macOS built-in system voices solely for university coursework, prototyping, and internal pitch demonstrations. **Before any public or commercial release**, verify Apple macOS voice redistribution licensing OR replace synthesized files with real student/volunteer recordings or open-licensed TTS (e.g. Piper / MIT-licensed voices).

## Voice Profiles Used (14 Distinct Voices)

| Profile ID | System Voice | Locale | Description | License / Notes |
|---|---|---|---|---|
| `uk_m_daniel` | Daniel | en_GB | British English male (clear) | macOS built-in system voice (Apple macOS SLA — coursework only) |
| `uk_f_shelley` | Shelley (English (UK)) | en_GB | British English female (announcement) | macOS built-in system voice (Apple macOS SLA — coursework only) |
| `uk_f_sandy` | Sandy (English (UK)) | en_GB | British English female (warm) | macOS built-in system voice (Apple macOS SLA — coursework only) |
| `uk_f_flo` | Flo (English (UK)) | en_GB | British English female (young) | macOS built-in system voice (Apple macOS SLA — coursework only) |
| `uk_m_eddy` | Eddy (English (UK)) | en_GB | British English male (student) | macOS built-in system voice (Apple macOS SLA — coursework only) |
| `uk_m_reed` | Reed (English (UK)) | en_GB | British English male (steady) | macOS built-in system voice (Apple macOS SLA — coursework only) |
| `uk_m_rocko` | Rocko (English (UK)) | en_GB | British English male (deep) | macOS built-in system voice (Apple macOS SLA — coursework only) |
| `uk_f_grandma` | Grandma (English (UK)) | en_GB | British English female (older) | macOS built-in system voice (Apple macOS SLA — coursework only) |
| `uk_m_grandpa` | Grandpa (English (UK)) | en_GB | British English male (older) | macOS built-in system voice (Apple macOS SLA — coursework only) |
| `ie_f_moira` | Moira | en_IE | Irish English female | macOS built-in system voice (Apple macOS SLA — coursework only) |
| `au_f_karen` | Karen | en_AU | Australian English female | macOS built-in system voice (Apple macOS SLA — coursework only) |
| `za_f_tessa` | Tessa | en_ZA | South African English female | macOS built-in system voice (Apple macOS SLA — coursework only) |
| `in_m_rishi` | Rishi | en_IN | Indian English male | macOS built-in system voice (Apple macOS SLA — coursework only) |
| `in_f_tara` | Tara | en_IN | Indian English female (friend/staff) | macOS built-in system voice (Apple macOS SLA — coursework only) |

## Replacing Any Synthesized Clip with Real Student Recordings

The runtime engine (`src/voices.js`) automatically prioritizes real recordings over synthesized clips with **zero code changes**:

1. Record the line in a quiet space (speaking naturally in English, matching the line text in `content/voices.json`).
2. Normalize loudness to approximately `-22 dBFS RMS` (peak ≤ `-6 dBFS`) and export as mono 24 kHz `.m4a` (or `.ogg`/`.wav`).
3. Either:
   - Place the recording in `first-person/assets/audio/voices/custom/<sceneId>/<lineId>.m4a` (never overwritten by `gen-voices.mjs`), **or**
   - Directly replace `first-person/assets/audio/voices/<sceneId>/<lineId>.m4a` with the same filename.
4. Reload the page — the custom recording is automatically picked up on next playback.


## Ambient Voices Only (v2.3.2)

- Background BGM loop (`ucl-east-theme.m4a`) and bottom-panel narration read-aloud are removed per user request; only authentic scene ambience and the 320 passenger/staff/PA overheard voices (`assets/audio/voices/`) play.

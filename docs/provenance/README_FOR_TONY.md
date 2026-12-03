# Pan's V3 game: source handoff for Team 6

Prepared 3 December 2026. This is an editable copy of the existing V3 game, supplied for the agreed integration work. Packaging the source does not create a new game iteration.

Reference build used in the report:
https://c3dd9ae3.ucl-east-first-person-game.pages.dev/?lang=en-GB

The source was developed locally and deployed to Cloudflare Pages. No GitHub remote is configured for this source workspace. GitHub is optional for editing or running it. The team's presentation label "V3" is distinct from the older internal engine version string in config.js.

## Run locally

Extract the ZIP. Open a terminal inside the UCL_East_V3_Source folder and run:

```sh
python3 -m http.server 8765
```

Then open:
http://localhost:8765/?lang=en-GB

This is a static HTML/CSS/JavaScript project using ES modules, JSON content and bundled assets. There is no npm build, database setup or API key required. Serve the directory over HTTP rather than double-clicking index.html.

## Agreed integration scope

The group discussion on 3 December calls for access to the guide, the existing V3 game, the sensory map and the community forum through one coherent entry point. Keep the existing game scenes, presentation assets and interactions while adding the required navigation.

This package supplies Pan's game. Dani's guide and Tony's map/forum remain separate source components to connect. Tony's current map/forum reference is:
https://ucl-east-neuro-nook.lovable.app/

The current V3 Community tab saves tips and verification notes locally in the browser. It is not connected to Tony's map/forum application and is not a shared community backend. Integrate the intended components explicitly; menu labels alone do not establish that connection.

Useful files:

- index.html: application shell; loads src/engine.js.
- src/engine.js: startup, scene flow and module integration.
- src/prologue.js: the opening/home screen.
- src/ending.js: the end screen and current tabs.
- src/community/adapter.js: local-only tips and verification storage.
- src/modes.js: URL modes and the existing parent-exit message helper.
- styles/ui.css: interface layout and mobile sizing.
- content/en-GB/ and content/zh-CN/: story and interface content.
- assets/ and walkmaps/: runtime artwork, sound, sprites and walking geometry.
- embed-test.html: the existing embedding reference page.

If the game is embedded, src/modes.js already provides a parent message of type ucl-game:exit. A host can handle this to return to its own interface. Check the sender origin in the host and test the complete return flow; this handoff does not claim that the integration is already implemented.

## Suggested review and deployment workflow

1. Start from these files and keep a clear record of changed files.
2. Add the agreed access to the guide, map and community. Preserve pause, sound controls and scene progression.
3. Test all four entry points, game entry/return, English text, mobile layout, sound after a normal user gesture, and the "I'm uncomfortable" pause.
4. Return the changed files or a source ZIP/diff to Pan for review and deployment to the existing Cloudflare project. No Cloudflare account credentials are part of this handoff.
5. Once the combined version is tested, confirm that Appendix G.1 links and QR codes open the intended combined version. Retain the reference build above as the record of the earlier presentation build.

## Verification and contents

All supplied runtime files are unchanged copies of the local V3 candidate. LIVE_SOURCE_CHECK.json records 11 critical files compared byte-for-byte with the report-linked deployment on 3 December. SOURCE_MANIFEST.sha256 covers the supplied game files. Full gameplay regression was not rerun solely for this packaging step.

Two old convenience documents, LINKS.md and LINKS_ZH.md, were left out because this handoff supplies the relevant version links. No research reports, WhatsApp chats, account credentials or Git history are included.

Original asset credits are retained in CREDITS.md. That file labels the pre-generated voice recordings as coursework-only. This package is intended for internal Team 6 coursework collaboration; retain that notice when handling the assets.

The prototype has not completed co-design or user validation with autistic participants. Its audiovisual effects are designed representations, not a reproduction of a universal autistic experience.

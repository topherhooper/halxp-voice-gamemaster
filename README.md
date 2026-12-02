# halxp-voice-gamemaster

**A voiced AI game master for tabletop RPG nights at home.** A language model (Claude) runs the game and **speaks** it: narration,
a distinct voice for every non-player character, music, ambience and sound effects. A shared screen shows a **tactical map** with 3D
figurines, spell areas and conditions; every player uses their own phone or laptop on the home wifi for their sheet, dice and
push-to-talk. Any number of players and characters, on any number of devices: one player can run several characters, several
players can share one screen, and the shared screen can be a TV that only shows the map.

**English and French.** Each table plays in one language (the game master's narration, the voices, speech recognition and the
adventures follow it), and each player picks the language of their own screen in Settings. Rules terms are the official English
words of the System Reference Document, distances in feet on an English screen. The game was first developed for a French family
table, so French is complete too.

Compatible with the fifth edition rules (2024 revision), **free part only**: the System Reference Document 5.2.1 (see `NOTICE.md`).
Independent project, not affiliated with Wizards of the Coast.

[![Watch the two-minute demo, sound on: a player types what her wizard does, the game master answers aloud, a d20 thrown on the map, a Fire Bolt, a critical hit](docs/screenshots/demo_poster.jpg)](https://hal-xp.github.io/halxp-voice-gamemaster/screenshots/demo.mp4)

**▶ [Watch the two-minute demo](https://hal-xp.github.io/halxp-voice-gamemaster/screenshots/demo.mp4)** (sound on: voices, music, dice).

**🎲 [Play a ten-minute demo in your browser](https://hal-xp.github.io/halxp-voice-gamemaster/play/)**: no install, nothing to pay. Its game master
follows a script (recorded voices); the map, the figurines, the 3D dice, the fog, the light and the trap are the real table's.
Install it (below) to play with the real AI game master. Also in French: **[jouer la démo en français](https://hal-xp.github.io/halxp-voice-gamemaster/play/?lang=fr)**.

🆕 **What's new**: see [`CHANGELOG.md`](CHANGELOG.md) (latest: [0.5.0](https://github.com/HAL-XP/halxp-voice-gamemaster/releases/tag/v0.5.0): voices you choose, a game master that follows you off script, realistic maps).

⭐ **Star the repository to follow it**: we keep adding content (adventures, maps, traps, interactive objects) and fixing bugs
as our own table plays.

![A player's screen: her character sheet on the left, and the d20 the game master asked for, ready to throw on the map](docs/screenshots/roll.jpg)

![The fifteen conditions of the rules landing one by one on the figurines: prone, grappled, deafened, blinded, charmed, frightened, poisoned, restrained, stunned, unconscious, invisible, incapacitated, paralyzed, petrified, exhaustion](docs/screenshots/conditions.gif)

## Adventures

![The adventures included: six one-shots, The Ember Beneath and The Three Waves](docs/screenshots/adventures.jpg)

- **The Lighthouse of Mistsalt** (one-shot, levels 1-3): For three nights the lighthouse has been dark, and the fog does not lift.
- **Master Cadran's Clock** (one-shot, levels 1-2): Every night at midnight, the belfry strikes thirteen, and every clock in town stops.
- **The Hollow Moon Market** (one-shot, levels 3-5): Six children have been asleep for a week, and nothing wakes them.
- **The Four Bells of Clearpeak** (one-shot, levels 6-8): For nine days the bells of Clearpeak have been silent, and the storm no longer leaves the valley.
- **The Fall of High Dawn** (one-shot, levels 10-12): The flying city celebrates its three hundredth year tonight. At one in the morning, it begins to fall.
- **The Dream of Orogrand** (one-shot, levels 15-17): The mountain is a sleeping giant. Someone has entered its dream to steal its body.
- **The Ember Beneath, Chapter 1: The Night of a Thousand Keys** (chapter, levels 1-2): A city of a thousand locks, a festival, and a key entrusted to you for the night.
- **The Ember Beneath, Chapter 2: The Workshop of a Thousand Ticks** (chapter, levels 2-3): Your faces on every poster, and one night to get there before the thief.
- **The Ember Beneath, Chapter 3: Under the Chimneys** (chapter, levels 3-4): The forges won't catch anymore, and something eats the tools at night.
- **The Ember Beneath, Chapter 4: The Silver Key** (chapter, levels 4-5): Three days before your trial, and the evidence sleeps in the Chancellor's house.
- **The Ember Beneath, Chapter 5: The Shifting Edge** (chapter, levels 5-6): A forest that moves on every night, and someone to find inside it.
- **The Ember Beneath, Chapter 6: The Waterless Ford** (chapter, levels 6-7): A river the forest drank, a bridge guarded by a poet, and bells you have to know how to ring.
- **The Ember Beneath, Chapter 7: The Autumn Court** (chapter, levels 7-8): A red maple invitation, a banquet where nothing is free, and a queen who answers with questions.
- **The Ember Beneath, Chapter 8: The Root Labyrinth** (chapter, levels 8-9): A tree that has forgotten why it walks, and four gates of roots under the earth.
- **The Ember Beneath, Chapter 9: The Heartwood** (chapter, levels 9-10): Smoke above the trees, and the wolf's hour drawing near.
- **The Ember Beneath, Chapter 10: The Still Garden** (chapter, levels 10-11): The last night of walking, and a winged shadow above the bells.
- **The Three Waves, Chapter 1: Ashes of the Bay** (chapter, levels 2-3): Letters, one same seal, and a road along the cliff.
- **The Three Waves, Chapter 2: The Abbey's Silence** (chapter, levels 3-6): An abbey where no one speaks, and a bell tower that never had a bell.
- **The Three Waves, Chapter 3: The Salt Fair** (chapter, levels 4-7): In the middle of the square is a well whose name no one speaks.
- **The Three Waves, Chapter 4: The Song of the Bald Mountains** (chapter, levels 5-8): Up there, everyone hums the same tune, and no one sings its words.
- **The Three Waves, Chapter 5: The Provost's Debt** (chapter, levels 6-9): Tonight in Port Lumen, the lamplighters are putting the lamps out.

*The Ember Beneath* is a campaign for levels 1 to 20: its first ten chapters (levels 1 to 10) are here, the rest is coming.

## What you get

- Original adventures (above): six one-shots for levels 1 to 17, *The Ember Beneath* (ten chapters so far, levels 1 to 10, of a
  campaign that goes to 20) and *The Three Waves* (five chapters).
- About twenty painted battle maps with objects to use (doors, chests, levers, braziers…), a world map and travel between places.
- Guided character creation on the SRD options, level-ups, inventory, spells.
- Fights on a grid: initiative and turns, actions, bonus actions and reactions held by the screen, 3D dice, concentration and death
  saving throws kept by the table itself (the GM narrates, the code keeps the rules).
- Conditions drawn on the figurines, spell and weapon effects, figurines left on the ground.
- **Traps kept by the table**: the eight SRD traps (hidden pit, spiked pit, collapsing roof, falling net, fire-casting statue,
  poisoned darts, poisoned needle, rolling stone) laid on the maps, hidden until a Perception or Investigation check finds them.
  Walking onto one sets it off; the table asks the saving throw with its DC, rolls the damage and applies the condition, scaled to
  the party's level from 1 to 20. Secret doors and hidden chests are found the same way.
- **The room's lights follow the story**: the game master drives the real lamps of the room (WiZ smart bulbs on the home wifi,
  `data/lights.json`) with 13 moods (night outside, fog, tavern, campfire, torch, cave, tension, combat, ghost, lighthouse,
  dawn, darkness, and a lightning flash that comes back to the scene's light). The lamps are put back as they were when the game
  ends, and a switch in Settings leaves them alone. *Google Home support is coming.*
- Settings per device: language, voice and music volumes, narration pace, microphone test, 3D dice, room lamp.

![Settings of a device: screen language, sound, narration pace, microphone, map, room lamp](docs/screenshots/settings.jpg)

- **Voices you choose** (Settings → Voices): free Edge voices or ElevenLabs with your key, the game master's own voice, and every
  voice for passing characters with a sample, an on/off switch and a description you can rewrite in your own words
  ("tired harbour guard, dry and curt"). The game master casts each character from those descriptions.

![Settings → Voices: the voice engine, the game master's voice, and the passing characters' voices with their descriptions, one rewritten](docs/screenshots/voices.jpg)

- **Other games** (this fork): the table can also run adventures of another role-playing game you own, with that game's rules,
  characters, maps and pictures, from a private `data/games/<id>/` folder that never enters git. See `AGENTS.md`, section 5.

## Services used and what they cost

Everything runs on one PC at home (we use Windows with an NVIDIA card). Only the game master's brain and, if you want them, the
premium voices are paid; the rest is free or runs locally.

| Part | Service or model | Where it runs | Cost |
|---|---|---|---|
| Game master | Claude (Opus), through the Claude Code CLI or the Anthropic API | cloud | about **$3.5 to $6 per hour of play** at API prices (measured on 3 real family sessions; long fights cost more, the context grows). With the CLI on a Claude subscription it counts against your plan's usage instead of being billed. |
| GM and NPC voices | ElevenLabs (Flash v2.5), a different voice per character | cloud | about 27,000 characters per hour of play, **roughly $1 per hour** depending on your ElevenLabs plan |
| Voices, free option | Edge TTS | cloud | free |
| Players speaking | Whisper (faster-whisper) | your PC (GPU recommended) | free |
| Maps, portraits, props, 3D figurines | FLUX dev and TRELLIS through fal.ai | cloud | already made and included; making new ones costs about $0.03 to $0.05 per picture |
| Music, ambience, sound effects | ACE-Step, MusicGen, Stable Audio Open, AudioLDM2, ElevenLabs sound effects | made once | included |

**All in, with API keys: roughly $5 to $7 per hour of play**, almost all of it the language model.

## Install

> **With a coding agent** (Claude Code, Codex…): point it at [`AGENTS.md`](AGENTS.md). It holds the install steps with a
> check for each, how to extend the free rules with your own 2024 books for private use, and how to write or import adventures,
> campaigns and maps.

1. **Python 3.11 or newer**, then in this folder: `pip install -r requirements.txt` (each package says why it is there).
2. **The game master**, one of:
   - **Claude Code** (the `claude` command-line program) signed in with **your own** Claude account: the default engine.
     Install it (https://docs.anthropic.com/claude-code) and run `claude` once to sign in.
   - **An Anthropic API key**, pay-per-use: create a `.credentials` file in this folder with the line `DND_ANTHROPIC_API_KEY=...`,
     and put `"engine": "anthropic-api"` in `data/config.json`.
3. **Voices**: Edge voices by default (free, online). For ElevenLabs voices, add `ELEVENLABS_API_KEY=...` to `.credentials`.
4. **Players speaking** instead of typing: Whisper runs on the machine, much faster with an NVIDIA graphics card.
5. **Language**: `"language": "en"` (or `"fr"`) in `data/config.json` sets the table's language: the game master narrates and voices
   everyone in it (English voices from `data/voices_en.json`), understands players speaking it, and plays the adventures written
   in it. Each player can still show their own screen in the other language (Settings, « Screen language »).
6. **Accounts are optional and off by default**: a table on the home wifi needs no sign-in at all. Google sign-in (and several
   tables on one server) only matters for a shared server: see `AGENTS.md`.

Settings use English names (`engine`, `rules`, `language`); the older French ones (`moteur`, `regles`) are still read.

## Run

`python -m server.app` (or `start_table.bat` on Windows, `./start_table.sh` elsewhere).

The server prints two addresses: `https://localhost:8443/` on the machine, and `https://<wifi-address>:8443/` for phones and other
computers at home. The certificate is made on the spot (browsers only allow the microphone on HTTPS pages): the browser warns the
first time, accept it.

On the first screen: create the characters, tick who plays on this device, pick a single game or a campaign and the adventure,
then « Start game ».

## Contributing

Pull requests and issues are welcome: see [`CONTRIBUTING.md`](CONTRIBUTING.md) (SRD content only, small focused
changes, test on a scripted table first).

## Licences

- Code: GNU AGPL v3 (`LICENSE`). Anyone may use, change and share it; whoever runs a changed version for others, online
  included, must publish its source under the same licence. A commercial licence is available from the maintainer.
- Original content (adventures, campaigns, maps, pictures, figurines, music): CC BY-NC-SA 4.0 (`LICENSE-CONTENT.md`).
- Rules content: SRD 5.2.1, Creative Commons Attribution 4.0 (`NOTICE.md`).
- Pictures, maps and figurines were generated for this project (FLUX and TRELLIS through fal.ai); the adventures, the world and the
  characters are original.
- The demo video is a screen recording of the table (scripted game master); its voices are ElevenLabs voices, its music ACE-Step (MIT).
- Sounds were generated for this project; a few were made with models for **non-commercial** use only, marked NC in `audio/LICENSES.md`.
- Fonts Sofia Sans Condensed and Spectral: SIL Open Font License. three.js: MIT.

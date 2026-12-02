# Instructions for a coding agent (Claude Code, Codex, or any other)

You are helping someone run this voiced AI game master at home, extend its rules, or write their own adventures. Read this
file whole before acting. Work step by step, check each step with the command given, and tell the person what you checked.

The project in one paragraph: a FastAPI server (`server/`) runs a table: it asks a language model to be the game master
(`server/brain.py`, prompts in `prompts/`), voices its lines (`server/tts.py`), transcribes the players (Whisper), and keeps
the rules that code can keep (turns, actions, concentration, death saving throws: `server/rules.py`). The screens are plain
HTML/JS served live from `web/` (no build step). Rules data are JSON files in `web/` and `data/`. Adventures are Markdown files
the game master reads (`data/adventures/`). Texts of the screens are by key in `web/l10n/<lang>.json`; data texts in English
in `web/l10n/data_en.json` and `web/l10n/rules_en.json`.

## 1. Install and first run

1. Python 3.11 or newer. In the repository folder: `python -m venv .venv`, activate it, `pip install -r requirements.txt`.
   Check: `python -c "import fastapi, uvicorn, edge_tts, faster_whisper, cryptography"` prints nothing.
2. The game master, one of:
   - Claude Code installed and signed in with the person's own account (`claude` runs and answers). This is the default
     engine (`"engine"` absent or `"claude-cli"` in `data/config.json`).
   - An Anthropic API key: a file `.credentials` in the repository folder (it is git-ignored, never commit it) with the line
     `DND_ANTHROPIC_API_KEY=...`, and `"engine": "anthropic-api"` in `data/config.json`.
   Never print a key, never put one anywhere else than `.credentials`.
3. Voices: free Edge voices work with no key. For ElevenLabs voices add `ELEVENLABS_API_KEY=...` to `.credentials`.
4. Whisper (players speaking) downloads its model on first use; an NVIDIA GPU with CUDA makes it fast, a CPU works slowly.
5. Language: `"language": "fr"` or `"en"` in `data/config.json` (the GM, the voices, speech recognition and the adventures follow
   it; each player can also pick the screens' language in Settings).
6. Run: `python -m server.app` (Windows: `start_table.bat`). It prints `https://localhost:8443/` and the wifi address.
   The HTTPS certificate is self-signed (made by `cryptography` in `runtime/tls/`): browsers only allow the microphone on HTTPS
   pages away from the PC, so phones need it. Each browser warns once; the person accepts it.
   Check: `curl -sk https://localhost:8443/api/health` answers `{"ok":true,...}`; `"stt_ready"` turns true when Whisper is loaded.
7. Accounts are optional and off by default: a table on the home wifi needs no sign-in. Google sign-in and several tables on
   one server are for a shared server only: `DND_TABLES=multi DND_ACCOUNTS=on`, with `DND_GOOGLE_CLIENT_ID` and
   `DND_GOOGLE_CLIENT_SECRET` (an OAuth client of the person's own Google Cloud project) in `.credentials`.
   Settings names are English (`engine`, `rules`, `name`, `language`); older French names (`moteur`, `regles`...) are still read.
8. On Windows, allow Python through the firewall on private networks, or phones will not reach the table.
9. A test table that does not touch the real one: `DND_PORT=8446 DND_CHARS=runtime/test/characters DND_ENGINE=script
   DND_SCRIPT=<a file of GM answers> python -m server.app` plays scripted GM answers (no model cost); `DND_LANGUAGE=en` makes it
   an English table. Stop what you start, by its process id.

Rules for you while you work on a running table: `web/` is served live, so after any edit of a `web/*.js` file run
`node --check <file>` at once and undo the edit if it fails. Never delete or rewrite `data/characters/*.json` or
`data/campaigns/*` (the players' sheets and their campaigns' memory) without the person's explicit go-ahead; back them up first.

## 2. The rules: from the free SRD to the full 2024 rules of the person's own books

This public copy holds only the free rules, the System Reference Document 5.2.1 (CC-BY-4.0): 12 classes with one subclass each,
the SRD species, backgrounds, feats, spells, equipment, magic items and creatures. A person who owns the 2024 books may add
the rest **for their own private use at home**. Your duties: use only books the person says they own; never publish, commit to a
public repository, or share what comes from them; write descriptions as short summaries in your own words with the game
numbers, not book text pasted word for word; flag what you could not check.

How the code limits content: `server/content.py`. In this copy `FREE = True`. To let a table show more, change that line back to
`FREE = os.environ.get("DND_CONTENT") == "srd"` (the free rules then only when that variable is set). Entries marked
`"srd": true` are free; entries with `"livre": "<book>"` or without `"srd"` show only when FREE is off.

Where each kind of rule lives (French names are the identifiers the code compares; keep the existing spelling style):
- `web/options.json`: classes (`nom`, `de_vie`, `sauvegardes`, `incantation`, `sous_classes: [{nom, srd}]`), species
  (`especes: [{nom, srd, vitesse}]`), backgrounds (`historiques`), feats by group (`dons: [{groupe, noms}]`), class options.
- `web/class_levels.json`: per class and level, the features gained (`capacites`), resources line (`ressources`), spell slots.
- `web/subclass_levels.json`: per subclass, its `classe`, `srd`, and `niveaux: {"3": [[feature name, short description]], ...}`.
- `web/class_features.json`: per class, feature name -> short description.
- `web/feat_abilities.json`: which ability scores each feat raises.
- `web/spells.json` `sorts`: `{nom, en, niveau, classes, detail, effet}`; `detail` is a short line the code reads ("niveau 1,
  action bonus, portée 27 m, concentration 1 heure": casting time, range in metres, area, save, concentration), `effet` one or
  two sentences. Optional `zone` / `attaque` for spells the map aims.
- `web/equipment.json` `objets`: weapons, armor, gear (`nom`, `en`, `cat`, `genre`, `degats`, `type`, `proprietes`, `botte`).
- `data/objets_magiques.json`: magic items. `data/monstres.json`: creature stat blocks (the GM looks them up on demand,
  `server/monsters.py`); a second file of the person's own creatures can be passed the same way as `monstres_mm.json` in
  `server/app.py` (`Bestiary(...)`).
- English names for an English table: add `"en"` where the file has it, and the English texts to `web/l10n/data_en.json`
  (French text -> English), then run `python tools/l10n_rules_en.py` to rebuild `web/l10n/rules_en.js`. Use the official English
  terms of the 2024 books, not a translation of the French.
How to read the books: ask the person for their PDFs, extract the text (for example `pdftotext -layout`), keep those text files
in `data/livres/`, which `.gitignore` keeps out of git (check with `git check-ignore data/livres/x.txt` before adding anything), and work class by
class: read the class chapter, fill the files above, then check in the screens (create a character of that class, level it up
to 5, open its sheet) and in a short scripted game.
Rules the code keeps (`server/rules.py`, the board in `web/app.js`) cover concentration, death saving throws, turns and the action
economy; a new rule that must hold every time belongs in code, not only in the GM prompt.

## 3. Writing a new adventure or campaign

An adventure is two files in `data/adventures/`:
- `<id>.md`: what the GM reads, in the table's language. Look at `phare-de-brumesel.md` (a one-shot) and
  `trois-vagues-1-les-cendres-de-la-baie.md` (a campaign chapter): a first line `# Title`, the essentials for the GM (the truth
  behind the story), the non-player characters (one line each: who, voice, tic, what they want), a section listing the place
  identifiers (`## Lieux (identifiants pour \`lieu\`)` with the ids in backticks), scenes with their place, ambience and music
  ids, clues with the check and its DC, fights with the creatures, a difficulty scale, the end. Only creatures the table's data
  holds (SRD in this copy).
- `<id>.fiche.json`: the card the players see before choosing, with nothing of the plot: `accroche`, `resume`, `duree`,
  `joueurs: [min, max]`, `niveaux: [min, max]`, `ambiance: [tags]`, `image` (in `web/art/`), `cadrage` (CSS object-position).
- An English version goes in `data/adventures/en/` with the same file names; keep every identifier, tag and id unchanged.
A campaign chapter that follows another: the campaign keeps its memory between sessions (`server/campaign.py` writes a journal
after each session). A region map with places, roads and journeys by stages is a JSON file in `data/monde/` (see
`cote-des-brumes.json`: `nom`, `image`, `aventures` that use it, `lieux` with x / y in 0..1 on the picture, `routes`, `cartes`
the players can own, `depart`); the GM moves the party with `[MONDE]` lines (the instructions it gets are written by `server/world.py`).

A place the GM can put on the tactical map is `data/maps/<place id>.json`: `cols` x `rows` squares of 1.5 m (24 x 16 for the
painted maps), `image` (in `web/art/`), `arrivee` (zone where the party enters), `description` for the GM, `zones` (named
squares the GM places tokens in), `grille` (one string per row: `.` free, `#` wall, `o` climbable / difficult, `~` water,
`x` void), `decor` (what is painted where), `objets` (things that change: doors, chests, braziers, furniture; kinds, states and
gestures in `data/objets_carte.json`). The builders in `tools/` show how the existing maps were written
(`build_campagne_maps.py` for the grid and zones, `build_map_objects.py` for the things: run it after any builder).
Pictures: `tools/gen_campagne_art.py` and `tools/gen_art.py` make maps and portraits with FLUX through fal.ai (a `FAL_KEY` in
`.credentials`; each picture costs about 3 to 5 US cents: tell the person the cost before generating). A battle map must be a
strict top-down view so the grid fits; then write its grid by looking at the picture.

## 4. Importing an existing adventure or map

- Only material the person has the right to use privately (their own writing, a purchased adventure for their own table, a free
  licence); never commit purchased material to a public repository.
- Turn it into the two adventure files above in the GM's language, in your own words, with the place ids of the maps you make;
  keep the plot secrets in the `.md` and none in the `.fiche.json`.
- A map picture from elsewhere: put it in `web/art/map_<id>.jpg`, choose `cols` / `rows` so one square is 1.5 m (5 feet) on it,
  write the grid row by row from the picture, name the zones the adventure uses, then open the place in a scripted test game
  and check the tokens stand where they should.

## 5. Another game than the fifth edition

The table can play adventures written for another role-playing game the person owns (a children's game, another rules system).
Such a game is a folder `data/games/<id>/`, which `.gitignore` keeps out of git (check with `git check-ignore data/games/x/game.json`):
what comes from the person's books stays on their machine or in a private repository of their own, never in this public one.
`server/games.py` reads it; `bench/games_test.py` builds a small made-up one and is the best example of every file.

- `game.json`: `nom`, `description`, and optionally `variantes` (`{"nom": "Tier", "liste": [{"id": "1", "nom": "Tier I", "resume": "..."}]}`):
  the choice a player makes with the character (a tier, an age group, a starting level).
- `rules.md` (and `rules.<lang>.md` for another table language): the rules as the game master must apply them, written for a model:
  what a character is, when dice are rolled and which, how a fight goes, what zero hit points means, what does not exist in this
  game. In an adventure of this game the game master gets this file in place of the fifth edition's rules, and none of the SRD
  creatures, magic items, encounter budget or treasure budget. The table's own rule-keeping (concentration, death saving throws)
  is off: the game master applies the game's rules himself, so say them plainly. Everything about the table itself (tagged
  lines, voice, dice shown, map, tokens, audio ids) stays as `prompts/gm_system.md` says.
- `adventures/<id>.md` and `<id>.fiche.json`: as in section 3 (a `<lang>/` folder for another language). The id must not be one of
  `data/adventures/`. Write every creature's numbers in the adventure: there is no bestiary to look up. On the card, `niveaux` is
  compared with the sheets' `niveau`: use it for the game's own scale (tiers 1 to 3, for example).
- `characters/<id>.json`: ready-made characters, `{"modele": {"nom", "cadre", "resume"}, "fiche": {...}, "variantes": {"1": {...}}}`.
  `fiche` is a sheet in the table's own shape (`data/characters/*.json`: `classe`, `espece`, `niveau`, `pv_max`, `ca`, `vitesse` in
  metres, `initiative`, `caracteristiques`, `modificateurs`, `competences`, `attaques` with `bonus` and `degats`,
  `capacites_liste`), so the screens show it and roll for it as usual; the keys of the chosen variant replace the sheet's.
  Players make one from « Character for another game » on the sheets screen; the sheet carries `"jeu": "<id>"`, the big form
  then changes only its name, portrait and notes, and it never levels up.
- `maps/<place>.json`: as in section 3. While an adventure of the game is played, only these maps exist.
- `art/`: pictures, named `jeu/<id>/<file>` wherever a picture is named (a map's `image`, a card's `image`, a sheet's `portrait`,
  `tokens.json`). `tokens.json`: `{"types": {...}, "noms": {...}}`, the game's creatures and people over `data/tokens.json`.
- With nobody ticked on the screens, a game's adventure is played by the sheets made for that game, and the table's own
  adventures by the others.
A second game needs no code: a new folder. A rule the table itself must keep for a game (the way it keeps concentration for the
fifth edition) is code, in `server/`, behind `Table.game`.

## 6. Before you say it is done

- `node --check` on every JS file you touched; `python -m py_compile` on every Python file.
- The tests: `python tools/run_tests.py` (the fast ones: pure Python on the rules and the data, no server, no model, a few
  seconds). It prints PASS or FAIL per test and a summary, and exits with 1 on a failure. They run on every push and pull
  request (`.github/workflows/tests.yml`). A rule you add to the code (`server/rules.py`, `server/tactical.py`...) gets a check
  in one of them, or in a new `bench/<name>_test.py` that prints `RESULT PASS` / `RESULT FAIL` and is listed in `FAST` of
  `tools/run_tests.py`.
- Start a test table on another port, open the screen, play the part you changed (a character of the new class, the first scene
  of the new adventure), and look at the result; then stop the test table.
- `git status`: nothing from the person's books or from `data/games/`, no `.credentials`, no character sheets in what you commit.

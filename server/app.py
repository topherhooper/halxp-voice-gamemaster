"""Table server: serves the page over HTTPS on the LAN, transcribes the mic, runs the GM brain, voices its lines.

Run: python -m server.app   (from the repo root)
"""
import asyncio
import datetime as dt
import ipaddress
import os
import json
import re
import shutil
import secrets
import socket
import tempfile
import unicodedata
from contextlib import asynccontextmanager
from pathlib import Path

import uvicorn
from urllib.parse import quote
from fastapi import FastAPI, Form, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles

from . import names, accounts, backup, balance, content, engines, games, rules, shove, studio, tables, traps, treasure, tts
from .brain import Brain, ask as brain_ask
from .lights import Lights
from .campaign import Campaigns
from .items import Catalog
from .monsters import Bestiary
from .tactical import Board, _key as token_key
from .world import World

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
DATA = ROOT / "data"
# test instances keep their own sheets, so they never show up on the live table
CHAR_DIR = Path(os.environ["DND_CHARS"]) if os.environ.get("DND_CHARS") else DATA / "characters"
RUNTIME = ROOT / "runtime"
PORT = int(os.environ.get("DND_PORT", "8443"))
ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,40}$")
COMP_EN = {"Athlétisme": "Athletics", "Acrobaties": "Acrobatics", "Discrétion": "Stealth"}          # the checks a map's links may ask, for an English table


class Table:
    """One game in progress: the brain, the shared state, the connected screens."""

    def __init__(self, tid: str = "", settings: dict | None = None, folder: Path | None = None):
        """The family table when called bare; another table of the server when given its id, its settings and its folder."""
        self.id, self.settings, self.folder = tid, names.settings(settings), folder
        self.free = self.settings["rules"] == "srd" if self.settings.get("rules") else content.FREE          # rules: the SRD only, or the table's books too
        self.char_dir = folder / "characters" if folder else CHAR_DIR
        self.brain: Brain | None = None
        self.state: dict = {"started": False, "scene": "", "combat": None, "hp": {}}
        self.clients: set[WebSocket] = set()
        self.devices: dict[WebSocket, dict] = {}   # per screen: {"sound": bool, "seat": [character names]}
        self.log_file: Path | None = None
        self.busy = asyncio.Lock()
        self.board = Board(DATA, WEB / "art")
        self.board.free = self.free
        self.game: dict | None = None        # another game than the fifth edition, when the adventure played belongs to one (server/games.py)
        self.world = World(DATA / "monde")           # the region map of a campaign: places, roads, journeys by stages
        self.bestiary = Bestiary(*content.books(DATA / "monstres.json", DATA / "monstres_mm.json", free=self.free))
        self.items = Catalog(*content.books(DATA / "objets_magiques.json", DATA / "objets_magiques_dmg.json", free=self.free))
        self.notes_due: list[str] = []       # item texts and answers to a look-up, sent with the next message too
        self.rule_notes: list[str] = []      # what the table's own rules decided (concentration, death saves), told to the GM with the next message
        self.given = treasure.fresh()
        self.foes: dict[str, dict] = {}        # the enemies' hit points: the GM's own ledger, never sent to a screen
        self.cast: set | None = None           # trial table: the characters of the running game
        self.sheets_due: list[dict] = []     # stat blocks the GM asked for by placing a creature: sent with the next message
        self.sheets_given: set[str] = set()
        self.foe_sheets: dict[str, str] = {}
        self.balance_told = None
        self.spots: dict[str, str] = {}       # the part of the place each character was last told to be in
        self.walkers: set[str] = set()
        self.walk_stamp = 0
        self.voice_cast: dict[str, str] = {}          # the voice the GM chose for a passing character, by name (tts.voice_for)
        self.lights = Lights(DATA / "lights.json" if not tid else DATA / "tables" / "aucune_lampe.json")          # the room's lamps answer to the family table only
        self.seq = 0
        self.campaigns = Campaigns(self.char_dir.parent / "campaigns")      # the table's own data, next to its character sheets
        self.campaign: dict | None = None                              # the campaign being played, None for a one-off game
        self.history: list[dict] = []                                  # what was said this game, for a screen that arrives or reloads

    def config(self) -> dict:
        """The server's settings (data/config.json), then this table's own choices over them."""
        try:
            cfg = names.settings(json.loads((DATA / "config.json").read_text(encoding="utf-8")))
        except (OSError, ValueError):
            cfg = {}
        if os.environ.get("DND_LANGUAGE"):                                       # a test table in another language
            cfg["language"] = os.environ["DND_LANGUAGE"]
        return {**cfg, **{k: v for k, v in self.settings.items() if k in ("model", "engine", "effort", "archivist", "language") and v}}

    def voice_file(self) -> Path:
        """The table's own choices of voices (Settings → Voices: engine, the narrator's voice, voices on or off), kept out of git."""
        if not self.folder and os.environ.get("DND_VOICE_CHOICES"):          # a test table keeps its own
            return Path(os.environ["DND_VOICE_CHOICES"])
        return (self.folder or DATA) / "voix_choix.json"

    def voice_choices(self) -> dict:
        try:
            got = json.loads(self.voice_file().read_text(encoding="utf-8"))
            return got if isinstance(got, dict) else {}
        except (OSError, ValueError):
            return {}

    @property
    def lang(self) -> str:
        """The language the table plays in: "fr" (the default) or "en"."""
        return "en" if str(self.config().get("language") or "fr").lower().startswith("en") else "fr"

    def note(self, msg: dict) -> None:
        """A line for the session's log only, sent to nobody."""
        if self.log_file:
            msg["ts"] = int(dt.datetime.now().timestamp() * 1000)
            with self.log_file.open("a", encoding="utf-8") as f:
                f.write(json.dumps(msg, ensure_ascii=False) + "\n")

    async def send(self, msg: dict, log: bool = True) -> None:
        if msg.get("type") in ("say", "player", "dice", "error"):
            msg["ts"] = int(dt.datetime.now().timestamp() * 1000)
            self.history = (self.history + [msg])[-600:]
        elif msg.get("type") == "reset":
            self.history = []
        if self.log_file and log:
            with self.log_file.open("a", encoding="utf-8") as f:
                f.write(json.dumps(msg, ensure_ascii=False) + "\n")
        for ws in list(self.clients):
            try:
                await ws.send_json(msg)
            except Exception:
                self.clients.discard(ws)

    async def presence(self) -> None:
        """Tell every screen how many devices play the sound and which characters are seated where."""
        devs = [d for ws, d in self.devices.items() if ws in self.clients]
        base = {"type": "presence", "screens": len(devs), "sound": sum(1 for d in devs if d.get("sound")),
                "seated": sorted({n for d in devs for n in d.get("seat", [])})}
        for ws in list(self.clients):            # each screen also learns which characters are played on the others
            others = {n for w, d in self.devices.items() if w is not ws and w in self.clients for n in d.get("seat", [])}
            try:
                await ws.send_json({**base, "taken": sorted(others)})
            except Exception:
                self.clients.discard(ws)

    def party(self) -> list[dict]:
        """The characters of the game: those ticked on the screens when the game starts, so that a player who is not there tonight
        does not play (all the sheets if nobody ticked anything)."""
        sheets = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(self.char_dir.glob("*.json"))]
        if self.cast is None:
            self.cast = {n for w, d in self.devices.items() if w in self.clients for n in d.get("seat", [])}
        if self.game or any(s.get("jeu") for s in sheets):          # one game at a table: a sheet made for another game does not play, even ticked
            sheets = [s for s in sheets if games.fits(s, self.game)]
        return [s for s in sheets if s.get("nom") in self.cast] or sheets

    def system_prompt(self, adventure_id: str) -> str:
        game = games.of_adventure(adventure_id)          # an adventure of another game is played with that game's rules, creatures and maps only
        parts = [content.gm_rules((ROOT / "prompts" / "gm_system.md").read_text(encoding="utf-8"), self.free)]
        if game:
            parts = [games.gm_rules(parts[0], game, self.lang)]
        adv = adventure_path(adventure_id, self.lang)
        if adv.exists():
            parts.append("# AVENTURE (secret du MJ, ne jamais lire tel quel aux joueurs)\n\n" + adv.read_text(encoding="utf-8"))
        if self.campaign:
            parts.append(self.campaigns.prompt_section(self.campaign))
        srd = DATA / "srd" / "monsters.md"
        if srd.exists() and not game:
            parts.append(srd.read_text(encoding="utf-8"))
        if self.bestiary.all and not game:
            parts.append(self.bestiary.prompt_section())
        if self.items.all and not game:
            parts.append(self.items.prompt_section())
        audio = json.loads((DATA / "audio_cues.json").read_text(encoding="utf-8"))
        parts.append("# REPÈRES AUDIO DISPONIBLES\n\n" + "\n".join(
            f"- {kind} : {', '.join(sorted(audio[kind]))}" for kind in ("ambience", "music", "sfx")))
        casting = tts.casting_section(self.lang, self.voice_choices())
        if casting:
            parts.append(casting)
        chars = self.party()
        if not game:
            parts.append(balance.prompt_section(chars))
            parts.append(treasure.prompt_section(chars))
        parts.append(self.board.prompt_section())
        if self.world.data:
            parts.append(self.world.prompt_section())
        if self.lights.enabled:
            parts.append(self.lights.prompt_section())
        if self.lang != "fr":                 # a table that plays in another language: the GM speaks it, what the screens read stays as written
            extra = ROOT / "prompts" / f"language_{self.lang}.md"
            if extra.exists():
                parts.append(extra.read_text(encoding="utf-8"))
            names = DATA / f"places_{self.lang}.json"
            if names.exists():                # an English voice never says a French place name: the GM says these, the code keeps its own
                parts.append("Place names to say (the French name on the left stays the one you write in tags and JSON):\n"
                             + "\n".join(f"- {fr} = {en}" for fr, en in json.loads(names.read_text(encoding="utf-8"))["names"].items()))
        units = str(self.config().get("units") or ("feet" if self.lang == "en" else "metres")).casefold()
        if units.startswith(("feet", "ft", "pied", "imperial")):          # the board counts in metres: the GM says feet out loud
            parts.append("# DISTANCES\n\nDis toutes les distances aux joueurs en pieds, comme les règles en anglais : 1,5 m = 5 pieds (une case), "
                         "9 m = 30 pieds, 18 m = 60 pieds, 36 m = 120 pieds. Les notes de la carte et les fiches comptent en mètres : convertis en parlant, "
                         "jamais dans les balises ni le JSON.")
        else:
            parts.append("# DISTANCES\n\nDis les distances en mètres (une case = 1,5 m), comme les notes de la carte.")
        life = WEB / "lifestyles.json"
        if life.exists() and not game:        # what each way of living means at the table (the players read the same cards on their sheet)
            d = json.loads(life.read_text(encoding="utf-8"))
            parts.append("# TRAINS DE VIE\n\nChaque fiche indique le `train_de_vie` choisi par le joueur. " + d["regle"] + " Fais-le sentir en ville : où le personnage dort, "
                         "qui le reçoit, ce qu'on lui confie, ce qui peut lui arriver la nuit. Au plus un avantage ou un désavantage ponctuel à un test social quand l'apparence compte. "
                         "Quand le groupe passe des jours en ville (un repos long en ville compte pour un jour), retire le prix de la bourse avec `argent` et dis-le en une phrase ; "
                         "si la bourse ne suffit pas, le personnage descend d'un cran et tu le lui dis. Un train de vie non précisé vaut Modeste.\n\n"
                         + "\n".join(f"- {t['nom']} ({t['prix']}) : {t['mj']}" for t in d["trains"]))
        parts.append("# PERSONNAGES DES JOUEURS\n\n" + (
            json.dumps(chars, ensure_ascii=False, indent=1) if chars else "Aucune fiche saisie : demande aux joueurs de se présenter."))
        return "\n\n".join(parts)

    async def start(self, adventure_id: str, campaign_id: str = "", campaign_name: str = "") -> None:
        sheets = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(self.char_dir.glob("*.json"))]
        if sheets and not any(games.fits(s, games.of_adventure(adventure_id)) for s in sheets):          # sheets, but none for this adventure's game
            return await self.send({"type": "error", "key": "server.no_hero", "text": "Aucune fiche pour le jeu de cette aventure : créez-en une d'abord."}, log=False)
        self.cast = None
        if self.brain:
            await self.brain.stop()
        cfg = self.config()
        self.campaign = self.campaigns.create(campaign_name, adventure_id) if campaign_name.strip() else self.campaigns.load(campaign_id)
        if self.campaign:
            wanted, adventure_id = adventure_id, self.campaign.get("aventure") or adventure_id
            if wanted and wanted != adventure_id and adventure_id in follows(wanted):          # the next chapter: the campaign goes on with it, journal and all
                self.campaign["aventure"] = adventure_id = wanted
                self.campaigns.save(self.campaign)
            if self.campaign.get("en_cours"):          # the last session stopped without being closed: write its journal entry first
                await self.send({"type": "closing", "key": "server.journal_unclosed", "text": "La dernière séance n'avait pas été clôturée : le maître du jeu écrit son journal."}, log=False)
                await self.campaigns.close(self.campaign, model=cfg.get("archivist", "sonnet"))
        self.world.open(adventure_id, (self.campaign or {}).get("monde"))
        self.game = games.of_adventure(adventure_id)
        self.board.play(self.game)
        self.brain = Brain(self.system_prompt(adventure_id), model=cfg.get("model", "opus"), engine=cfg.get("engine"))
        if cfg.get("effort"):
            self.brain.extra = ["--effort", cfg["effort"]]
        journals = self.folder / "journaux" if self.folder else RUNTIME / "sessions"
        journals.mkdir(parents=True, exist_ok=True)
        self.log_file = journals / f"{dt.datetime.now():%Y%m%d-%H%M%S}.jsonl"
        self.history = []
        self.sheets_due, self.sheets_given, self.notes_due = [], set(), []
        self._conc, self.rule_notes = None, []          # the spells of tonight's sheets, and nothing decided yet
        self.foes = {}                       # the enemies' hit points: the GM's own ledger, never sent to a screen
        self.given = treasure.fresh()        # the treasure this chapter has handed out so far, against its budget
        self.foe_sheets, self.balance_told = {}, None          # which sheet each creature on the map has; the fight and party last weighed
        self.spots, self.walkers = {}, set()
        self.voice_cast = {}
        self.state = {"started": True, "scene": "", "combat": None, "hp": {}, "adventure": adventure_id, "carte": None,
                      "campagne": {"id": self.campaign["id"], "nom": self.campaign["nom"], "seance": len(self.campaign["seances"]) + 1} if self.campaign else None,
                      "monde": self.world.public()}
        if self.campaign:
            self.campaigns.begin(self.campaign, self.log_file)
        await asyncio.to_thread(backup.snapshot, self.char_dir, "debut")          # the sheets and the campaigns as they are when the game starts
        self.board.reset(self.party())
        await self.send({"type": "state", "state": self.state})
        await asyncio.gather(self.brain.start(), self.lights.snapshot(),
                             *([] if os.environ.get("DND_TTS") == "off" else [tts.warm_up()]))
        if self.campaign and self.campaign["seances"]:
            await self.play(f"(Début de la séance {len(self.campaign['seances']) + 1} de la campagne. Ouvre par un « Précédemment » de trois ou quatre phrases "
                            "tiré du journal, puis reprends exactement là où le groupe s'était arrêté : place la carte et les pions de ce lieu." + self.roll_call() + ")", who=None)
        else:
            await self.play("(Début de séance. Ouvre l'aventure : plante le décor de la première scène. Les personnages commencent reposés, comme après un repos long : "
                            "points de vie au maximum, tous les emplacements de sorts et toutes les capacités disponibles, quoi qu'il se soit passé dans une partie précédente.)", who=None)

    turn_no = 0                     # table messages so far: a roll asked for and never answered does not wait for ever

    def settle(self, who: str | None, roll: dict | None) -> bool:
        """A table message came in: which of the rolls asked for it answers. A roll answers the request it names (else the oldest one
        asked of that character), plain words answer everything asked of the speaker. The name is compared loosely, and the roll's own
        "qui" counts too. Requests three messages old are dropped, and so is an initiative once the fight has a turn."""
        jets = self.state.get("jets") or []
        if not jets:
            return False
        names = {str(n).casefold().strip() for n in (who, (roll or {}).get("qui")) if n}
        mine = [a for a in jets if str(a.get("qui", "")).casefold().strip() in names]
        gone = mine
        if roll and len(mine) > 1:
            label = str(roll.get("jet", "")).casefold()
            gone = [next((a for a in mine if str(a.get("jet", "")).casefold() and str(a.get("jet", "")).casefold() in label), mine[0])]
        fight = self.state.get("combat") if isinstance(self.state.get("combat"), dict) else {}
        stale = [a for a in jets if self.turn_no - int(a.get("t") or 0) >= 3 or (fight.get("tour") and "initiative" in str(a.get("jet", "")).casefold())]
        keep = [a for a in jets if not any(a is g for g in gone) and not any(a is x for x in stale)]
        if len(keep) == len(jets):
            return False
        self.state["jets"] = keep
        return True

    def table_rules(self, before) -> list[str]:
        """What the table keeps of the fifth edition's rules by itself after a change of state (concentration, death saving throws):
        nothing in another game, where the game master applies the rules he was given."""
        return [] if self.game else rules.on_state(self.state, before, self.turn_no, self.war_casters(), self.lang)

    def concentration_spells(self) -> dict:
        """The spells that need Concentration: the spell list's and the sheets' own (read once per game)."""
        if getattr(self, "_conc", None) is None:
            try:
                spells = json.loads((WEB / "spells.json").read_text(encoding="utf-8"))["sorts"]
            except (OSError, ValueError, KeyError):
                spells = []
            self._conc = rules.concentration_spells(spells, self.party())
        return self._conc

    def war_casters(self) -> set:
        """Characters with the War Caster feat: advantage on the saves that keep Concentration."""
        return {sh.get("nom") for sh in self.party() if re.search(r"mage de guerre|war caster", json.dumps(sh, ensure_ascii=False), re.I)}

    def roll_call(self) -> str:
        """Who is missing tonight and who is new, against the last session of the campaign: the GM must know, and play for those who are there."""
        last = (self.campaign["seances"][-1].get("etat_fin") or {}) if self.campaign and self.campaign["seances"] else {}
        every = {json.loads(p.read_text(encoding="utf-8")).get("nom") for p in self.char_dir.glob("*.json")}
        before = []                        # everybody who has played in this campaign so far, the last session first
        for s in reversed(self.campaign["seances"] if self.campaign else []):
            end = s.get("etat_fin") or {}
            before += [n for n in (end.get("joueurs") or [n for n in (end.get("pv") or {}) if n in every]) if n not in before]
        now = [c.get("nom") for c in self.party() if c.get("nom")]
        gone, new = [n for n in before if n not in now], [n for n in now if n not in before]
        if not before or not (gone or new):
            return ""
        out = f" La table n'est pas la même que la dernière fois : ce soir jouent {', '.join(now)}."
        if gone:
            out += (f" {', '.join(gone)} {'ne joue pas' if len(gone) == 1 else 'ne jouent pas'} ce soir (joueur absent) : dis en une phrase, dans le récit, pourquoi "
                    f"{'ce personnage reste' if len(gone) == 1 else 'ces personnages restent'} en retrait (une blessure à soigner, une garde à monter, une course au village), ne le fais ni parler ni agir, "
                    "ne lui demande aucun jet, ne pose pas son pion, et garde-lui sa part du butin et de l'expérience. Il reviendra à une autre séance.")
        if new:
            out += f" {', '.join(new)} {'rejoint' if len(new) == 1 else 'rejoignent'} le groupe ce soir : fais-{'le' if len(new) == 1 else 'les'} entrer dans l'histoire dès la première scène, en deux phrases."
        return out + (f" Ajuste toutes les rencontres à {len(now)} personnage{'s' if len(now) > 1 else ''} : le barème d'équilibrage ci-dessus compte déjà ceux qui sont là, "
                      "et ce que l'aventure écrit « par personnage » se compte sur eux seuls.")

    def keep_purses(self, purses: dict) -> None:
        """Write the coins the GM just changed into the character files, so they are there next session."""
        gained = 0.0
        for path in self.char_dir.glob("*.json"):
            try:
                sheet = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            coins = purses.get(sheet.get("nom"))
            if isinstance(coins, dict):
                before = treasure.gold(sheet)
                for k in ("po", "pa", "pc"):
                    if isinstance(coins.get(k), (int, float)) and coins[k] >= 0:
                        sheet[k] = int(coins[k])
                gained += treasure.gold(sheet) - before
                path.write_text(json.dumps(sheet, ensure_ascii=False, indent=1), encoding="utf-8")
        if gained >= 1 and not self.game:          # coins passed from one character to another gain nothing; coins spent give no room for more
            self.given["po"] += gained
            self.notes_due = [n for n in self.notes_due if not n.startswith('(butin')] + [treasure.line(self.party(), self.given)]          # told once, the latest count

    def trap_roll(self, who: str | None, roll: dict | None) -> list[str]:
        """A roll that answers a trap: a saving throw against it (damage and condition applied), a search that finds one, a Sleight of
        Hand that disarms a needle (or sets it off). Damage taken that way asks the Concentration save like any other."""
        if not roll:
            return []
        before = {"pv": dict(self.state.get("pv") or {}), "combat": self.state.get("combat")}
        lines = traps.on_roll(self.state, who, roll)
        if self.board.active:
            lines += self.board.search(str(roll.get("qui") or who or ""), traps.skill_of(roll.get("jet")), roll.get("total", roll.get("resultat")))
            lines += self.trap_sprung(tell=False)
        if lines:
            lines += self.table_rules(before)
            self.state["carte"] = self.board.public()
        return lines

    def trap_sprung(self, tell: bool = True) -> list[str]:
        """Traps the board saw go off: the table asks the saves and rolls the falls. Outside the GM's own turn (a player's walk), the
        GM is asked to narrate it at once."""
        if not self.board.sprung and not self.board.falls:
            return []
        before = {"pv": dict(self.state.get("pv") or {}), "combat": self.state.get("combat")}
        events, self.board.sprung = self.board.sprung, []
        falls, self.board.falls = self.board.falls, []
        level = traps.party_level(self.board.pcs)
        lines = [line for ev in events for line in traps.spring(self.state, ev, level, self.lang, self.turn_no)]
        lines += [line for name, metres, pc in falls if (line := traps.fall(self.state, name, metres, pc))]
        lines += self.table_rules(before)
        self.state["carte"] = self.board.public()
        if tell and lines and self.state.get("started"):
            self.rule_notes += lines
            asyncio.create_task(self.play("(Hors jeu : un piège vient de partir sur la carte. Raconte-le maintenant, d'après les règles tenues par la table "
                                          "ci-dessous : ne relance rien, la table a déjà demandé les sauvegardes et lancé les dégâts.)", who=None))
            return []
        return lines

    def walked(self, name: str) -> None:
        """A player has moved a character outside a fight. The GM only reads the map when somebody speaks, so a walk that should set
        something off (stepping towards the chest, into the water, through a door) would pass unseen: when a character ends up in
        another part of the place, the GM is told, a moment after the last move, and stays silent if nothing happens."""
        tok = self.board.tokens.get(token_key(name))
        if not tok or not self.state.get("started"):
            return
        spot = self.board._zone_name(tok) + self.board._stands(tok)
        if self.spots.get(name) == spot:
            return
        self.spots[name] = spot
        self.walk_stamp += 1
        stamp = self.walk_stamp
        self.walkers.add(name)

        async def tell():
            await asyncio.sleep(2.5)                           # the others may still be moving: one note for the whole group
            if stamp != self.walk_stamp or self.state.get("combat") or not self.state.get("started"):
                return
            who, self.walkers = sorted(self.walkers), set()
            if not who:
                return
            await self.play(f"(Hors jeu, déplacement : {', '.join(who)} {'vient' if len(who) == 1 else 'viennent'} de se déplacer sur la carte, sans rien dire ; "
                            "regarde les positions ci-dessous. Si ce déplacement déclenche quelque chose prévu par l'aventure ou par la scène (une créature qui guettait, "
                            "un piège, quelqu'un qui remarque le groupe, un détail qu'on voit de près), joue-le maintenant. Sinon ne dis rien du tout : réponds seulement `[ETAT] {}`.)",
                            who=None)
        asyncio.create_task(tell())

    async def climb(self, name: str, index, cell) -> None:
        """A player takes a link of the map (down a ladder, up a drainpipe, into the alley): the board moves the character to the other
        map (server/tactical.py climb). A check is asked first when the link has one (answered in link_roll). A fall is rolled here.
        Outside a fight the GM is told at once; in a fight, with the next message."""
        res = self.board.climb(name, index, cell)
        if res.get("ask"):
            a = res["ask"]
            en = self.lang == "en"
            comp = COMP_EN.get(a["comp"], a["comp"]) if en else a["comp"]
            what = (f"climb {'down' if a['bas'] else 'up'} {a['en']}" if en else f"{'descendre' if a['bas'] else 'monter'} par {a['nom']}")
            ask = {"qui": name, "jet": f"{comp} (DC {a['dd']}): {what}" if en else f"{comp} (DD {a['dd']}) : {what}", "de": "d20", "t": self.turn_no,
                   "regle": "lien", "dd": a["dd"], "comp": a["comp"], "lien": a["lien"], "case": a["case"], "lieu": a["lieu"]}
            self.state["jets"] = [x for x in self.state.get("jets") or [] if not (x.get("regle") == "lien" and x.get("qui") == name)] + [ask]
        lines = self.trap_sprung(tell=False) if res.get("ok") and not res.get("ask") else []
        self.state["carte"] = self.board.public()
        await self.send({"type": "state", "state": self.state}, log=False)
        if res.get("ok") and not res.get("ask"):
            self.told_climb(lines)

    async def shove(self, ws: WebSocket, name: str, target: str, choice: str) -> None:
        """A player's Shove (server/shove.py): the table rolls the target's save, shows it like any roll, pushes the token or lays it
        Prone, rolls what a fall or a trap does, and tells the GM: at once outside a fight, with the next message in one."""
        sheet = next((s for s in self.board.pcs if s.get("nom") == name), None)
        if not sheet or not self.board.active:
            return
        before = {"pv": dict(self.state.get("pv") or {}), "combat": self.state.get("combat")}
        beast_of = lambda n: self.bestiary.find(self.foe_sheets.get(token_key(n), "")) or self.bestiary.find(n)          # noqa: E731
        res = shove.resolve(self.board, self.state, sheet, target, choice, beast_of, self.foes, self.lang, self.turn_no)
        if not res.get("ok"):
            await ws.send_json({"type": "shove", "nom": name, "refused": res.get("reason"), "size": res.get("size")})
            return
        lines = res["lines"] + self.table_rules(before)
        self.note({"type": "shove", "who": name, "target": target, "choice": choice, "how": res.get("how"), "roll": res["roll"]})
        self.seq += 1
        await self.send({"type": "dice", "seq": self.seq, "roll": res["roll"]})
        self.state["carte"] = self.board.public()
        self.seq += 1
        await self.send({"type": "state", "state": self.state, "seq": self.seq}, log=False)          # the token moves once the die is seen
        self.rule_notes += lines
        if self.state.get("started") and not self.state.get("combat"):
            asyncio.create_task(self.play("(Hors jeu, carte : un personnage vient d'en bousculer un autre. Raconte-le en une ou deux phrases, d'après les règles "
                                          "tenues par la table ci-dessous : ne relance rien, la table a déjà lancé la sauvegarde, déplacé le pion et lancé la chute.)", who=None))

    def told_climb(self, lines: list[str]) -> None:
        """The GM hears of a climb: at once outside a fight (it narrates it, or what it sets off), else with the next message."""
        self.rule_notes += lines
        if self.state.get("started") and not self.state.get("combat"):
            asyncio.create_task(self.play("(Hors jeu, carte : un personnage vient de passer d'un lieu à l'autre par un passage de la carte (échelle, gouttière, saut). "
                                          "Raconte-le en une ou deux phrases, avec ce que ça déclenche, d'après la carte et les règles tenues par la table ci-dessous : "
                                          "ne relance rien, la table a déjà lancé le test et la chute.)", who=None))

    def link_roll(self, who: str | None, roll: dict | None) -> list[str]:
        """The check a link asked (Athletics to climb the drainpipe) came in: the table weighs it and moves the character, or rolls its fall."""
        if not roll:
            return []
        name = str(roll.get("qui") or who or "")
        asked = next((a for a in self.state.get("jets") or [] if a.get("regle") == "lien" and a.get("qui") == name), None)
        label = rules.fold(roll.get("jet"))
        if not asked or not any(rules.fold(w)[:5] in label for w in (asked.get("comp") or "", COMP_EN.get(asked.get("comp") or "", ""), "test") if w):
            return []
        try:
            total = int(roll.get("total", roll.get("resultat")))
        except (TypeError, ValueError):
            return []
        self.state["jets"] = [a for a in self.state.get("jets") or [] if a is not asked]
        if self.board.where(name) != asked.get("lieu"):          # it went elsewhere meanwhile: the check is void
            return []
        res = self.board.climb(name, asked.get("lien"), asked.get("case"), total)
        if not res.get("ok"):
            return []
        lines = self.trap_sprung(tell=False)
        self.state["carte"] = self.board.public()
        return lines or [f"{name} : test de {asked.get('comp')} {total} contre DD {asked.get('dd')}, " + ("réussi." if res.get("passed") else "raté.")]

    def balance_line(self) -> str:
        """How hard the fight on the map is for the characters present now. Said once, and again whenever the creatures or the party
        change (a player joins or leaves, a level is gained)."""
        foes = []
        for key, t in self.board.tokens.items():
            if t["pj"] or t.get("neutre"):
                continue
            beast = self.bestiary.find(self.foe_sheets.get(key, ""))
            foes.append((t["nom"], beast["nom"] if beast else None, int(beast["xp"]) if beast else None))
        sheets = self.board.pcs
        if not foes or not sheets or self.game:          # another game has no encounter budget here
            self.balance_told = None
            return ""
        now = (tuple(sorted(f[0] for f in foes)), tuple(sorted((str(s.get("id") or s.get("nom")), balance.level(s)) for s in sheets)))
        if now == self.balance_told:
            return ""
        self.balance_told = now
        return balance.line(sheets, foes)

    def look_up(self, names) -> None:
        """The GM asks to read a creature or an item: its text goes out with the next message from the table."""
        for name in names if isinstance(names, list) else []:
            if self.game:
                self.notes_due.append(f"{name} : ce jeu n'a pas de fiches à consulter, tout est dans ses règles et dans l'aventure.")
                continue
            beast, item = self.bestiary.find(str(name)), self.items.find(str(name))
            if beast and beast["nom"] not in self.sheets_given:
                self.sheets_given.add(beast["nom"])
                self.sheets_due.append(beast)
            elif item:
                self.notes_due.append(Catalog.sheet(item))
            elif not beast:
                self.notes_due.append(f"{name} : aucune fiche à ce nom. Vérifie l'orthographe dans tes listes, ou improvise des chiffres raisonnables.")

    def keep_loot(self, loot: dict) -> bool:
        """Objects gained, used or lost go into the character files (their "inventaire"), so they show on the sheet and stay for next session."""
        changed, magic, plain = False, 0, 0          # what the whole party gains in this change: a thing handed to a friend gains nothing
        for path in self.char_dir.glob("*.json"):
            try:
                sheet = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            entries = loot.get(sheet.get("nom"))
            if not isinstance(entries, list):
                continue
            bag = [i for i in sheet.get("inventaire") or [] if isinstance(i, dict)]
            for entry in entries:
                if not isinstance(entry, dict) or not str(entry.get("nom") or "").strip():
                    continue
                name = str(entry["nom"]).strip()[:80]
                try:
                    count = int(entry.get("qte", 1))
                except (TypeError, ValueError):
                    count = 1
                found = self.items.find(str(entry.get("fiche") or ""))
                if found:
                    self.notes_due.append(Catalog.sheet(found))
                have = next((i for i in bag if str(i.get("nom", "")).casefold() == name.casefold()), None)
                if have is None and count <= 0:
                    continue
                if found or (have or {}).get("genre") == "magique":
                    magic += count
                else:
                    plain += count
                if have is None:
                    have = {"nom": name, "qte": count, "genre": "objet"}
                    bag.append(have)
                else:
                    have["qte"] = int(have.get("qte") or 1) + count
                if found:
                    have.update({"genre": "magique", "fiche": found["nom"], "harmonisation": found["harmonisation"]})
                detail = str(entry.get("detail") or "").strip()[:400]
                if detail or (found and not have.get("detail")):
                    have["detail"] = detail or Catalog.label(found)
                if str(entry.get("renomme") or "").strip():
                    have["nom"] = str(entry["renomme"]).strip()[:80]
                if have["qte"] <= 0:
                    bag.remove(have)
            sheet["inventaire"] = bag
            path.write_text(json.dumps(sheet, ensure_ascii=False, indent=1), encoding="utf-8")
            changed = True
        if (magic > 0 or plain > 0) and not self.game:          # things used, given away or lost give no room for more
            self.given["magiques"] += max(0, magic)
            self.given["ordinaires"] += max(0, plain)
            self.notes_due = [n for n in self.notes_due if not n.startswith('(butin')] + [treasure.line(self.party(), self.given)]          # told once, the latest count
        return changed

    async def join(self, name: str) -> None:
        """A screen sits down with a character that is not in the running game (a player arriving late, or coming back after leaving):
        the character joins it, gets its token next to the party and its hit points, and the GM brings it into the scene."""
        if not self.state.get("started") or not self.cast or name in self.cast:
            return
        sheet = next((json.loads(p.read_text(encoding="utf-8")) for p in sorted(self.char_dir.glob("*.json"))
                      if json.loads(p.read_text(encoding="utf-8")).get("nom") == name), None)
        if not sheet:
            return
        self.cast.add(name)
        await self.sheet_changed(sheet, None)

    async def leave(self, names: list[str]) -> None:
        """A player leaves the game while the others play on: the character goes out of the scene (its token off the map, out of the
        fight's order), its hit points and sheet are kept, and it may come back later by sitting down again."""
        if not self.state.get("started"):
            return
        if not self.cast:          # nobody was ticked at the start: everyone with a sheet was in the game
            self.cast = {s.get("nom") for s in self.party() if s.get("nom")}
        gone = [n for n in dict.fromkeys(names) if n in self.cast]
        if not gone:
            return
        for n in gone:
            self.cast.discard(n)
            self.board.pcs = [s for s in self.board.pcs if s.get("nom") != n]
            self.board.tokens.pop(token_key(n), None)
        for d in self.devices.values():
            d["seat"] = [x for x in d.get("seat", []) if x not in gone]
        fight = self.state.get("combat")
        their_turn = isinstance(fight, dict) and fight.get("tour") in gone
        if isinstance(fight, dict) and isinstance(fight.get("ordre"), list):
            fight["ordre"] = [x for x in fight["ordre"] if x not in gone]
        self.state["jets"] = [a for a in self.state.get("jets") or [] if a.get("qui") not in gone]
        self.state["carte"] = self.board.public()
        await self.send({"type": "state", "state": self.state})
        await self.presence()
        who = ", ".join(gone)
        await self.play(f"(Hors jeu : {who} {'quitte' if len(gone) == 1 else 'quittent'} la table pour ce soir ; les autres continuent. "
                        f"Fais-{'le' if len(gone) == 1 else 'les'} sortir de la scène en une ou deux phrases, naturellement (une course à faire, la garde du camp, "
                        "un éclaireur qui part devant), sans blessure ni mort ; ils pourront revenir plus tard."
                        + (f" C'était son tour de combat : passe au suivant dans l'ordre." if their_turn else "") + " Puis reprends où vous en étiez.)", who=None)

    async def sheet_changed(self, sheet: dict, before: dict | None) -> None:
        """A sheet created or edited while the game runs: the GM learns it at once, and a newcomer gets a token and hit points."""
        if self.cast and sheet.get("nom") not in self.cast:      # trial table: a sheet that is not in this game
            return
        new = self.board.sync_pc(sheet)
        name, top = sheet["nom"], int(sheet.get("pv_max") or 0)
        hp = dict(self.state.get("pv") or {})
        if top and name not in hp:
            hp[name] = {"pv": top, "max": top}
        elif top and hp[name].get("max") != top:               # a new maximum keeps the wounds already taken
            hp[name] = {"pv": max(0, top - (hp[name].get("max", top) - hp[name].get("pv", top))), "max": top}
        self.state["pv"] = hp
        self.state["carte"] = self.board.public()
        await self.send({"type": "state", "state": self.state})
        data = json.dumps(sheet, ensure_ascii=False)
        if new:
            note = (f"(Hors jeu : un nouveau joueur rejoint la table en cours de partie avec le personnage {name}. Sa fiche : {data}. "
                    "Son pion est déjà posé près du groupe. Fais-le entrer dans la scène en deux ou trois phrases, de façon naturelle, puis reprends où vous en étiez.)")
        else:
            note = (f"(Hors jeu : la fiche de {name} vient d'être modifiée, elle remplace l'ancienne : {data}. Ses points de vie sont maintenant "
                    f"{hp.get(name, {}).get('pv', '?')} sur {hp.get(name, {}).get('max', '?')}. Prends-en note. Réponds seulement « C'est noté pour {name}. », sans faire avancer l'histoire.)")
        await self.play(note, who=None)

    async def finish(self, save_as: str = "") -> None:
        """End a campaign session: the archivist writes the journal entry, then every screen goes back to the start panel.

        A one-off game ended with a name becomes a campaign first, so it can be taken up again later."""
        if getattr(self, "ending", False):            # several screens ask at once: one journal entry, not one each
            return
        self.ending = True
        try:
            await self._finish(save_as)
        finally:
            self.ending = False

    async def _finish(self, save_as: str = "") -> None:
        if not self.campaign and save_as.strip() and self.log_file:
            self.campaign = self.campaigns.create(save_as.strip()[:60], self.state.get("adventure") or "")
            self.campaign["monde"] = self.world.saved()
            self.campaigns.begin(self.campaign, self.log_file)
        campaign, end = self.campaign, {k: self.state.get(k) for k in ("pv", "etats", "emplacements", "argent", "lieu", "scene", "niveau", "moment")}
        seated = {n for d in self.devices.values() for n in d.get("seat", [])}          # who played tonight: shown on the list of games to take up again
        played = set(self.state.get("pv") or {})          # a character who had hit points in the game played, even if its screen left before the end
        end["joueurs"] = [s.get("nom") for s in self.party() if s.get("nom") and (not seated or s.get("nom") in seated or s.get("nom") in played)]
        if campaign:
            await self.send({"type": "closing", "key": "server.journal_writing", "text": "Le maître du jeu écrit le journal de la séance. Une minute environ."}, log=False)
            async with self.busy:                      # let a reply in progress finish, so the log is complete
                pass
            cfg = self.config()
            try:
                await self.campaigns.close(campaign, end, model=cfg.get("archivist", "sonnet"))
            except Exception as exc:                   # the session stays marked as open: it is summarised next time
                await self.send({"type": "error", "key": "server.journal_failed", "params": {"why": type(exc).__name__}, "text": f"Le journal n'a pas pu être écrit ({type(exc).__name__}). Il le sera à la prochaine ouverture de la campagne."})
        await self.reset()

    async def reset(self) -> None:
        """End the game in progress and bring every screen back to the start panel."""
        async with self.busy:
            if self.brain:
                await self.brain.stop()
            if self.state.get("started"):
                await asyncio.to_thread(backup.snapshot, self.char_dir, "fin")          # and as the game leaves them
            self.brain = None
            self.campaign = None
            self.log_file = None
            self.state = {"started": False, "scene": "", "combat": None, "hp": {}, "carte": None}
            self.world.data = None
            self.board.reset([])
            await self.lights.restore()
            await self.send({"type": "reset"})
            await self.send({"type": "state", "state": self.state})

    async def play(self, text: str, who: str | None, roll: dict | None = None) -> None:
        """One table message in, the GM's lines and cues out. Speech is generated in order, line by line."""
        if not self.brain:
            await self.send({"type": "error", "key": "server.not_started", "text": "La partie n'est pas commencée."})
            return
        async with self.busy:
            self.turn_no += 1
            ruled = [] if self.game else rules.on_roll(self.state, who, roll) + rules.on_cast(self.state, who or "", text, roll, self.concentration_spells())
            ruled += self.link_roll(who, roll) + self.trap_roll(who, roll)
            self.rule_notes += ruled
            if self.settle(who, roll) or ruled:                # that player answered, or the request is too old: it goes away
                await self.send({"type": "state", "state": self.state}, log=False)
            combat = self.state.get("combat")
            if who and combat and str(combat.get("tour", "")).casefold() == who.casefold() and text.strip().casefold().startswith(("je termine mon tour", "i end my turn")):
                combat["fini"] = who            # ended, whatever the GM does with the turn marker next: the screens stop saying it is that character's turn
                await self.send({"type": "state", "state": self.state}, log=False)
            if who is not None:
                await self.send({"type": "player", "who": who, "text": text, **({"roll": roll} if roll else {})})
            await self.send({"type": "thinking", "on": True})
            message = f"[{who}] {text}" if who else text
            if self.world.data:
                message += "\n" + self.world.note()
            if self.foes:                                    # the GM's ledger of the enemies' hit points, handed back each turn
                message += "\n(points de vie des ennemis, pour toi seul : " + ", ".join(
                    f"{n} {h.get('pv')}/{h.get('max', '?')}" for n, h in self.foes.items()) + ")"
            if self.board.active:
                message += "\n" + self.board.note()
                weighed = self.balance_line()
                if weighed:
                    message += "\n" + weighed
            if self.rule_notes:                              # decided by the table's code: the GM tells it, he does not judge it again
                message += "\n(règles tenues par la table, à raconter telles quelles : " + " ".join(self.rule_notes) + ")"
                self.rule_notes = []
            if self.sheets_due or self.notes_due:            # the creatures placed and the texts asked for last turn, once
                message += "\n(fiches, pour toi seul :\n" + "\n".join([Bestiary.sheet(m) for m in self.sheets_due] + self.notes_due) + ")"
                self.sheets_due, self.notes_due = [], []
            dice = gm_dice()
            self.note({"type": "gm_dice", "dice": dice})          # kept in the journal only: what really fell, to compare with what the GM wrote
            message += "\n" + dice
            pending: list[asyncio.Task] = []
            placed: list[dict] = []          # tokens the GM placed this turn, kept if the place changes afterwards
            async for ev in self.brain.turn(message):
                kind = ev["kind"]
                if kind == "say":
                    self.seq += 1
                    seq = self.seq
                    await self.send({"type": "say", "seq": seq, "speaker": ev["speaker"], "text": ev["text"]})
                    pending.append(asyncio.create_task(self._voice(seq, ev["speaker"], ev["text"], "combat" if self.state.get("combat") else None)))
                elif kind in ("ambience", "music", "sfx", "light"):
                    if kind in ("ambience", "music"):           # remembered, so a screen that reloads gets the scene's sound back
                        self.state["sons"] = {**(self.state.get("sons") or {}), kind: ev["id"]}
                    self.seq += 1
                    await self.send({"type": "cue", "seq": self.seq, "cue": kind, "id": ev["id"]})
                    # lights follow the GM's voice: the screen that plays the sound asks for them when its speech
                    # reaches the cue. With no such screen, change them right away.
                    if kind == "light" and not any(d.get("sound") for ws, d in self.devices.items() if ws in self.clients):
                        asyncio.create_task(self.lights.apply(ev["id"]))
                elif kind == "dice":
                    self.seq += 1
                    await self.send({"type": "dice", "seq": self.seq, "roll": ev["roll"]})
                elif kind == "ask":
                    ask = {k: str(v)[:80] for k, v in ev["ask"].items() if k in ("qui", "jet", "de", "avantage") and v}
                    ask["t"] = self.turn_no             # several rolls may be asked of one character at once (weapon damage, then the die of a curse)
                    if rules.asked_by_table(self.state, ask):          # the table already asks it, with its DC: not twice
                        continue
                    same = lambda a: a.get("qui") == ask.get("qui") and a.get("jet") == ask.get("jet")
                    self.state["jets"] = ([a for a in self.state.get("jets") or [] if not same(a)] + [ask])[-8:]
                    self.seq += 1            # numbered like speech: the screens show it when the voice gets there
                    await self.send({"type": "state", "state": self.state, "seq": self.seq})
                elif kind == "map":
                    first = not self.board.place          # the first map of the game: shown at once, not when the opening narration reaches it
                    if ev["patch"].get("lieu") and ev["patch"]["lieu"] != self.board.place:
                        placed.clear()
                    placed.extend(ev["patch"].get("pions") or [])
                    for pion in ev["patch"].get("pions") or []:
                        if isinstance(pion, dict) and pion.get("nom"):          # remembered for the weighing of the fight
                            named = pion.get("fiche") or balance.TYPES.get(token_key(pion.get("type") or ""))
                            if named:
                                self.foe_sheets[token_key(pion["nom"])] = str(named)
                        beast = self.bestiary.find(pion.get("fiche") or "") if isinstance(pion, dict) and not self.game else None
                        if beast and beast["nom"] not in self.sheets_given:
                            self.sheets_given.add(beast["nom"])
                            self.sheets_due.append(beast)
                    self.board.apply(ev["patch"])
                    self.trap_sprung()          # a trap set off by the GM: the table resolves it, and the GM narrates the outcome right after
                    self.state["carte"] = self.board.public()
                    self.seq += 1
                    await self.send({"type": "state", "state": self.state, **({} if first else {"seq": self.seq})})
                elif kind == "world" and self.world.data:
                    self.notes_due += ["(monde : " + n + ")" for n in self.world.apply(ev["patch"])]
                    self.state["monde"] = self.world.public()
                    if self.campaign:                           # where the party is and what it knows is kept as it goes, not only at the end
                        self.campaign["monde"] = self.world.saved()
                        self.campaigns.save(self.campaign)
                    self.seq += 1
                    await self.send({"type": "state", "state": self.state, "seq": self.seq})
                elif kind == "state":
                    if isinstance(ev["patch"].get("combat"), dict):                  # the GM says whose turn it is: an ended turn is over for good
                        ev["patch"]["combat"].pop("fini", None)
                        if isinstance(self.state.get("combat"), dict):
                            self.state["combat"].pop("fini", None)
                    if isinstance(ev["patch"].get("pv"), dict):                      # temporary hit points stay until the GM says otherwise
                        for name, h in ev["patch"]["pv"].items():
                            old = (self.state.get("pv") or {}).get(name)
                            if isinstance(h, dict) and "temp" not in h and isinstance(old, dict) and old.get("temp"):
                                h["temp"] = old["temp"]
                    for key in ("pv", "etats", "emplacements", "argent"):            # the GM sends only what changes: merge per name, an empty list clears
                        if isinstance(ev["patch"].get(key), dict):
                            merged = {**(self.state.get(key) or {}), **ev["patch"][key]}
                            ev["patch"][key] = {k: v for k, v in merged.items() if v not in (None, [], "")}
                    if isinstance(ev["patch"].get("argent"), dict):            # the purse is kept on the sheet itself: it survives the game
                        self.keep_purses(ev["patch"]["argent"])
                    if "niveau" in ev["patch"]:                                 # the level granted to the party: each screen then offers it
                        try:
                            ev["patch"]["niveau"] = min(20, max(1, int(ev["patch"]["niveau"])))
                        except (TypeError, ValueError):
                            del ev["patch"]["niveau"]
                    if "moment" in ev["patch"]:                                 # the time of day the players know: dawn, day, dusk, night, or nothing when they cannot tell
                        said = token_key(str(ev["patch"]["moment"] or ""))
                        ev["patch"]["moment"] = next((m for m in ("aube", "jour", "crepuscule", "nuit") if said.startswith(m[:4])), "")
                    self.look_up(ev["patch"].pop("fiches", None))
                    foes = ev["patch"].pop("ennemis", None)                     # taken out before anything reaches a screen or the journal
                    if isinstance(foes, dict):
                        for name, h in foes.items():
                            if isinstance(h, dict) and isinstance(h.get("pv"), (int, float)):
                                self.foes[str(name)[:60]] = {**self.foes.get(str(name)[:60], {}), **{k: h[k] for k in ("pv", "max") if isinstance(h.get(k), (int, float))}}
                            elif h is None:
                                self.foes.pop(str(name)[:60], None)
                    cast = ev["patch"].pop("voix", None)
                    if isinstance(cast, dict):
                        self.voice_cast.update({str(k)[:40]: str(v)[:40] for k, v in cast.items()})
                        ev["patch"]["voix"] = dict(self.voice_cast)             # kept in the state: the whole cast so far
                    loot = ev["patch"].pop("butin", None)
                    if isinstance(loot, dict) and self.keep_loot(loot):
                        await self.send({"type": "characters"}, log=False)      # every screen reloads the sheets
                    fight, was = ev["patch"].get("combat"), self.state.get("combat")
                    if isinstance(fight, dict) and isinstance(was, dict):      # a new turn sent alone keeps the order of the fight
                        ev["patch"]["combat"] = {**was, **{k: v for k, v in fight.items() if v not in (None, [], "")}}
                    before = {"pv": dict(self.state.get("pv") or {}), "combat": dict(was) if isinstance(was, dict) else None}
                    self.state.update(ev["patch"])
                    self.rule_notes += self.table_rules(before)          # concentration saves, death saves
                    if "combat" in ev["patch"] and not self.state.get("combat"):          # the fight is over: the ledger is closed
                        self.foes = {}
                    first = not self.board.place
                    if ev["patch"].get("lieu") and ev["patch"]["lieu"] != self.board.place:
                        # the place often arrives after the tokens of the new scene: put them back on the new map
                        self.board.apply({"lieu": ev["patch"]["lieu"], "pions": placed})
                    first = first and bool(self.board.place)          # the first map of the game is shown at once, not when the opening narration reaches it
                    self.state["carte"] = self.board.public()
                    self.seq += 1
                    await self.send({"type": "state", "state": self.state, **({} if first else {"seq": self.seq})})
                elif kind == "error":
                    await self.send({"type": "error", "text": ev["text"], **({"key": ev["key"]} if ev.get("key") else {})})
                elif kind == "end" and ev.get("cost_usd") is not None:
                    await self.send({"type": "meter", "cost_usd": ev["cost_usd"]})
            await self.send({"type": "thinking", "on": False})
            if pending:
                await asyncio.gather(*pending, return_exceptions=True)

    async def _voice(self, seq: int, speaker: str, text: str, mood: str | None = None) -> None:
        if os.environ.get("DND_TTS") == "off":       # long automated playtests: no voice quota spent
            await self.send({"type": "audio", "seq": seq, "speaker": speaker, "url": None})
            return
        try:
            path = await tts.synth(text, speaker, chosen=self.voice_cast.get(speaker), mood=mood, lang=self.lang, choices=self.voice_choices())
            await self.send({"type": "audio", "seq": seq, "speaker": speaker, "url": f"/tts/{path.name}"})
        except Exception as e:
            await self.send({"type": "audio", "seq": seq, "speaker": speaker, "url": None, "error": str(e)[:200]})


def adventure_path(adventure_id: str, lang: str = "fr", suffix: str = ".md") -> Path:
    """An adventure's file in the table's language (data/adventures/<lang>/), else the French one."""
    own = DATA / "adventures" / lang / f"{adventure_id}{suffix}"
    if not (DATA / "adventures" / f"{adventure_id}.md").exists():          # an adventure of another game (server/games.py)
        found = games.adventure_file(adventure_id, lang, suffix)
        if found:
            return found[1]
    return own if lang != "fr" and own.exists() else DATA / "adventures" / f"{adventure_id}{suffix}"


def gm_dice() -> str:
    """Real dice for the GM's secret rolls: the model must not make up its own numbers."""
    roll = lambda sides, n: ", ".join(str(secrets.randbelow(sides) + 1) for _ in range(n))
    return (f"(dés du MJ : d20 : {roll(20, 10)} ; d12 : {roll(12, 3)} ; d10 : {roll(10, 4)} ; "
            f"d8 : {roll(8, 6)} ; d6 : {roll(6, 8)} ; d4 : {roll(4, 4)})")


famille = Table()                    # the server's own table: its addresses, its files and its settings are what they always were
registry = tables.Registry(Path(os.environ["DND_TABLES_DIR"]) if os.environ.get("DND_TABLES_DIR") else DATA / "tables", lambda tid, chosen, folder: Table(tid, chosen, folder))
table = tables.Current(famille)      # in a request: the table the request is about (/t/<id>/...), else the family table
people = accounts.Accounts(registry.home)          # who signed in, and who belongs to which table (used only when DND_ACCOUNTS=on)
_whisper = None


def load_whisper():
    global _whisper
    if _whisper is None:
        from faster_whisper import WhisperModel
        try:
            _whisper = WhisperModel("large-v3", device="cuda", compute_type="float16")
        except Exception:
            _whisper = WhisperModel("small", device="cpu", compute_type="int8")
    return _whisper


def transcribe(path: str, lang: str = "fr") -> str:
    """Speech to text on the GPU, in the table's language; the model is loaded once at startup and kept."""
    segments, _ = load_whisper().transcribe(path, language=lang, beam_size=3, vad_filter=True,
                                            initial_prompt="Partie de Donjons et Dragons autour d'une table." if lang == "fr" else "A tabletop role-playing game around a table.")
    return " ".join(s.text.strip() for s in segments).strip()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Load the slow parts before anyone sits down: speech recognition and the voices.
    warm = [asyncio.create_task(asyncio.to_thread(load_whisper))]
    if os.environ.get("DND_TTS") != "off":
        warm.append(asyncio.create_task(tts.warm_up()))
    yield
    for t in warm:
        t.cancel()
    for t in (famille, *registry.live.values()):
        if t.brain:
            await t.brain.stop()
    await famille.lights.restore()


app = FastAPI(lifespan=lifespan)


OPEN = ("/api/health", "/api/me", "/api/mentions")          # what a stranger may ask of a server that has accounts


async def who_asks(request: Request, call_next):
    """A server with accounts: every request is tied to its account, and the table it is about lets in its members only."""
    account = people.who(request.cookies.get(accounts.COOKIE))
    request.state.account, request.state.role = account, ""
    path = request.url.path
    if request.method not in ("GET", "HEAD", "OPTIONS"):          # a page of another site must not act with this browser's session
        origin = request.headers.get("origin")
        if origin and origin.split("://", 1)[-1] != request.headers.get("host"):
            return JSONResponse({"detail": "origine refusée"}, 403)
    looks = request.method in ("GET", "HEAD")
    offer = path.startswith("/api/invitation/")          # an invitation is read by whoever holds its address, before signing in
    if path.startswith("/api/") and path not in OPEN and not (path == "/api/ecran" and not looks) and not (offer and looks):
        role = ""
        if account and path != "/api/tables" and not offer:
            role = people.role(table.id, account) if table.id else ("super_admin" if account["role"] == "super_admin" else "")
        if not role and looks and table.id and people.screen_of(request.cookies.get(accounts.SCREEN_COOKIE)) == table.id:
            role = "ecran"          # the shared screen of this table: it looks, it never writes
        if not account and role != "ecran":
            return JSONResponse({"detail": "connexion requise"}, 401)
        if not role and path != "/api/tables" and not offer:
            return JSONResponse({"detail": "vous n'êtes pas à cette table"}, 403)
        if role == "spectateur" and not looks:
            return JSONResponse({"detail": "un spectateur regarde la partie sans y toucher"}, 403)
        request.state.role = role
    return await call_next(request)


if accounts.ON:
    app.middleware("http")(who_asks)


def reads_books(request: Request) -> bool:
    """May this request see content taken from the table's books? Always on a server without accounts; else members of a table that plays them."""
    if not accounts.ON:
        return True
    account = getattr(request.state, "account", None)
    if not account:
        return False
    if table.id:
        return bool(people.role(table.id, account))
    return account["role"] == "super_admin" or any((registry.settings(t) or {}).get("rules") == "books" for t in people.tables_of(account))


@app.get("/")
async def index(request: Request):
    if not accounts.ON:
        return page("index.html")
    if not table.id:
        return FileResponse(WEB / "accueil.html")          # the front door: sign in, then one's tables
    if not people.role(table.id, request.state.account) and people.screen_of(request.cookies.get(accounts.SCREEN_COOKIE)) != table.id:
        return RedirectResponse(f"/?suite=/t/{table.id}/", 303)
    return page("index.html")


def page(name: str) -> Response:
    """A page of the screens, with the language of the table written in it (<html data-lang>): the screen takes it unless its player chose another."""
    text = (WEB / name).read_text(encoding="utf-8")
    return Response(text.replace('<html lang="fr">', f'<html lang="fr" data-lang="{table.lang}">', 1), media_type="text/html; charset=utf-8",
                    headers={"Cache-Control": "no-cache"})


@app.get("/l10n/{lang}.js")
async def l10n_table(lang: str):
    """The texts of the screens in one language, over the French ones (a text not translated yet shows in French), as a script
    the page loads before its own code."""
    if lang not in ("fr", "en"):
        raise HTTPException(404, "langue inconnue")
    texts = json.loads((WEB / "l10n" / "fr.json").read_text(encoding="utf-8"))
    if lang != "fr" and (WEB / "l10n" / f"{lang}.json").exists():
        texts.update({k: v for k, v in json.loads((WEB / "l10n" / f"{lang}.json").read_text(encoding="utf-8")).items() if v not in (None, "")})
    return Response("window.L10N_TABLE = " + json.dumps(texts, ensure_ascii=False) + ";\n", media_type="text/javascript; charset=utf-8",
                    headers={"Cache-Control": "no-cache"})


@app.get("/rejoindre/{token}")
async def open_invitation(token: str):
    """The address of an invitation: the front door shows what it offers, after sign-in if need be."""
    if not accounts.ON:
        raise HTTPException(404)
    return RedirectResponse("/?invitation=" + quote(token), 303)


@app.get("/api/invitation/{token}")
async def read_invitation(token: str):
    offer = people.invitation(token) if accounts.ON else None
    if not offer:
        raise HTTPException(410, "cette invitation n'est plus valable")
    return {"table": (registry.settings(offer["table_id"]) or {}).get("name", ""), "role": offer["role"], "par": offer["par"]}


@app.post("/api/invitation/{token}")
async def accept_invitation(token: str, request: Request):
    offer = people.accept(token, request.state.account) if accounts.ON else None
    if not offer:
        raise HTTPException(410, "cette invitation n'est plus valable")
    return {"table": offer["table_id"], "role": people.role(offer["table_id"], request.state.account)}


def master(request: Request) -> None:
    if not accounts.ON or not table.id:
        raise HTTPException(404)
    if request.state.role not in ("maitre", "super_admin"):
        raise HTTPException(403, "réservé au maître de table")


@app.get("/api/invitations")
async def list_invitations(request: Request):
    master(request)
    return people.invitations(table.id)


@app.post("/api/invitations")
async def new_invitation(body: dict, request: Request):
    """A link that lets friends in. It is shown once: the server keeps only its fingerprint."""
    master(request)
    try:
        token = people.invite(table.id, request.state.account, body.get("role") or "joueur", body.get("jours") or 7, body.get("usages") or 6)
    except (ValueError, TypeError) as e:
        raise HTTPException(400, str(e))
    return {"lien": f"https://{request.headers.get('host')}/rejoindre/{token}"}


@app.delete("/api/invitations/{short}")
async def revoke_invitation(short: str, request: Request):
    master(request)
    if not people.revoke(table.id, short):
        raise HTTPException(404)
    return {"ok": True}


@app.get("/api/qr")
async def qr(texte: str, request: Request):
    """A QR code of an address of this server (an invitation, the table), drawn here: nothing is sent to anyone else."""
    master(request)
    if not texte.startswith(f"https://{request.headers.get('host')}/") or len(texte) > 300:
        raise HTTPException(400)
    import io
    import qrcode
    import qrcode.image.svg
    out = io.BytesIO()
    qrcode.make(texte, image_factory=qrcode.image.svg.SvgPathImage, box_size=12, border=2).save(out)
    return Response(out.getvalue(), media_type="image/svg+xml")


@app.delete("/api/membres/{account_id}")
async def remove_member(account_id: int, request: Request):
    """The master takes someone off the table. Not themself: a table keeps a master."""
    master(request)
    if account_id == request.state.account["id"]:
        raise HTTPException(400, "le maître de table ne peut pas se retirer lui-même")
    people.leave(table.id, account_id)
    return {"ok": True}


@app.post("/api/ecran/code")
async def screen_code(request: Request):
    """A six-digit code, good for ten minutes, to type on the shared screen."""
    master(request)
    return {"code": people.screen_code(table.id), "minutes": accounts.CODE_SECONDS // 60}


@app.post("/api/ecran")
async def pair_screen(body: dict, request: Request):
    """The shared screen types its code and is tied to the table: it may look and follow the game, never write."""
    if not accounts.ON:
        raise HTTPException(404)
    got = people.pair(body.get("code"), request.client.host if request.client else "?")
    if not got:
        raise HTTPException(403, "code inconnu ou expiré")
    answer = JSONResponse({"table": got[0]})
    answer.set_cookie(accounts.SCREEN_COOKIE, got[1], max_age=accounts.SCREEN_DAYS * 86400, httponly=True, secure=True, samesite="lax", path="/")
    return answer


@app.delete("/api/ecran")
async def unpair_screens(request: Request):
    request.state.role = people.role(table.id, request.state.account) if table.id and request.state.account else ""
    master(request)
    return {"retires": people.unpair(table.id)}


@app.get("/auth/google/login")
async def sign_in(request: Request, suite: str = "/"):
    if not accounts.ON:
        raise HTTPException(404)
    if not people.configured():
        raise HTTPException(503, "la connexion Google n'est pas réglée sur ce serveur")
    return RedirectResponse(people.begin(f"https://{request.headers.get('host')}/auth/google/callback", suite), 303)


@app.get("/auth/google/callback")
async def signed_in(state: str = "", code: str = ""):
    if not accounts.ON:
        raise HTTPException(404)
    try:
        token, go = await people.finish(state, code)
    except ValueError as e:
        return RedirectResponse("/?erreur=" + quote(str(e)), 303)
    answer = RedirectResponse(go, 303)
    answer.set_cookie(accounts.COOKIE, token, max_age=accounts.SESSION_DAYS * 86400, httponly=True, secure=True, samesite="lax", path="/")
    return answer


@app.post("/auth/logout")
async def sign_out(request: Request):
    people.close_session(request.cookies.get(accounts.COOKIE))
    answer = JSONResponse({"ok": True})
    answer.delete_cookie(accounts.COOKIE, path="/")
    return answer


@app.get("/api/me")
async def me(request: Request):
    """Who is signed in on this browser. A server without accounts says so."""
    account = getattr(request.state, "account", None) if accounts.ON else None
    return {"comptes": accounts.ON, "google": accounts.ON and people.configured(),
            "compte": {k: account[k] for k in ("nom", "email", "role", "packs")} if account else None,
            "role": (people.role(table.id, account) or ("ecran" if people.screen_of(request.cookies.get(accounts.SCREEN_COOKIE)) == table.id else "")) if accounts.ON and table.id else ""}


@app.get("/api/membres")
async def table_members(request: Request):
    """Who sits at this table (a server with accounts, the table's master only)."""
    if not accounts.ON or not table.id:
        raise HTTPException(404)
    if request.state.role not in ("maitre", "super_admin"):
        raise HTTPException(403, "réservé au maître de table")
    return people.members_full(table.id)


def _config() -> dict:
    try:
        return json.loads((DATA / "config.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


@app.get("/api/health")
async def health():
    return {"ok": True, "stt_ready": _whisper is not None, "started": table.state.get("started", False), "brain": bool(table.brain and table.brain.alive),
            "trial": bool(os.environ.get("DND_ESSAI")), "lamp": {"available": table.lights.enabled, "active": not table.lights.paused},
            "language": table.lang, "edit": "free" if names.edit_free() else "locked", "content": "srd" if table.free else "books", "engine": engines.named(table.config().get("engine")).name,
            "table": table.id, "name": table.settings.get("name", ""), "tables": tables.MULTI, "accounts": accounts.ON}


@app.get("/static/{name}.json")
async def rules_file(name: str, request: Request):
    """The rules lists of the page. A free table (DND_CONTENT=srd) gets them sorted: only what the SRD 5.2.1 holds."""
    if not re.fullmatch(r"[a-z_]+", name) or not (WEB / f"{name}.json").exists():
        raise HTTPException(404)
    if not table.free and name in ("options", "subclass_levels", "class_levels", "class_features", "feat_abilities", "spells") and not reads_books(request):
        raise HTTPException(401 if not getattr(request.state, "account", None) else 403, "réservé aux joueurs de cette table")
    sorted_ = content.filtered(name, WEB, table.free)
    return FileResponse(WEB / f"{name}.json") if sorted_ is None else JSONResponse(sorted_)


@app.get("/static/art/livre/{name}")
async def book_art(name: str, request: Request):
    """Pictures from the table's own books: a free table never shows them, and a server with accounts shows them to players of a table that has them."""
    path = WEB / "art" / "livre" / name
    if not reads_books(request):
        raise HTTPException(404)
    if table.free or not re.fullmatch(r"[\w.-]+", name) or not path.is_file():
        raise HTTPException(404)
    return FileResponse(path)


@app.get("/api/mentions")
async def mentions():
    """What a public version must print: the attribution the SRD's licence asks for."""
    return {"content": "srd" if table.free else "books", "srd": content.ATTRIBUTION}


@app.get("/api/tables")
async def list_tables(request: Request):
    """The tables of this server (only when it was started with DND_TABLES=multi). With accounts: one's own, and all of them for the server's owner."""
    if not tables.MULTI:
        raise HTTPException(404)
    if not accounts.ON:
        return registry.list()
    account = request.state.account
    mine = people.tables_of(account)
    return [dict(t, role=mine.get(t["id"], "super_admin")) for t in registry.list() if t["id"] in mine or account["role"] == "super_admin"]


@app.post("/api/tables")
async def create_table(body: dict, request: Request):
    """A new table with its own address, folder, rules and model. With accounts: its maker is its master, and the books' rules need the right to them."""
    if not tables.MULTI:
        raise HTTPException(404)
    account = request.state.account if accounts.ON else None
    body = names.settings(body)
    if account and (body.get("rules") or "srd") == "books" and not names.has_books(account["packs"]):
        raise HTTPException(403, "ces règles ne sont pas ouvertes à votre compte")
    try:
        if body.get("engine") and body["engine"] not in engines.ENGINES:
            raise ValueError(f"moteur inconnu : {body['engine']!r}")
        made = registry.create(body.get("name"), body.get("rules") or "srd", body.get("engine"), body.get("model"), body.get("effort"))
    except ValueError as e:
        raise HTTPException(400, str(e))
    if account:
        people.join(made["id"], account["id"], "maitre")
    return made


def table_code() -> str:
    code = os.environ.get("DND_TABLE_CODE", "")
    try:                                              # kept out of the repository: a line TABLE_CODE=... in .credentials
        for line in (ROOT / ".credentials").read_text(encoding="utf-8").splitlines():
            if line.strip().startswith("TABLE_CODE="):
                code = line.split("=", 1)[1].strip().strip("\"'")
    except OSError:
        pass
    return code


@app.post("/api/unlock")
async def unlock(body: dict):
    """The table master's code opens the free editing of the sheets on one screen (a line TABLE_CODE=... in .credentials). The players' sheets
    follow the rules: what does not exist in the books is the GM's to invent, not theirs."""
    code = table_code()
    if not code:
        raise HTTPException(404, "aucun code de table n'est défini")
    if str(body.get("code") or "").strip() != code:
        raise HTTPException(403, "code refusé")
    return {"ok": True}


@app.get("/api/characters")
async def list_characters():
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted(table.char_dir.glob("*.json"))]


@app.put("/api/characters/{char_id}")
async def save_character(char_id: str, sheet: dict):
    if not ID_RE.match(char_id):
        raise HTTPException(400, "identifiant invalide")
    table.char_dir.mkdir(parents=True, exist_ok=True)
    sheet["id"] = char_id
    path = table.char_dir / f"{char_id}.json"
    try:
        before = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        before = None
    loaded, code = sheet.pop("_avant", None), str(sheet.pop("_code", None) or "").strip()
    if before and not names.edit_free() and not (code and code == table_code()):
        # A sheet that follows the rules: what the class, the level and the books decide is not changed by hand. The level goes up only
        # through « Monter de niveau », by one, to the level the GM granted in the game running (then everything that follows from it moves too).
        granted = int(table.state.get("niveau") or 0) if table.state.get("started") and str(table.state.get("niveau") or "").isdigit() else 0
        try:
            was, now = int(before.get("niveau") or 1), int(sheet.get("niveau") or 1)
        except (TypeError, ValueError):
            was, now = 0, -1
        if not (now == was + 1 and now <= granted):
            kept = ["niveau", "classe", "espece", "historique", "sauvegardes", "emplacements", "caracteristiques", "modificateurs", "pv_max", "maitrise"]
            if str(before.get("sous_classe") or "").strip():          # chosen once, at the level that gives it
                kept.append("sous_classe")
            for key in kept:
                if key in before:
                    sheet[key] = before[key]
                else:
                    sheet.pop(key, None)
        for key in ("po", "pa", "pc"):          # the purse is the GM's to change (purchases, loot), never the player's by hand (Alex, 20 Nov)
            if key in before:
                sheet[key] = before[key]
            else:
                sheet.pop(key, None)
    if isinstance(loaded, dict) and before:          # the table wrote the purse or the bag since this screen loaded the sheet: what the player did not change is the table's
        same = lambda a, b: json.dumps(a, sort_keys=True, ensure_ascii=False) == json.dumps(b, sort_keys=True, ensure_ascii=False)
        for key in ("po", "pa", "pc", "inventaire"):
            if key in loaded and key in before and same(sheet.get(key), loaded[key]):
                sheet[key] = before[key]
    path.write_text(json.dumps(sheet, ensure_ascii=False, indent=1), encoding="utf-8")
    asyncio.create_task(table.send({"type": "characters"}, log=False))      # every screen reloads the sheets
    if table.brain and sheet != before and sheet.get("nom"):
        asyncio.create_task(table.sheet_changed(sheet, before))
    return sheet


@app.delete("/api/characters/{char_id}")
async def delete_character(char_id: str):
    if not ID_RE.match(char_id):
        raise HTTPException(400, "identifiant invalide")
    path = table.char_dir / f"{char_id}.json"
    if not path.exists():
        raise HTTPException(404, "fiche introuvable")
    path.unlink()
    return {"deleted": char_id}


def custom_file() -> Path:
    return table.char_dir.parent / "custom_equipment.json"      # the table's own items, next to its character sheets


ITEM_KINDS = {"arme", "armure", "bouclier", "objet", "sort"}


def custom_items() -> list:
    try:
        return json.loads(custom_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []


@app.get("/api/equipment")
async def equipment():
    """Official SRD equipment, then the items this table added itself (flagged "maison")."""
    official = json.loads((WEB / "equipment.json").read_text(encoding="utf-8"))["objets"]
    return official + [dict(i, maison=True) for i in custom_items() if i["genre"] != "sort"]


@app.get("/api/spells")
async def spells():
    """Official SRD spells, then the spells this table added itself (flagged "maison")."""
    official = content.spells(json.loads((WEB / "spells.json").read_text(encoding="utf-8"))["sorts"], table.free)
    return official + [dict(i, maison=True) for i in custom_items() if i["genre"] == "sort"]


@app.put("/api/equipment/custom")
async def save_custom_item(item: dict):
    name = str(item.get("nom") or "").strip()[:80]
    if not name or item.get("genre") not in ITEM_KINDS:
        raise HTTPException(400, "il faut un nom et un genre (arme, armure, bouclier, objet, sort)")
    clean = {"nom": name, "genre": item["genre"], "cat": "Objet maison"}
    if item["genre"] == "sort":
        try:
            clean["niveau"] = min(9, max(0, int(item.get("niveau") or 0)))
            if item.get("zone_forme") in ("sphere", "cone", "ligne", "cube") and float(item.get("zone_taille") or 0) > 0:
                clean["zone"] = {"forme": item["zone_forme"], "taille": float(item["zone_taille"])}
        except (TypeError, ValueError):
            raise HTTPException(400, "le niveau et la taille de zone doivent être des nombres")
        clean["cat"] = "Sort maison"
        clean["classes"] = []
    for k in ("degats", "type", "proprietes", "carac", "dex", "detail"):
        if item.get(k):
            clean[k] = str(item[k]).strip()[:200]
    if item.get("ca") not in (None, ""):
        try:
            clean["ca"] = int(item["ca"])
        except (TypeError, ValueError):
            raise HTTPException(400, "la classe d'armure doit être un nombre")
    items = [i for i in custom_items() if (i["nom"].lower(), i["genre"] == "sort") != (name.lower(), clean["genre"] == "sort")] + [clean]
    custom_file().parent.mkdir(parents=True, exist_ok=True)
    custom_file().write_text(json.dumps(sorted(items, key=lambda i: i["nom"].lower()), ensure_ascii=False, indent=1), encoding="utf-8")
    return clean


@app.delete("/api/equipment/custom/{name}")
async def delete_custom_item(name: str):
    items = custom_items()
    kept = [i for i in items if i["nom"].lower() != name.lower()]
    if len(kept) == len(items):
        raise HTTPException(404, "objet introuvable")
    custom_file().write_text(json.dumps(kept, ensure_ascii=False, indent=1), encoding="utf-8")
    return {"deleted": name}


@app.get("/api/campaigns")
async def campaigns():
    """Campaigns of this table with their journal, for the start panel. Each session says who played in it: the characters of the table
    among the names it kept (an older session kept only the hit points, monsters included)."""
    sheets = {}
    for path in table.char_dir.glob("*.json"):
        try:
            c = json.loads(path.read_text(encoding="utf-8"))
            sheets[c.get("nom")] = {k: c.get(k) for k in ("nom", "joueur", "classe", "niveau", "espece", "portrait")}
        except (OSError, ValueError):
            pass
    out = table.campaigns.public()
    for c in out:
        for s in c["seances"]:
            s["joueurs"] = [sheets.get(n) or {"nom": n} for n in s.get("joueurs") or [] if n in sheets or (s.get("joueurs") and not sheets)]
    return out


@app.delete("/api/campaigns/{campaign_id}")
async def campaign_erase(campaign_id: str):
    """Take a saved game off the list (kept aside, see Campaigns.shelve). Not the one being played."""
    if table.campaign and table.campaign.get("id") == campaign_id:
        raise HTTPException(409, "cette partie est en cours")
    if not table.campaigns.shelve(campaign_id):
        raise HTTPException(404, "partie inconnue")
    return {"ok": True}


def follows(adventure_id: str) -> list[str]:
    """The adventures this one can be the next chapter of ("Suite de : `id`, `id`" in its text)."""
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,80}", adventure_id or ""):
        return []
    path = adventure_path(adventure_id)
    if not path.exists():
        return []
    m = re.search(r"^Suite de : (.+)$", path.read_text(encoding="utf-8"), re.M)
    return re.findall(r"[a-z0-9][a-z0-9-]+", m.group(1)) if m else []


@app.get("/api/adventures")
async def adventures():
    out = []
    trial = bool(os.environ.get("DND_ESSAI"))
    for p in sorted((DATA / "adventures").glob("*.md"), key=lambda p: (not (trial and p.stem.startswith("essai-")), p.name)):          # the trial table offers its trial adventure first
        if p.stem.startswith("essai-") and not trial:      # trial adventures show on the trial table only
            continue
        first = adventure_path(p.stem, table.lang).read_text(encoding="utf-8").splitlines()[0].lstrip("# ").strip()
        try:          # what the players may read before choosing, with nothing of the plot: a hook, the length, the advised party
            card = json.loads(adventure_path(p.stem, table.lang, ".fiche.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            card = {}
        out.append({"id": p.stem, "title": first, "suite_de": follows(p.stem), "fiche": card})
    for game, stem in games.adventures():          # the adventures of the other games this table has: each card says which game it is
        if any(a["id"] == stem for a in out):
            continue
        lines = adventure_path(stem, table.lang).read_text(encoding="utf-8").splitlines()
        try:
            card = json.loads(adventure_path(stem, table.lang, ".fiche.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            card = {}
        out.append({"id": stem, "title": (lines[0] if lines else stem).lstrip("# ").strip(), "suite_de": follows(stem), "fiche": card,
                    "jeu": {"id": game["id"], "nom": game["nom"]}})
    return out


@app.get("/api/games")
async def other_games():
    """The other games this table has (data/games/): their names, their variants (tiers...) and the ready-made characters they offer."""
    return [games.public(g) for g in games.every()]


@app.post("/api/games/{game_id}/characters")
async def game_character(game_id: str, ask: dict):
    """A new character for another game, from one of its ready-made characters: {"modele": id, "variante": id, "nom": ..., "joueur": ...}."""
    game = games.get(game_id)
    name = " ".join(str(ask.get("nom") or "").split())
    if not game or not name:
        raise HTTPException(404 if not game else 400, "jeu inconnu" if not game else "il faut un nom")
    sheet = games.new_sheet(game, str(ask.get("modele") or ""), ask.get("variante"), name, str(ask.get("joueur") or ""))
    if not sheet:
        raise HTTPException(400, "ce personnage n'existe pas dans ce jeu")
    table.char_dir.mkdir(parents=True, exist_ok=True)
    base = re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()).strip("-")[:30] or "personnage"
    char_id, n = base, 1
    while (table.char_dir / f"{char_id}.json").exists():
        n += 1
        char_id = f"{base}-{n}"
    sheet["id"] = char_id
    (table.char_dir / f"{char_id}.json").write_text(json.dumps(sheet, ensure_ascii=False, indent=1), encoding="utf-8")
    asyncio.create_task(table.send({"type": "characters"}, log=False))
    return sheet


@app.get("/static/art/jeu/{game_id}/{name}")
async def game_art(game_id: str, name: str):
    """A picture of another game (data/games/<game>/art/): its maps, its cards, its portraits."""
    path = games.art_file(f"jeu/{game_id}/{name}")
    if not path:
        raise HTTPException(404)
    return FileResponse(path)


@app.get("/api/portraits")
async def portraits():
    """Portraits a player can pick for a character."""
    return sorted(p.name for p in (WEB / "art").glob("pj_*.jpg"))


def _studio_job(job_id: str) -> dict:
    job = studio.jobs.get(job_id)
    if not job:
        raise HTTPException(404, "cet essai n'existe plus")
    return job


async def _studio_words(details) -> str:
    """The player's words, put into English for the painter (it follows French badly). As written if that fails, or in the tests."""
    words = " ".join(str(details or "").split())[:300]
    if not words or os.environ.get("DND_ART") == "off":
        return words
    english = await brain_ask("You translate a short French description of a fantasy character's looks into plain English for an image "
                              "generator. Answer with the translation only, on one line, as a comma-separated list of visual traits. "
                              "No names, no comments.", words, model="haiku", timeout=40)
    return " ".join(english.split())[:400] or words


@app.post("/api/histoire")
async def story_help(ask: dict):
    """One turn of the assistant that helps a player write a character's story (sheet, tab Histoire): it asks a few short questions with
    ready-made answers, then writes the story. The page keeps the conversation and sends it whole each time."""
    sheet = ask.get("fiche") if isinstance(ask.get("fiche"), dict) else {}
    facts = "\n".join(f"- {k} : {str(sheet.get(k))[:300]}" for k in ("nom", "espece", "classe", "sous_classe", "niveau", "historique", "age", "apparence", "notes", "histoire") if sheet.get(k))
    talk = [m for m in ask.get("messages") or [] if isinstance(m, dict) and m.get("texte")][-20:]
    said = "\n".join(f"{'Assistant' if m.get('qui') == 'assistant' else 'Joueur'} : {str(m['texte'])[:1200]}" for m in talk)
    cfg = table.config()
    answer = await brain_ask((ROOT / "prompts" / "histoire.md").read_text(encoding="utf-8"),
                             f"La fiche du personnage :\n{facts or '- (presque vide)'}\n\nLa conversation jusqu'ici :\n{said or '(rien encore : pose ta première question)'}\n\nRéponds par l'objet JSON.",
                             model=cfg.get("assistant", "sonnet"), timeout=90)
    m = re.search(r"\{.*\}", answer or "", re.S)
    try:
        out = json.loads(m.group(0)) if m else {}
    except ValueError:
        out = {}
    if not isinstance(out, dict) or not (out.get("dire") or out.get("histoire")):
        raise HTTPException(502, "l'assistant n'a pas répondu")
    story = out.get("histoire")
    return {"dire": str(out.get("dire") or "")[:1500], "propositions": [str(x)[:200] for x in (out.get("propositions") or []) if x][:4] if not story else [],
            "histoire": str(story)[:3000] if story else None}


@app.post("/api/studio")
async def studio_create(ask: dict):
    """A portrait made for one character: a first try, from the sheet's species, class, sex and the player's own words."""
    return studio.create(ask.get("espece"), ask.get("classe"), ask.get("sexe"), await _studio_words(ask.get("details")))


@app.post("/api/studio/figurine")
async def studio_refigure(ask: dict):
    """Another figurine for the portrait the sheet has now, with the player's remarks; the portrait itself does not change."""
    job = studio.refigure(str(ask.get("portrait") or ""), ask.get("espece"), ask.get("classe"), ask.get("sexe"), await _studio_words(ask.get("details")))
    if not job:
        raise HTTPException(404, "portrait inconnu")
    return job


@app.get("/api/studio/{job_id}")
async def studio_state(job_id: str):
    return studio.public(_studio_job(job_id))


@app.post("/api/studio/{job_id}/refaire")
async def studio_redo(job_id: str, ask: dict):
    job = _studio_job(job_id)
    return studio.redo(job, ask.get("espece"), ask.get("classe"), ask.get("sexe"), await _studio_words(ask.get("details")))


@app.post("/api/studio/{job_id}/choisir/{n}")
async def studio_choose(job_id: str, n: int):
    return studio.choose(_studio_job(job_id), n)


@app.post("/api/studio/{job_id}/garder")
async def studio_keep(job_id: str):
    return studio.keep(_studio_job(job_id))


@app.delete("/api/studio/{job_id}")
async def studio_drop(job_id: str):
    studio.drop(_studio_job(job_id))
    return {"ok": True}


@app.get("/api/audio-cues")
async def audio_cues():
    return json.loads((DATA / "audio_cues.json").read_text(encoding="utf-8"))


MUSIC = Path(os.environ.get("DND_MUSIC") or ROOT / "audio" / "music")          # the house's music; candidates/ holds other pieces for the same moods
AMBIENCE = Path(os.environ.get("DND_AMBIENCE") or ROOT / "audio" / "ambience")          # the house's ambient loops, the same way
MUSIC_NOTES = Path(os.environ.get("DND_MUSIC_NOTES") or DATA / "musiques_avis.json")
MUSIC_OWN = Path(os.environ.get("DND_MUSIC_OWN") or MUSIC_NOTES.with_name("musiques_perso.json"))          # the pieces the table added itself (files, YouTube links): kept out of git
MUSIC_OWN_DIR = Path(os.environ.get("DND_MUSIC_OWN_DIR") or DATA / "musique_perso")          # their files: private, served only by /api/musics/fichier/ (never by /audio/)
SOUND_FAMILIES = DATA / "audio_families.json"          # the families of the panel, and for each id its name and when the GM plays it
SOUNDS = {"music": (lambda: MUSIC, "/audio/music", ""), "ambience": (lambda: AMBIENCE, "/audio/ambience", "amb:")}          # folder, address, prefix of the ids
MOODS = [("combat", "Combat"), ("boss", "Combat contre un grand adversaire"), ("tension", "Tension"), ("mystere", "Mystère"), ("triste", "Tristesse"), ("victoire", "Victoire")]
MUSIC_NAMES = {"epic": "Épique"}
MUSIC_WORDS = {"epic": "dans l'esprit des grandes musiques de films et de séries de fantasy : lente, cuivres graves, violoncelles, timbales, peu d'aigus",
               "combat_a": "aventure héroïque, thème aux cors et trompettes, orchestre complet", "combat_b": "escarmouche sombre, cordes graves et percussions, discrète sous la voix",
               "combat_c": "celtique rapide, violon, bodhran et flûte",
               "boss_a": "lent et lourd : cuivres graves, violoncelles, tambours de guerre ; le plus sombre et le plus régulier",
               "boss_b": "taïkos et timbales, cordes graves grondantes en boucle ; plus d'élan",
               "tension_a": "ostinato de marimba et piano, cordes pincées, balais sur la caisse",
               "tension_b": "trémolo d'altos et violoncelles, pizzicati, percussions douces ; la plus calme",
               "victoire_ace": "victoire solennelle, tubas, cors en sourdine, timbales et cordes graves ; sans cuivres brillants"}
MUSIC_FILES = {".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".m4a": "audio/mp4", ".wav": "audio/wav"}
MUSIC_MAX = 30 * 1024 * 1024
YT_ERRORS = {2, 100, 101, 150}          # the video does not exist, or its owner does not let it play on other sites: no use trying again
YT_ID = re.compile(r"^(?:https?://)?(?:www\.|m\.|music\.)?(?:youtube\.com/(?:watch\?(?:.*&)?v=|shorts/|embed/|live/)|youtu\.be/)([A-Za-z0-9_-]{11})(?:[?&#/].*)?$")


def _sound_kind(kind: str) -> str:
    if kind not in SOUNDS:
        raise HTTPException(404, "ni musique ni ambiance")
    return kind


def _music_notes_file() -> Path:
    return table.folder / "musiques_avis.json" if table.folder else MUSIC_NOTES          # another table of the server keeps its own choices


def _music_own_file() -> Path:
    return table.folder / "musiques_perso.json" if table.folder else MUSIC_OWN


def _music_own_dir() -> Path:
    """The files the table sent. They used to sit in audio/music/perso/, which /audio/ serves to anyone: moved once, on first use."""
    folder = table.folder / "musique_perso" if table.folder else MUSIC_OWN_DIR
    old = MUSIC / "perso" / table.id if table.id else MUSIC / "perso"
    if old.is_dir():
        for f in old.iterdir():
            if f.is_file() and f.suffix in MUSIC_FILES:
                folder.mkdir(parents=True, exist_ok=True)
                if not (folder / f.name).exists():
                    shutil.move(str(f), str(folder / f.name))
    return folder


def _read_json(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _music_notes() -> dict:
    """The table's yes and no on the pieces of the house. A new table of the server starts from the family's choices."""
    own = _music_notes_file()
    return _read_json(own if own.exists() else MUSIC_NOTES, {})


def _music_moods(kind: str = "music") -> list[tuple[str, str]]:
    """Every music (or ambience) the GM can call (data/audio_cues.json); the six first musics with their old names."""
    cues = _read_json(DATA / "audio_cues.json", {})
    if kind == "ambience":
        return [(m, label) for m, label in (cues.get("ambience") or {}).items() if m != "silence"]
    called = cues.get("music") or dict(MOODS)
    named = dict(MOODS)
    order = [m for m in named if m in called] + [m for m in called if m not in named and m != "silence"]
    return [(m, named.get(m) or called[m]) for m in order]


def _sort_of(p: dict) -> str:
    return p.get("sorte") or "music"          # the pieces added before the ambiences had one are music


def music_list(kind: str = "music") -> list[dict]:
    """Every piece of music (or ambient loop) of the table, mood by mood: the first one, the candidates beside it
    (<folder>/candidates/<mood>_*), then the table's own pieces (a file it sent, a YouTube link). "on": the table lets the game
    play it; "en_jeu": the game plays it (on, and not a link that would not play here). A mood with nothing on plays its first piece.
    The ids of the music are their file names; those of the ambiences start with "amb:" so the two never meet."""
    folder, url, prefix = SOUNDS[kind][0](), SOUNDS[kind][1], SOUNDS[kind][2]
    notes, own = _music_notes(), [p for p in _read_json(_music_own_file(), []) if _sort_of(p) == kind]
    moods = list(dict.fromkeys(m for m, _ in _music_moods(kind)))
    out = []
    for mood, label in dict(_music_moods(kind)).items():
        rows = []
        if (folder / f"{mood}.ogg").exists() or (folder / f"{mood}.mp3").exists():
            rows.append({"id": prefix + mood, "nom": "Version d'origine", "cle": "", "detail": "", "src": f"{url}/{mood}", "type": "maison", "origine": True})
        longer = [m for m in moods if m != mood and m.startswith(mood + "_")]          # "marche" must not take the pieces of "marche_feerique"
        tries = sorted(t for t in (folder / "candidates").glob(f"{mood}_*.ogg") if not any(t.stem.startswith(m + "_") or t.stem == m for m in longer)) if (folder / "candidates").is_dir() else []
        for t in tries:
            key = t.stem[len(mood) + 1:]
            letter, other = key.split("_")[0], "_" in key
            letter, nth = letter.rstrip("0123456789"), letter[len(letter.rstrip("0123456789")):]          # "epic2": the second piece of the epic family
            word = f"{mood}_{letter}" if f"{mood}_{letter}" in MUSIC_WORDS else letter if letter in MUSIC_WORDS else ""
            rows.append({"id": prefix + t.stem, "nom": f"{MUSIC_NAMES.get(letter) or (letter.upper() if len(letter) == 1 else letter.capitalize())}{' ' + nth if nth else ''}{' bis' if other else ''}",
                         "src": f"{url}/candidates/{t.stem}", "cle": word, "autre": other, "n": int(nth) if nth else 0, "lettre": letter, "type": "maison",
                         "detail": MUSIC_WORDS.get(word, "") + (" (autre moteur)" if other else "")})
        for r in rows:
            note = notes.get(r["id"], {})
            r.update(on=note.get("avis") == "oui", avis=note.get("avis"), commentaire=note.get("commentaire", ""), erreur="")
        prefix_t = f"/t/{table.id}" if table.id else ""          # an <audio> is not sent through the page's fetch: the table's address is in the link
        for p in own:
            if p.get("ambiance") != mood:
                continue
            row = {"id": p["id"], "nom": p.get("nom") or "", "cle": "", "detail": "", "type": p["type"], "on": bool(p.get("en_jeu")), "avis": None,
                   "commentaire": p.get("commentaire", ""), "erreur": p.get("erreur", "")}
            if p["type"] == "youtube":
                row.update(src=f"yt:{p['video']}:{p['id']}", lien=f"https://www.youtube.com/watch?v={p['video']}")
            else:
                row["src"] = f"{prefix_t}/api/musics/fichier/{p['fichier']}"
            rows.append(row)
        if rows and not any(r["on"] for r in rows):
            rows[0]["on"] = True
        playing = [r for r in rows if r["on"] and not r["erreur"]] or [r for r in rows if not r["erreur"]][:1]
        for r in rows:
            r.update(ambiance=mood, sorte=kind, titre=label, en_jeu=any(r["id"] == p["id"] for p in playing), choix=len(rows) > 1)
        out += rows
    return out


_CALLS: dict = {}
_CALL_WORDS = re.compile(r"\b(musiques?|music|ambiances?|ambiences?|lieux?|location|place|sons?|bruitages?|sfx|lumi[eè]res?|lights?)\b"
                         r"|\[(MUSIQUE|AMBIANCE|MUSIC|AMBIENCE):([a-z0-9_]+)\]", re.I)


def _calls_in(text: str) -> dict[str, set]:
    """The musics and ambiences an adventure's text asks for: "musique `tension` puis `combat`", "ambiance `taverne`", [MUSIQUE:id].
    In each sentence a backticked id belongs to the last of these words before it (a place, a light or a sound ends the run)."""
    out = {"music": set(), "ambience": set()}
    for line in text.splitlines():
        for part in re.split(r"(?<=[.;!?])\s+", line):
            kind, pos = None, 0
            for m in _CALL_WORDS.finditer(part):
                if m.group(2):
                    out["music" if m.group(2).upper() in ("MUSIQUE", "MUSIC") else "ambience"].add(m.group(3))
                    continue
                if kind:
                    out[kind].update(re.findall(r"`([a-z0-9_]+)`", part[pos:m.start()]))
                w = m.group(1).lower()
                kind, pos = ("music" if w.startswith(("music", "musique")) else "ambience" if w.startswith("ambi") else None), m.end()
            if kind:
                out[kind].update(re.findall(r"`([a-z0-9_]+)`", part[pos:]))
    return out


def _title_parts(title: str, lang: str) -> dict:
    m = re.match(r"^(.*?), chapitre (\d+)\s*:\s*(.+)$" if lang == "fr" else r"^(.*?), [Cc]hapter (\d+)\s*:\s*(.+)$", title)
    return {"serie": m.group(1), "chapitre": int(m.group(2)), "titre": m.group(3)} if m else {"serie": "", "chapitre": 0, "titre": title}


def adventure_calls() -> tuple[dict, dict]:
    """For each kind, each id: the adventures that call it; and each adventure's title in French and English (first line of its file).
    Read again when an adventure file changes."""
    files = sorted((DATA / "adventures").glob("*.md"))
    files = [p for p in files if not p.stem.startswith("essai-") or os.environ.get("DND_ESSAI")]          # trial adventures belong to the trial table
    stamp = tuple((p.name, p.stat().st_mtime) for p in files) + tuple((p.name, p.stat().st_mtime) for p in sorted((DATA / "adventures" / "en").glob("*.md")))
    if _CALLS.get("stamp") == stamp:
        return _CALLS["calls"], _CALLS["titles"]
    calls: dict = {"music": {}, "ambience": {}}
    titles = {}
    for p in files:
        en = DATA / "adventures" / "en" / p.name
        fr_text = p.read_text(encoding="utf-8")
        en_text = en.read_text(encoding="utf-8") if en.exists() else ""
        first = lambda text: (text.splitlines() or [""])[0].lstrip("# ").strip()
        titles[p.stem] = {"fr": _title_parts(first(fr_text), "fr"), "en": _title_parts(first(en_text) or first(fr_text), "en" if en_text else "fr")}
        for text in (fr_text, en_text):
            for kind, ids in _calls_in(text).items():
                for i in ids:
                    calls[kind].setdefault(i, [])
                    if p.stem not in calls[kind][i]:
                        calls[kind][i].append(p.stem)
    _CALLS.update(stamp=stamp, calls=calls, titles=titles)
    return calls, titles


def sound_categories(kind: str) -> dict:
    """The panel's families (data/audio_families.json) and every mood of this kind the GM can call: its family, its name and when
    the GM plays it, in French and English, and the adventures that call it. An id the file does not know goes to "autres"."""
    known = _read_json(SOUND_FAMILIES, {}).get(kind) or {}
    families = known.get("families") or []
    if not any(f["id"] == "autres" for f in families):
        families = families + [{"id": "autres", "fr": "Autres", "en": "Others"}]
    fams = {f["id"] for f in families}
    calls, titles = adventure_calls()
    cats = []
    for mood, label in _music_moods(kind):
        own = (known.get("cats") or {}).get(mood) or {}
        plain = {"nom": mood.replace("_", " ").capitalize(), "quand": label}
        used = calls[kind].get(mood, [])
        cats.append({"id": mood, "famille": own.get("famille") if own.get("famille") in fams else "autres",
                     "fr": own.get("fr") or plain, "en": own.get("en") or own.get("fr") or plain,
                     "aventures": [{"id": a, **titles[a]} for a in used if a in titles]})
    return {"families": families, "categories": cats}


def _music_may_change(request: Request) -> None:
    """With accounts, the table's master chooses its music; a table on the home wifi lets anyone at it choose, as for the other settings."""
    if accounts.ON and getattr(request.state, "role", "") not in ("maitre", "super_admin"):
        raise HTTPException(403, {"key": "master", "text": "réservé au maître de table"})


def _music_keep(notes: dict | None = None, own: list | None = None) -> None:
    if notes is not None:
        path = _music_notes_file()
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(notes, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if own is not None:
        path = _music_own_file()
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(own, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def _music_settle(kind: str, mood: str, notes: dict, own: list) -> None:
    """What the page shows becomes what is written: a mood that played its first piece by default now has it said yes to,
    so that switching another piece on does not switch the first one off behind the table's back."""
    for r in music_list(kind):
        if r["ambiance"] != mood or not r["on"]:
            continue
        if r["type"] == "maison" and notes.get(r["id"], {}).get("avis") != "oui":
            notes[r["id"]] = {"nom": r["nom"], "ambiance": mood, **({"sorte": kind} if kind != "music" else {}), "commentaire": r["commentaire"], **notes.get(r["id"], {}), "avis": "oui"}
        for p in own:
            if p["id"] == r["id"]:
                p["en_jeu"] = True


@app.get("/api/musics")
async def musics(request: Request, kind: str = "music"):
    """Every piece of one kind ("music" or "ambience"), mood by mood (see music_list), with the panel's families and moods
    (sound_categories). The header X-Music-Edit says whether this browser may change them."""
    kind = _sound_kind(kind)
    try:
        _music_may_change(request)
        edit = "1"
    except HTTPException:
        edit = "0"
    return JSONResponse({"pieces": music_list(kind), **sound_categories(kind)}, headers={"X-Music-Edit": edit})


@app.get("/api/music-tracks")
async def music_tracks(kind: str = "music"):
    """What the game plays for each mood (kind=ambience: each ambience): every piece that is on (the screens take them in turn).
    A file of the house without its ending (the screen tries .ogg then .mp3), a file the table sent with its ending, a YouTube video
    as yt:<video>:<piece>."""
    out: dict[str, list[str]] = {}
    for m in music_list(_sound_kind(kind)):
        if m["en_jeu"]:
            out.setdefault(m["ambiance"], []).append(m["src"])
    return out


def _music_piece(music: str) -> dict:
    found = next((m for kind in SOUNDS for m in music_list(kind) if m["id"] == music), None)
    if not found:
        raise HTTPException(404, "musique inconnue")
    return found


@app.post("/api/musics/{music}/avis")
async def music_note(music: str, body: dict):
    """Keep what the table says of one piece: "avis" ("oui", "non" or null) and "commentaire". Only the keys sent change.
    A piece of the table's own keeps only its comment here (it is switched on and off by /jeu)."""
    found = _music_piece(music)
    if body.get("avis") not in ("oui", "non", None) or not isinstance(body.get("commentaire", ""), str):
        raise HTTPException(400)
    if found["type"] != "maison":
        own = _read_json(_music_own_file(), [])
        for p in own:
            if p["id"] == music and "commentaire" in body:
                p["commentaire"] = body["commentaire"].strip()[:500]
        _music_keep(own=own)
        return {"ok": True}
    notes = _music_notes()
    note = {"avis": found["avis"], "commentaire": found["commentaire"], **{k: body[k] for k in ("avis", "commentaire") if k in body}}
    note["commentaire"] = (note["commentaire"] or "").strip()[:500]
    if note["avis"] or note["commentaire"]:
        notes[music] = {"nom": found["nom"], "ambiance": found["ambiance"], **({"sorte": found["sorte"]} if found["sorte"] != "music" else {}), **note}
    else:
        notes.pop(music, None)
    _music_keep(notes=notes)
    return {"ok": True}


@app.post("/api/musics/{music}/jeu")
async def music_switch(music: str, body: dict, request: Request):
    """Switch one piece on or off for the game ({"on": true|false}). The last piece on of a mood stays on."""
    _music_may_change(request)
    found, on = _music_piece(music), body.get("on")
    if not isinstance(on, bool):
        raise HTTPException(400)
    mood, kind = found["ambiance"], found["sorte"]
    if not on and found["on"] and sum(1 for m in music_list(kind) if m["ambiance"] == mood and m["on"]) <= 1:
        raise HTTPException(409, {"key": "last", "text": "la dernière musique en jeu d'une ambiance reste en jeu"})
    notes, own = _music_notes(), _read_json(_music_own_file(), [])
    _music_settle(kind, mood, notes, own)
    if found["type"] == "maison":
        notes[music] = {"nom": found["nom"], "ambiance": mood, **({"sorte": kind} if kind != "music" else {}), "commentaire": found["commentaire"], **notes.get(music, {}), "avis": "oui" if on else "non"}
    for p in own:
        if p["id"] == music:
            p["en_jeu"] = on
            if on:
                p.pop("erreur", None)          # switched on again: given another chance
    _music_keep(notes=notes, own=own)
    return {"ok": True, "pieces": [m for m in music_list(kind) if m["ambiance"] == mood]}


def _music_new(kind: str, mood: str, own: list) -> tuple[str, int]:
    if mood not in dict(_music_moods(kind)):
        raise HTTPException(404, "ambiance inconnue")
    mine = [p for p in own if p.get("ambiance") == mood and _sort_of(p) == kind]
    if len(mine) >= 40:
        raise HTTPException(400, {"key": "many", "text": "40 musiques ajoutées pour cette ambiance au plus"})
    n = 1 + max([int(p["id"].rsplit("_", 1)[1]) for p in mine if p["id"].rsplit("_", 1)[1].isdigit()] or [0])
    return (f"perso_{mood}_{n}" if kind == "music" else f"perso_amb_{mood}_{n}"), n


def _music_name(name, fallback: str) -> str:
    return " ".join(str(name or "").split())[:80] or fallback


def _music_add(kind: str, mood: str, piece: dict, own: list) -> dict:
    notes = _music_notes()
    _music_settle(kind, mood, notes, own)          # what played before keeps playing, the new piece joins it
    own.append({**piece, "sorte": kind} if kind != "music" else piece)
    _music_keep(notes=notes, own=own)
    return next(m for m in music_list(kind) if m["id"] == piece["id"])


@app.post("/api/musics/{mood}/fichier")
async def music_upload(mood: str, request: Request, fichier: UploadFile, nom: str = Form(""), kind: str = "music"):
    """A music file (or an ambient loop, kind=ambience) the table sends (mp3, ogg, m4a, wav; 30 MB at most), kept in the table's
    private folder (data/musique_perso/, or the folder of another table of the server) and played like the others."""
    _music_may_change(request)
    kind = _sound_kind(kind)
    ext = Path(fichier.filename or "").suffix.lower()
    if ext not in MUSIC_FILES:
        raise HTTPException(400, {"key": "type", "text": "fichier mp3, ogg, m4a ou wav seulement"})
    own = _read_json(_music_own_file(), [])
    pid, n = _music_new(kind, mood, own)
    folder = _music_own_dir()
    folder.mkdir(parents=True, exist_ok=True)
    path, size = folder / f"{'amb_' if kind == 'ambience' else ''}{mood}_{n}{ext}", 0
    head = b""
    with path.open("wb") as f:
        while chunk := await fichier.read(1 << 20):
            size += len(chunk)
            if size > MUSIC_MAX:
                f.close()
                path.unlink(missing_ok=True)
                raise HTTPException(413, {"key": "size", "text": "30 Mo au plus"})
            head = head or chunk[:16]
            f.write(chunk)
    sound = head[:3] == b"ID3" or (len(head) > 1 and head[0] == 0xFF and head[1] & 0xE0 == 0xE0) or head[:4] in (b"OggS", b"RIFF") or head[4:8] == b"ftyp"
    if size < 1000 or not sound:
        path.unlink(missing_ok=True)
        raise HTTPException(400, {"key": "sound", "text": "ce fichier n'est pas un son"})
    return _music_add(kind, mood, {"id": pid, "ambiance": mood, "type": "fichier", "fichier": path.name,
                                   "nom": _music_name(nom, Path(fichier.filename or "").stem.replace("_", " ")), "en_jeu": True}, own)


def _youtube_title(video: str) -> tuple[str, int]:
    """The title of a video, and YouTube's answer: 401 or 403 when its owner does not let other sites play it, 404 when it does not exist.
    0 when YouTube could not be asked (no internet): the link is kept, the screens will tell."""
    import urllib.error
    import urllib.request
    try:
        with urllib.request.urlopen(f"https://www.youtube.com/oembed?format=json&url=https%3A//www.youtube.com/watch%3Fv%3D{video}", timeout=6) as r:
            return str(json.loads(r.read().decode("utf-8")).get("title") or ""), 200
    except urllib.error.HTTPError as e:
        return "", e.code
    except Exception:
        return "", 0


@app.post("/api/musics/{mood}/lien")
async def music_link(mood: str, body: dict, request: Request, kind: str = "music"):
    """A YouTube link ({"lien", "nom"}): played on the screens that play the sound, through YouTube's own player.
    Spotify and Deezer links are refused for now: their players cannot be driven from the page without a paid account."""
    _music_may_change(request)
    kind = _sound_kind(kind)
    link = str(body.get("lien") or "").strip()
    if re.search(r"(^|[/.])(spotify\.com|deezer\.com|deezer\.page\.link|spoti\.fi)([/:]|$)", link, re.I):
        raise HTTPException(400, {"key": "streaming", "text": "Spotify et Deezer ne sont pas encore possibles : un lien YouTube ou un fichier"})
    m = YT_ID.match(link)
    if not m:
        raise HTTPException(400, {"key": "link", "text": "lien YouTube non reconnu"})
    own = _read_json(_music_own_file(), [])
    pid, _ = _music_new(kind, mood, own)
    title, status = await asyncio.to_thread(_youtube_title, m.group(1))
    if status in (401, 403):
        raise HTTPException(422, {"key": "embed", "text": "cette vidéo ne peut pas être jouée hors de YouTube (son auteur l'a refusé)"})
    if status in (400, 404):
        raise HTTPException(422, {"key": "missing", "text": "cette vidéo n'existe pas ou n'est pas publique"})
    return _music_add(kind, mood, {"id": pid, "ambiance": mood, "type": "youtube", "video": m.group(1),
                                   "nom": _music_name(body.get("nom"), title or f"YouTube {m.group(1)}"), "en_jeu": True}, own)


@app.delete("/api/musics/{music}")
async def music_remove(music: str, request: Request):
    """Take off one of the table's own pieces (its file goes too). The pieces of the house are switched off, never removed."""
    _music_may_change(request)
    own = _read_json(_music_own_file(), [])
    piece = next((p for p in own if p["id"] == music), None)
    if not piece:
        raise HTTPException(404, "seules les musiques ajoutées par la table s'enlèvent")
    if piece.get("fichier"):
        (_music_own_dir() / piece["fichier"]).unlink(missing_ok=True)
    _music_keep(own=[p for p in own if p["id"] != music])
    return {"ok": True}


@app.post("/api/musics/{music}/probleme")
async def music_trouble(music: str, body: dict):
    """A screen could not play a YouTube piece: YouTube's error code. Video gone or not allowed on other sites: the game stops
    asking for it and the list shows why; the table switches it on again to give it another try."""
    own = _read_json(_music_own_file(), [])
    code = body.get("code")
    for p in own:
        if p["id"] == music and p["type"] == "youtube" and code in YT_ERRORS:
            p["erreur"] = "introuvable" if code in (2, 100) else "integration"
            _music_keep(own=own)
            return {"ok": True, "marque": True}
    return {"ok": True, "marque": False}


@app.get("/api/musics/fichier/{name}")
async def music_file(name: str):
    """A file the table sent: under /api/, so it passes the table's checks (who_asks) like the rest of its data."""
    if not re.fullmatch(r"[a-z0-9_]{1,80}_\d{1,4}\.(mp3|ogg|m4a|wav)", name):
        raise HTTPException(404)
    path = _music_own_dir() / name
    if not path.is_file():
        raise HTTPException(404)
    return FileResponse(path, media_type=MUSIC_FILES[path.suffix])


VOICE_NOTES = Path(os.environ.get("DND_VOICE_NOTES") or DATA / "voix_avis.json")          # the table's yes or no on each voice, from the audition page (web/voix.html)
VOICE_LINES = {
    "MJ": "La brume monte du port, et quelque part sous vos pieds, quelque chose gratte.",
    "Maëlle": "Écoutez. Vingt pièces d'or chacun, et la cave est sûre avant ce soir.",
    "Corentin": "Je vous jure, ça grattait sous la trappe, toute la nuit, j'ai pas dormi !",
    "Ysolde": "Asseyez-vous, mon cœur. Personne ne monte au phare avant demain.",
    "Gwenaël": "La lumière. Il faut la lumière.",
    "Le Gardien": "Qui ose troubler ma veille ? Redescendez, ou la mer vous prendra.",
}
POOL_LINES = ["Halte ! Personne ne passe sans l'accord du capitaine.", "Trois pièces d'argent la nuit, la soupe est comprise.",
              "J'ai vu des lanternes dans la crique, mais je n'ai rien dit à personne.", "Vous cherchez des ennuis, étrangers ? Vous êtes au bon endroit.",
              "Ah, de mon temps, la marée ne montait pas si haut, ça non.", "Prenez ce que vous voulez, mais laissez-moi la vie sauve !"]


def voice_list() -> list[dict]:
    """Every voice the table uses or tries: the story's, the pool given to passing NPCs, then the candidates; each with its line and the table's word on it."""
    notes = json.loads(VOICE_NOTES.read_text(encoding="utf-8")) if VOICE_NOTES.exists() else {}
    out, n = [], 0
    for v in tts.cast():
        line = VOICE_LINES.get(v["role"]) or POOL_LINES[n % len(POOL_LINES)]
        n += v["pool"]
        out.append({"id": v["voice"], "nom": v.get("name") or v["voice"], "role": v["role"], "groupe": "reserve" if v["pool"] else "histoire", "phrase": line})
    seen = {v["id"] for v in out}
    out += [{"id": v["voice"], "nom": v["name"], "role": "", "groupe": "essai", "phrase": v["phrase"]} for v in tts.candidates() if v["voice"] not in seen]
    traits = {v["voice"]: v for v in tts.cast() + tts.candidates()}
    for v in out:
        t, note = traits[v["id"]], notes.get(v["id"], {})
        v.update(genre=t.get("genre", ""), age=t.get("age", ""), ton=t.get("ton", ""), avis=note.get("avis"), commentaire=note.get("commentaire", ""))
    return out


@app.get("/api/voices")
async def voices():
    return voice_list()


@app.get("/api/voices/{voice}/sample")
async def voice_sample(voice: str):
    found = next((v for v in voice_list() if v["id"] == voice), None)
    if not found:
        raise HTTPException(404)
    source = next(v for v in tts.cast() + tts.candidates() if v["voice"] == voice)
    path = await tts.synth(found["phrase"], found["role"] or "PNJ", {k: source[k] for k in ("voice", "settings", "rate", "pitch") if k in source})
    return FileResponse(path, media_type="audio/mpeg")


@app.post("/api/voices/{voice}/avis")
async def voice_note(voice: str, body: dict):
    """Keep what the table says of one voice: "avis" (yes "oui", no "non", or null to take it back) and "commentaire" (free words). Only the keys sent change."""
    found = next((v for v in voice_list() if v["id"] == voice), None)
    if not found or body.get("avis") not in ("oui", "non", None) or not isinstance(body.get("commentaire", ""), str):
        raise HTTPException(400)
    notes = json.loads(VOICE_NOTES.read_text(encoding="utf-8")) if VOICE_NOTES.exists() else {}
    note = {"avis": found["avis"], "commentaire": found["commentaire"], **{k: body[k] for k in ("avis", "commentaire") if k in body}}
    note["commentaire"] = (note["commentaire"] or "").strip()[:500]
    if note["avis"] or note["commentaire"]:
        notes[voice] = {"nom": found["nom"], "role": found["role"] or found["groupe"], "genre": found["genre"], "age": found["age"], **note}
    else:
        notes.pop(voice, None)
    VOICE_NOTES.write_text(json.dumps(notes, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return {"ok": True}


@app.get("/api/voice-setup")
async def voice_setup(request: Request):
    """Settings → Voices (web/voices.js): the engine, the named roles' voices, the pool's voices on or off (tts.setup), and whether
    this browser may change them (the table's master with accounts, anyone at a home table, as for the music)."""
    try:
        _music_may_change(request)
        edit = True
    except HTTPException:
        edit = False
    return {**tts.setup(table.lang, table.voice_choices()), "edit": edit}


@app.post("/api/voice-setup")
async def voice_setup_change(request: Request, body: dict):
    """One change: {"engine": "edge" | "eleven"}, {"role": role, "voice": pool voice name or "" for the adventure's own},
    {"voice": pool voice name, "on": bool}, or {"voice": pool voice name, "description": the table's words for it, "" for the
    platform's}. A game in progress hears it at once; the GM gets its new list of voices."""
    _music_may_change(request)
    lang, choices = table.lang, table.voice_choices()
    now = tts.setup(lang, choices)
    names = {p["name"] for p in now["pool"]}
    mine = choices.setdefault(lang, {}).setdefault(now["engine"], {})
    tell_gm = False
    if "engine" in body:
        if body["engine"] not in tts.ENGINES:
            raise HTTPException(400, {"key": "engine", "text": "moteur inconnu"})
        if body["engine"] == "eleven" and not now["eleven_key"]:
            raise HTTPException(400, {"key": "no_key", "text": "ELEVENLABS_API_KEY absent de .credentials"})
        choices["engine"], tell_gm = body["engine"], True
    elif "role" in body:
        role, name = body["role"], str(body.get("voice") or "")
        if role not in {r["role"] for r in now["roles"]} or (name and name not in names):
            raise HTTPException(400, {"key": "voice", "text": "voix ou rôle inconnu"})
        speakers = mine.setdefault("speakers", {})
        for other in [r for r, n in speakers.items() if n == name and r != role]:
            speakers.pop(other)                                  # one voice, one role
        if name:
            speakers[role] = name
        else:
            speakers.pop(role, None)
        tell_gm = True
    elif "voice" in body and isinstance(body.get("description"), str):
        name, said = body["voice"], " ".join(body["description"].split())[:240]
        if name not in names:
            raise HTTPException(400, {"key": "voice", "text": "voix inconnue"})
        desc = mine.setdefault("desc", {})
        default = next(p["default"] for p in now["pool"] if p["name"] == name)
        if said and said != default:
            desc[name] = said
        else:
            desc.pop(name, None)                                 # empty, or the platform's own words: back to them
        tell_gm = True
    elif "voice" in body and isinstance(body.get("on"), bool):
        name = body["voice"]
        if name not in names:
            raise HTTPException(400, {"key": "voice", "text": "voix inconnue"})
        off = set(mine.get("off") or [])
        (off.discard if body["on"] else off.add)(name)
        usual = [p for p in now["pool"] if not p["child"] and not p["role"] and p["name"] not in off]
        if not usual:
            raise HTTPException(400, {"key": "last", "text": "il faut au moins une voix pour les personnages de passage"})
        mine["off"], tell_gm = sorted(off), True
    else:
        raise HTTPException(400, {"key": "what", "text": "rien à changer"})
    path = table.voice_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(choices, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if tell_gm and table.state.get("started"):
        table.notes_due = [n for n in table.notes_due if not n.startswith("# VOIX DES")] + [tts.casting_section(lang, choices)]
    return {**tts.setup(lang, choices), "edit": True}


@app.get("/api/voice-setup/sample")
async def voice_setup_sample(who: str, engine: str = ""):
    """One line in the table's language, said by a voice of the pool (by name) or a named role's own voice."""
    lang = table.lang
    engine = engine if engine in tts.ENGINES else tts.setup(lang, table.voice_choices())["engine"]
    if engine == "eleven" and not tts.credential("ELEVENLABS_API_KEY"):
        raise HTTPException(400, {"key": "no_key", "text": "ELEVENLABS_API_KEY absent de .credentials"})
    voice = tts.setup_voice(lang, engine, who)
    if not voice:
        raise HTTPException(404)
    path = await tts.synth(tts.sample_line(lang, who), who, {k: voice[k] for k in ("voice", "settings", "rate", "pitch") if k in voice}, lang=lang, engine=engine)
    return FileResponse(path, media_type="audio/mpeg")


@app.post("/api/stt")
async def stt(audio: UploadFile):
    data = await audio.read()
    if len(data) < 2000:
        return {"text": ""}
    with tempfile.NamedTemporaryFile(suffix=".webm", delete=False, dir=RUNTIME) as f:
        f.write(data)
        tmp = f.name
    try:
        text = await asyncio.to_thread(transcribe, tmp, table.lang)
    finally:
        Path(tmp).unlink(missing_ok=True)
    return {"text": text}


@app.get("/tts/{name}")
async def tts_file(name: str):
    if not re.fullmatch(r"[0-9a-f]{20}\.mp3", name):
        raise HTTPException(404)
    path = tts.CACHE / name
    if not path.exists():
        raise HTTPException(404)
    return FileResponse(path, media_type="audio/mpeg")


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    role = ""
    if accounts.ON:          # a screen is let in by its account: a member of the table, or the server's owner for the server's own table
        account = people.who(ws.cookies.get(accounts.COOKIE))
        role = (people.role(table.id, account) if table.id else ("super_admin" if account and account["role"] == "super_admin" else "")) if account else ""
        if not role and table.id and people.screen_of(ws.cookies.get(accounts.SCREEN_COOKIE)) == table.id:
            role = "ecran"
        origin = ws.headers.get("origin")
        if not role or (origin and origin.split("://", 1)[-1] != ws.headers.get("host")):
            await ws.close(code=4401 if not account else 4403)
            return
    await ws.accept()
    table.clients.add(ws)
    await ws.send_json({"type": "state", "state": table.state})
    if table.history:
        await ws.send_json({"type": "history", "items": table.history})
    try:
        while True:
            msg = await ws.receive_json()
            kind = msg.get("type")
            if role in ("ecran", "spectateur") and kind not in ("hello", "light", "beat", "seen"):          # they follow the game: no seat, no word, no move
                continue
            if kind == "hello":
                seat = [str(n)[:40] for n in msg.get("seat", [])][:3] if role not in ("ecran", "spectateur") else []          # the characters chosen on this screen, each on one screen only
                screen = str(msg.get("id") or "")[:40]
                for w, d in list(table.devices.items()):           # the same screen coming back (page reloaded, connection half closed): its old seats are its own
                    if w is not ws and screen and d.get("id") == screen:
                        d["seat"] = []
                        table.clients.discard(w)
                take = {str(n)[:40] for n in msg.get("take") or []} & set(seat)          # "play it here": a seat left on a screen nobody is at any more is taken over
                for w, d in list(table.devices.items()):
                    lost = sorted(take & set(d.get("seat", []))) if w is not ws else []
                    if lost:
                        d["seat"] = [n for n in d["seat"] if n not in take]
                        try:
                            await w.send_json({"type": "seat", "refused": lost})
                        except Exception:
                            table.clients.discard(w)
                taken = {n for w, d in table.devices.items() if w is not ws and w in table.clients for n in d.get("seat", [])}
                if taken & set(seat):
                    await ws.send_json({"type": "seat", "refused": sorted(taken & set(seat))})
                    seat = [n for n in seat if n not in taken]
                table.devices[ws] = {"sound": bool(msg.get("sound")), "seat": seat, "id": screen}
                await table.presence()
                for name in seat:          # sitting down during a game with a character not in it: it joins
                    if table.state.get("started") and table.cast and name not in table.cast:
                        asyncio.create_task(table.join(name))
            elif kind == "leave":
                mine = table.devices.get(ws, {}).get("seat", [])
                asyncio.create_task(table.leave([str(n)[:40] for n in msg.get("noms") or [] if str(n) in mine]))
            elif kind == "start":
                asyncio.create_task(table.start(str(msg.get("adventure", "")), str(msg.get("campaign") or ""), str(msg.get("campaign_name") or "")))
            elif kind == "end":
                asyncio.create_task(table.finish(str(msg.get("campaign_name") or "")))
            elif kind == "move":
                # always answer with the real positions: a refused move snaps the token back on every screen
                turn = (table.state.get("combat") or {}).get("tour")              # in a fight a character moves on its own turn only
                if str(msg.get("nom", "")) in table.devices.get(ws, {}).get("seat", []) and (not turn or turn == msg.get("nom")):
                    # "saut": a long jump in a straight line; "elan": the screen saw a run-up of 3 m first (the full jump, else half)
                    if table.board.move_player(str(msg.get("nom", "")), msg.get("x"), msg.get("y"), bool(msg.get("saut")), msg.get("elan") is not False):
                        if table.board.sprung:
                            table.trap_sprung()
                        elif not turn:
                            table.walked(str(msg.get("nom", "")))
                table.state["carte"] = table.board.public()
                await table.send({"type": "state", "state": table.state}, log=False)
            elif kind == "climb":
                # down a ladder, up a drainpipe, into the alley: a character of this screen, outside a fight or on its own turn
                turn = (table.state.get("combat") or {}).get("tour")
                name = str(msg.get("nom", ""))
                if name in table.devices.get(ws, {}).get("seat", []) and (not turn or turn == name):
                    await table.climb(name, msg.get("lien"), msg.get("case"))
            elif kind == "shove":
                # Shove: a character of this screen, outside a fight or on its own turn, pushes or knocks down somebody in contact
                turn = (table.state.get("combat") or {}).get("tour")
                name = str(msg.get("nom", ""))
                if name in table.devices.get(ws, {}).get("seat", []) and (not turn or turn == name):
                    await table.shove(ws, name, str(msg.get("cible", ""))[:40], str(msg.get("choix", "")))
            elif kind == "aim":
                # a player aims a spell's area: previews go back to that screen only, a confirmed area is placed for everyone
                caster, target = str(msg.get("origine", ""))[:40], msg.get("cible")
                seen = (table.board.public() or {}).get("pions", [])
                if caster not in table.devices.get(ws, {}).get("seat", []) or not any(p["nom"] == caster and p["pj"] for p in seen):
                    continue
                area = {"nom": str(msg.get("nom", ""))[:40], "forme": msg.get("forme"), "taille": msg.get("taille")}
                mode = msg.get("mode")
                if mode == "soi":
                    area["centre"] = caster
                elif isinstance(target, list) and len(target) == 2 and all(isinstance(v, int) for v in target):
                    area.update({"origine": caster, "vers": target} if mode == "depuis" else {"centre": target})
                else:
                    continue
                if msg.get("confirme"):
                    table.board._set_effect(area)
                    table.state["carte"] = table.board.public()
                    await table.send({"type": "state", "state": table.state}, log=False)
                else:
                    await ws.send_json({"type": "aim", "cells": table.board.effect_cells(area)})
            elif kind == "light" and table.devices.get(ws, {}).get("sound"):
                asyncio.create_task(table.lights.apply(str(msg.get("id", ""))[:40]))
            elif kind == "lamp":                       # one lamp for the whole table: any screen may hand it to the game or take it back
                await table.lights.pause(not msg.get("on"))
                await table.send({"type": "lamp", "on": not table.lights.paused}, log=False)
            elif kind == "reset":
                asyncio.create_task(table.reset())
            elif kind == "beat" and table.devices.get(ws, {}).get("sound"):
                # the screen that plays the voice says which line it starts and ends: the silent screens show their subtitles with it
                try:
                    out = {"type": "beat", "seq": int(msg.get("seq")), "on": bool(msg.get("on"))}
                except (TypeError, ValueError):
                    out = None
                for other in [c for c in table.clients if c is not ws] if out else []:
                    try:
                        await other.send_json(out)
                    except Exception:
                        pass
            elif kind == "throw":
                # dice thrown by hand on one screen: the other screens replay the same gesture (the result comes after, with the player's message)
                num = lambda v, lo, hi: max(lo, min(hi, float(v))) if isinstance(v, (int, float)) and not isinstance(v, bool) else 0.0
                dice = [{"d": int(num(x.get("d"), 2, 100)), "v": int(num(x.get("v"), 1, 100))} for x in (msg.get("dice") or [])[:12] if isinstance(x, dict)]
                pair = lambda v, lo, hi: [num(v[0], lo, hi), num(v[1], lo, hi)] if isinstance(v, list) and len(v) == 2 else [0.0, 0.0]
                if dice:
                    out = {"type": "throw", "who": str(msg.get("who") or "")[:40], "dice": dice, "from": pair(msg.get("from"), 0, 1), "vel": pair(msg.get("vel"), -6, 6),
                           "seed": int(num(msg.get("seed"), 0, 2 ** 31))}
                    table.note({"type": "throw", "who": out["who"], "dice": dice, "screen": table.devices.get(ws, {}).get("seat")})
                    for other in [c for c in table.clients if c is not ws]:
                        try:
                            await other.send_json(out)
                        except Exception:
                            pass
            elif kind == "seen":
                # a screen says which faces it showed for somebody else's throw: kept in the log, to check that every screen sees the same dice
                ints = lambda v: [int(x) for x in v[:12] if isinstance(x, (int, float)) and not isinstance(x, bool)] if isinstance(v, list) else None
                table.note({"type": "seen", "who": str(msg.get("who") or "")[:40], "screen": table.devices.get(ws, {}).get("seat"), "sent": ints(msg.get("sent")),
                            "faces": ints(msg.get("faces")), **({"skipped": str(msg.get("skipped"))[:80]} if msg.get("skipped") else {})})
            elif kind == "say" and str(msg.get("text", "")).strip():
                seat = table.devices.get(ws, {}).get("seat", [])              # a screen speaks as its own character, or as the table
                roll = msg.get("roll") if isinstance(msg.get("roll"), dict) else None      # a die thrown on that screen, shown on the others
                if roll:
                    roll = {k: (v if isinstance(v, (int, float)) else str(v)[:60]) for k, v in roll.items() if k in ("qui", "jet", "de", "resultat", "bonus", "total")}
                speaker = str(msg.get("who") or "")
                asyncio.create_task(table.play(str(msg["text"]).strip()[:2000], speaker if speaker in seat else seat[0] if seat else "Table", roll))
    except WebSocketDisconnect:
        pass
    finally:
        table.clients.discard(ws)
        table.devices.pop(ws, None)
        await table.presence()


app.mount("/audio", StaticFiles(directory=ROOT / "audio"), name="audio")
app.mount("/static", StaticFiles(directory=WEB), name="static")


def lan_ip() -> str:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("192.168.1.1", 80))
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


def ensure_cert(ip: str) -> tuple[Path, Path]:
    """Self-signed certificate: browsers only give the microphone to HTTPS pages on the LAN."""
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import NameOID

    cert_dir = RUNTIME / "tls"
    cert_dir.mkdir(parents=True, exist_ok=True)
    cert_path, key_path, ip_path = cert_dir / "cert.pem", cert_dir / "server.key", cert_dir / "ip.txt"
    if cert_path.exists() and key_path.exists() and ip_path.exists() and ip_path.read_text() == ip:
        return cert_path, key_path
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "DND table")])
    now = dt.datetime.now(dt.timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
            .serial_number(x509.random_serial_number()).not_valid_before(now - dt.timedelta(days=1))
            .not_valid_after(now + dt.timedelta(days=825))
            .add_extension(x509.SubjectAlternativeName([
                x509.DNSName("localhost"), x509.IPAddress(ipaddress.ip_address("127.0.0.1")),
                x509.IPAddress(ipaddress.ip_address(ip))]), critical=False)
            .sign(key, hashes.SHA256()))
    key_path.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.TraditionalOpenSSL,
                                           serialization.NoEncryption()))
    cert_path.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    ip_path.write_text(ip)
    return cert_path, key_path


if __name__ == "__main__":
    ip = lan_ip()
    cert, key = ensure_cert(ip)
    print(f"Table DND : https://{ip}:{PORT}/  (local : https://localhost:{PORT}/)", flush=True)
    uvicorn.run(tables.prefixed(app, registry), host="0.0.0.0", port=PORT, ssl_certfile=str(cert), ssl_keyfile=str(key), log_level="warning")

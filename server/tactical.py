"""Tactical map: one painted map per place, a square grid, one token per creature.

The GM moves tokens by name with [CARTE] patches (a named zone, "next to X", or a cell). Players drag their own
tokens. The GM never tracks coordinates: before each turn it receives note(), the real positions and distances.
"""
import zlib
import heapq
from contextlib import contextmanager
import json
import random
import os
import unicodedata
from pathlib import Path

from . import games, traps, treasure

METRES_PER_CELL = 1.5
VOID_FALL_M = 9               # a creature shoved into the void of a map that says nothing of its depth: a fall of 9 m (3d6)


def _cell_of(v) -> list[int] | None:
    try:
        return [int(v[0]), int(v[1])] if isinstance(v, list) and len(v) == 2 else None
    except (TypeError, ValueError):
        return None


def _light_kind(text) -> str | None:
    """What a light is carried in, from the GM's word: a torch or a lantern (anything else is not said)."""
    t = _key(text or "")
    return "lanterne" if "lantern" in t or "lampe" in t else "torche" if "torch" in t or "flambeau" in t else None


def _carried_light(sheet: dict) -> str:
    """The light a character holds up in the dark: the lantern of its sheet if it has one, else a torch."""
    gear = " ".join(str(i.get("nom", "")) if isinstance(i, dict) else str(i) for i in sheet.get("inventaire") or []) + " " + str(sheet.get("equipement") or "")
    return "lanterne" if "lantern" in _key(gear) else "torche"


def _key(text: str) -> str:
    text = unicodedata.normalize("NFD", str(text)).encode("ascii", "ignore").decode().lower()
    return " ".join(text.replace("-", " ").replace("_", " ").split())


class Board:
    def __init__(self, data_dir: Path, art_dir: Path):
        self.maps_dir = self.own_maps = data_dir / "maps"
        self.art_dir = art_dir
        self.game: dict | None = None          # another game than the fifth edition is played (server/games.py): its maps, its token pictures
        self.tokens_file = data_dir / "tokens.json"
        self.pcs: list[dict] = []
        self.place: str | None = None
        self.map: dict | None = None
        self.tokens: dict[str, dict] = {}     # key -> {nom, x, y, img, pj, lamp, cache}
        self.effect: dict | None = None        # area of effect shown on the map: {nom, forme, cells, touches}
        self.things_file = data_dir / "objets_carte.json"
        self.objects: dict[str, dict] = {}    # the things of this place that change: key -> {nom, genre, x, y, w, h, etat, cache, angle, dx, dy, echelle, note}
        self.kept: dict[str, dict] = {}       # per place already visited in this game: its things as they were left
        self.alerts: list[str] = []           # what a move set off (somebody left an enemy's reach), told to the GM with the next note
        self.sprung: list[dict] = []          # traps that went off since the table last looked: {piege, objet, qui, pj, autres} (server/traps.py)
        self.falls: list[tuple] = []          # creatures the GM said fell, since the table last looked: (name, metres, is a character)
        self.memory: dict[str, set] = {}      # fog of war on a lit map: per place, every square the party has had in sight in this game
        self._sight: tuple = (None, None)     # (what the sight was worked out from, the squares in sight): worked out again only when that changes
        self.walks: dict[str, list] = {}      # the way each token walked in the last move, square by square, so that every screen shows the same walk
        self.leaps: set[str] = set()          # the tokens whose last move was a jump: the screens show it leaping in an arc, not walking
        # the other places where characters stand at the same time (one climbed down to the street, the others stayed on the roofs):
        # place -> {place, map, tokens, objects, effect}. The place of self.map is the one the GM plays; see climb()
        self.levels: dict[str, dict] = {}

    # ---- setup -------------------------------------------------------------------------------------------------
    @property
    def active(self) -> bool:
        return self.map is not None

    def catalog(self) -> dict:
        cat = json.loads(self.tokens_file.read_text(encoding="utf-8")) if self.tokens_file.exists() else {"types": {}, "noms": {}}
        free = getattr(self, "free", None)          # the table's own setting when it has one, else the server's
        book = self.tokens_file.with_name("aucun_livre.json" if (os.environ.get("DND_CONTENT") == "srd" if free is None else free) else "livre_pions.json")        # pieces from the table's own books, when they were imported
        if book.exists():
            more = json.loads(book.read_text(encoding="utf-8"))
            cat["types"] = {**{_key(k): v for k, v in more.get("types", {}).items()}, **cat.get("types", {})}
            cat["liste"] = more.get("liste", [])
        if self.game:          # the game's own creatures and people come first
            more = games.tokens(self.game)
            cat["types"] = {**cat.get("types", {}), **{_key(k): v for k, v in (more.get("types") or {}).items()}}
            cat["noms"] = {**cat.get("noms", {}), **{_key(k): v for k, v in (more.get("noms") or {}).items()}}
        return cat

    def play(self, game: dict | None) -> None:
        """The game the next adventure is played with: None for the fifth edition and the table's own maps."""
        self.game = game
        self.maps_dir = game["dir"] / "maps" if game else self.own_maps

    def _has(self, img: str) -> bool:
        """Whether a picture exists: in the table's art, or in a game's (jeu/<game>/<file>)."""
        return bool(games.art_file(img)) if str(img).startswith(games.ART) else (self.art_dir / img).exists()

    def reset(self, sheets: list[dict]) -> None:
        self.pcs = sheets
        self.sprung = []
        self.place, self.map, self.tokens, self.effect = None, None, {}, None
        self.objects, self.kept = {}, {}
        self.memory, self._sight, self.walks, self.leaps = {}, (None, None), {}, set()
        self.levels = {}

    # ---- things that change: chests, doors, trapdoors, levers, fires, furniture ------------------------------------
    def kinds(self) -> dict:
        """The kinds of things and their states (data/objets_carte.json)."""
        if getattr(self, "_kinds", None) is None:
            self._kinds = json.loads(self.things_file.read_text(encoding="utf-8"))["genres"] if self.things_file.exists() else {}
        return self._kinds

    def _state(self, o: dict) -> dict:
        return self.kinds().get(o["genre"], {}).get("etats", {}).get(o["etat"], {})

    def _picture(self, o: dict) -> str:
        """The picture of a thing in its state: its own version of it when the stock holds one (tonneau_b.png for tonneau.png), the common one otherwise."""
        img = self._state(o).get("img", "")
        if o.get("variante") and img:
            own = f"{img.rsplit('.', 1)[0]}_{o['variante']}.png"
            if (self.art_dir / "decor" / own).exists():
                img = own
        if o.get("face") and img:          # painted in perspective, it is never turned: it has one picture for each way it faces (chaise_s.png: its back to the south)
            own = f"{img.rsplit('.', 1)[0]}_{o['face']}.png"
            if (self.art_dir / "decor" / own).exists():
                img = own
        return img

    def _state_name(self, kind: str, wanted) -> str | None:
        """The state of that kind the GM meant: its exact name, or the same word without accents or its feminine ending."""
        states = self.kinds().get(kind, {}).get("etats", {})
        fold = lambda t: _key(t).rstrip("e")
        return next((n for n in states if n == wanted), None) or next((n for n in states if fold(n) == fold(wanted)), None)

    def _thing(self, spec: dict) -> dict | None:
        """A new thing from what a map or the GM says of it. Unknown kinds and squares off the map are refused."""
        kind = next((k for k in self.kinds() if _key(k) == _key(spec.get("genre") or "")), None)
        cell = spec.get("case")
        if not kind or not spec.get("nom") or not (isinstance(cell, list) and len(cell) == 2):
            return None
        size = spec.get("taille") if isinstance(spec.get("taille"), list) and len(spec.get("taille")) == 2 else self.kinds()[kind].get("taille", [1, 1])
        try:
            x, y, w, h = int(cell[0]), int(cell[1]), max(1, min(6, int(size[0]))), max(1, min(6, int(size[1])))
            look = {k: float(spec.get(k) or d) for k, d in (("angle", 0), ("dx", 0), ("dy", 0), ("echelle", 1))}
        except (TypeError, ValueError):
            return None
        if not (0 <= x and x + w <= self.map["cols"] and 0 <= y and y + h <= self.map["rows"]):
            return None
        cells = [(x + i, y + j) for i in range(w) for j in range(h)]
        if self.kinds()[kind].get("mur"):          # a door or a gate: in a line of wall, between two squares one can walk on; it faces the way the wall runs
            wall = lambda cx, cy: self._cell(cx, cy) in "#x"
            if any(wall(cx, cy) for cx, cy in cells) or min(w, h) != 1:
                return None
            across = w >= h and wall(x - 1, y) and wall(x + w, y) and all(not wall(cx, y - 1) and not wall(cx, y + 1) for cx in range(x, x + w))
            down = h >= w and wall(x, y - 1) and wall(x, y + h) and all(not wall(x - 1, cy) and not wall(x + 1, cy) for cy in range(y, y + h))
            if not (across or down):
                return None
            look["angle"], look["dx"], look["dy"], look["echelle"] = (0.0 if across else 90.0), 0.0, 0.0, 1.0
        elif not spec.get("peint"):                 # anything else laid on the map: somewhere one can be, and never on the square where the party comes in
            start = self._zone_cell(self.map.get("arrivee"))
            if all(self._cell(cx, cy) in "#x" for cx, cy in cells) or (start in cells and self.map.get("arrivee")):
                return None
        state = self._state_name(kind, spec.get("etat")) or self.kinds()[kind]["defaut"]
        # "peint": the thing is already painted on the map in this first state; its own picture shows only once it has changed
        return {"nom": str(spec["nom"])[:60], "genre": kind, "x": x, "y": y, "w": w, "h": h, "etat": state, "peint": state if spec.get("peint") else "",
                "cache": bool(spec["cache"]) if "cache" in spec else bool(self.kinds()[kind].get("cache")), "angle": look["angle"] % 360, "dx": max(-1, min(1, look["dx"])), "dy": max(-1, min(1, look["dy"])),
                "echelle": max(.4, min(3, look["echelle"])), "note": str(spec.get("note") or "")[:200],
                # what this thing does to others when it changes: {"baissé": {"grille du nord": "ouverte"}, "levé": {"grille du nord": "fermée"}}
                **({"agit": {str(k): {str(n): str(e) for n, e in v.items()} for k, v in spec["agit"].items() if isinstance(v, dict)}}
                   if isinstance(spec.get("agit"), dict) else {}),
                # a combination: this thing takes the state "alors" when every named thing stands in its state ("sinon" otherwise, if given)
                **({"condition": {"si": {str(n): str(e) for n, e in spec["condition"]["si"].items()}, "alors": str(spec["condition"].get("alors") or ""),
                                  "sinon": str(spec["condition"].get("sinon") or "")}}
                   if isinstance(spec.get("condition"), dict) and isinstance(spec["condition"].get("si"), dict) else {}),
                # which of the pictures kept in stock for that kind (tools/gen_kit.py): asked for, or drawn from the thing's own name so that it never changes
                "face": spec["face"] if spec.get("face") in ("e", "s", "o") else "",          # where its back is: "" the north (the first picture), east, south, west
                "variante": spec["variante"] if spec.get("variante") in ("", "b", "c") else ("", "b", "c")[zlib.crc32(str(spec["nom"]).encode()) % 3],
                # a trap: the square of the statue that breathes fire or of the niche the stone rolls from, where the stone rolls to, how often it went off
                **({"source": _cell_of(spec.get("source")), "vers": _cell_of(spec.get("vers")), "fois": 0, "manuel": bool(spec.get("manuel"))}
                   if self.kinds()[kind].get("piege") else {}),          # "manuel": only the GM sets it off (a wrong lever pulled), never a walk
                # a hidden thing a search can find (a secret door, a chest under a slab): {"comp": "Perception" or "Investigation", "dd": 15}
                **({"trouver": {"comp": "Investigation" if str(spec["trouver"].get("comp", "")).casefold().startswith("inv") else "Perception",
                                "dd": int(spec["trouver"].get("dd") or 15)}} if isinstance(spec.get("trouver"), dict) else {})}

    def _things_at(self, x: int, y: int):
        return [o for o in self.objects.values() if o["x"] <= x < o["x"] + o["w"] and o["y"] <= y < o["y"] + o["h"]]

    def _set_things(self, specs) -> None:
        for spec in specs if isinstance(specs, list) else []:
            if not isinstance(spec, dict) or not spec.get("nom"):
                continue
            key = _key(spec["nom"])
            o = self.objects.get(key) or next((v for k, v in self.objects.items() if key in k or k in key), None)          # the GM may shorten a name
            if spec.get("retire"):
                self.objects = {k: v for k, v in self.objects.items() if v is not o}
                continue
            if not o:
                made = self._thing(spec)
                if made:
                    self.objects[key] = made
                continue
            if "etat" in spec:
                was, o["etat"] = o["etat"], self._state_name(o["genre"], spec["etat"]) or o["etat"]
                if self._trap(o) and was == "armé" and o["etat"] == "déclenché":          # the GM sets it off (a lock forced, a lever pulled): the table resolves it
                    o["etat"] = was
                    self._fire(o, spec.get("qui"))
                elif o["etat"] != was and o.get("agit", {}).get(o["etat"]):          # a lever pulled works its gates, doors or traps by itself
                    linked = [{"nom": n, "etat": e, **({"qui": spec["qui"]} if spec.get("qui") else {})} for n, e in o["agit"][o["etat"]].items() if _key(n) != _key(o["nom"])]
                    self._set_things(linked)
                    self.alerts.append(f"{o['nom']} ({o['etat']}) : " + ", ".join(f"{x['nom']} {x['etat']}" for x in linked))
            if "cache" in spec:
                o["cache"] = bool(spec["cache"])
            if isinstance(spec.get("case"), list) and len(spec["case"]) == 2:          # a thing pushed, rolled or carried somewhere else
                try:
                    x, y = int(spec["case"][0]), int(spec["case"][1])
                except (TypeError, ValueError):
                    continue
                if 0 <= x and x + o["w"] <= self.map["cols"] and 0 <= y and y + o["h"] <= self.map["rows"]:
                    o["x"], o["y"], o["dx"], o["dy"] = x, y, 0.0, 0.0
        if not getattr(self, "_combining", False):
            self._combinations()
        for t in self.tokens.values():          # nobody ends up inside a door that has just been shut
            if any(self._state(o).get("bloque") for o in self._things_at(t["x"], t["y"])):
                t["x"], t["y"] = self._free_near(t["x"], t["y"], ignore=_key(t["nom"]), start=1)

    def _combinations(self) -> None:
        """Things with a "condition" follow the state of the things it names (three levers in the right positions open the chest)."""
        self._combining = True
        try:
            for _ in range(4):          # a chain settles in a few rounds; a loop that never settles stops here
                changed = []
                states = {_key(x["nom"]): x["etat"] for x in self.objects.values()}
                for o in self.objects.values():
                    cond = o.get("condition")
                    if not cond:
                        continue
                    met = all(_key(e) == _key(states.get(_key(n), "")) for n, e in cond["si"].items())
                    want = cond["alors"] if met else cond["sinon"]
                    want = self._state_name(o["genre"], want) if want else None
                    if want and want != o["etat"]:
                        changed.append({"nom": o["nom"], "etat": want})
                if not changed:
                    break
                self._set_things(changed)
                self.alerts.append("combinaison : " + ", ".join(f"{x['nom']} {x['etat']}" for x in changed))
        finally:
            self._combining = False

    def _things_cells(self, flag: str, seen_only: bool = True) -> list[list[int]]:
        return [[o["x"], o["y"], o["x"] + o["w"] - 1, o["y"] + o["h"] - 1] for o in self.objects.values() if self._state(o).get(flag) and not (seen_only and o["cache"])]

    def sync_pc(self, sheet: dict) -> bool:
        """A sheet saved during the game: keep it, and put a newcomer's token next to the party. True when the character is new."""
        known = [i for i, s in enumerate(self.pcs) if s.get("id") == sheet.get("id")]
        if known:
            self.pcs[known[0]] = sheet
        else:
            self.pcs.append(sheet)
        name = sheet.get("nom") or f"Joueur {len(self.pcs)}"
        tok = self.tokens.get(_key(name)) or next((lv["tokens"][_key(name)] for lv in self.levels.values() if _key(name) in lv["tokens"]), None)
        if tok and tok["pj"]:
            tok["img"] = self._pc_portrait(sheet, self.pcs.index(sheet))
        elif self.map:
            friends = [t for t in self.tokens.values() if t["pj"]]
            x, y = self._free_near(friends[0]["x"], friends[0]["y"], start=1) if friends else self._free_near(*self._zone_cell(self.map.get("arrivee")))
            self.tokens[_key(name)] = {"nom": name, "x": x, "y": y, "img": self._pc_portrait(sheet, self.pcs.index(sheet)), "pj": True,
                                       "lamp": 4 if self.map.get("sombre") else 0, "tient": _carried_light(sheet)}
        return not known

    def _load(self, place: str) -> dict | None:
        path = self.maps_dir / f"{_key(place).replace(' ', '_')}.json"
        return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None

    def _portrait(self, name: str, kind: str | None) -> str:
        cat = self.catalog()
        img = cat["noms"].get(_key(name)) or cat["types"].get(_key(kind or "")) or cat["types"].get("inconnu", "tok_inconnu.jpg")
        return img if self._has(img) else "tok_inconnu.jpg"

    def _pc_portrait(self, sheet: dict, index: int) -> str:
        chosen = sheet.get("portrait")
        if chosen and self._has(chosen):
            return chosen
        gallery = sorted(p.name for p in self.art_dir.glob("pj_*.jpg"))
        return gallery[index % len(gallery)] if gallery else "tok_inconnu.jpg"

    def _enter(self, place: str) -> None:
        if self.place and self.map:
            self.kept[self.place] = self.objects          # a chest emptied stays empty when the party comes back
        for other, lv in self.levels.items():          # the whole party goes there: the places where some of them stood are left too
            self.kept[other] = lv["objects"]
        self.levels = {}
        self.map = self._load(place)
        if self.map and self.map.get("variantes"):          # the same place painted several ways: one picture per visit, the grid is the same
            shown = [self.map["image"]] + [v for v in self.map["variantes"] if self._has(v)]
            self.map = {**self.map, "image": random.choice(shown)}
        self.place = place
        self.tokens = {}
        self.alerts = []
        self.effect = None
        self.objects = {}
        if not self.map:
            return
        if place in self.kept:
            self.objects = self.kept[place]
        else:
            for spec in self.map.get("objets", []):
                made = self._thing(spec)
                if made:
                    self.objects[_key(made["nom"])] = made
        for i, sheet in enumerate(self.pcs):
            name = sheet.get("nom") or f"Joueur {i + 1}"
            x, y = self._free_near(*self._zone_cell(self.map.get("arrivee")))
            self.tokens[_key(name)] = {"nom": name, "x": x, "y": y, "img": self._pc_portrait(sheet, i), "pj": True,
                                       "lamp": 4 if self.map.get("sombre") else 0, "tient": _carried_light(sheet)}

    # ---- geometry ----------------------------------------------------------------------------------------------
    def _zone_cell(self, zone: str | None) -> tuple[int, int]:
        zones = self.map.get("zones", {})
        wanted = _key(zone or "")
        for name, cell in zones.items():
            if _key(name) == wanted:
                return cell[0], cell[1]
        for name, cell in zones.items():          # tolerant match: the model may shorten or extend a zone name
            if wanted and (wanted in _key(name) or _key(name) in wanted):
                return cell[0], cell[1]
        return self.map["cols"] // 2, self.map["rows"] // 2

    def _cell(self, x: int, y: int) -> str:
        """What the square is on the map's hand-made grid (tools/build_map_grids.py): "." free, "#" wall, "o" something to climb on,
        "~" water, "x" the void. Maps without a grid count as free everywhere outside their forbidden rectangles."""
        grid = self.map.get("grille")
        if grid:
            return grid[y][x] if 0 <= y < len(grid) and 0 <= x < len(grid[y]) else "#"
        return "#" if [x, y] in self.map.get("interdit", []) or any(
            x0 <= x <= x1 and y0 <= y <= y1 for x0, y0, x1, y1 in self.map.get("interdit_zones", [])) else "."

    def _blocked(self, x: int, y: int) -> bool:
        return self._cell(x, y) in "#x" or any(self._state(o).get("bloque") for o in self._things_at(x, y))

    def _runs(self, kinds: str) -> list[list[int]]:
        """The squares of these kinds as rectangles one row high, for the players' screens."""
        out = []
        for y, line in enumerate(self.map.get("grille", [])):
            x = 0
            while x < len(line):
                if line[x] in kinds:
                    x0 = x
                    while x + 1 < len(line) and line[x + 1] in kinds:
                        x += 1
                    out.append([x0, y, x, y])
                x += 1
        return out

    def _scenery(self, x: int, y: int) -> str:
        """The painted thing on this square, by the name the GM was given for it."""
        for item in self.map.get("decor", []):
            if any(x0 <= x <= x1 and y0 <= y <= y1 for x0, y0, x1, y1 in item["cases"]):
                return item["nom"].split(",")[0]
        return ""

    def _stands(self, t: dict) -> str:
        """Where a token is when it is not simply on the ground: on a table, in the water, against a boat."""
        kind = self._cell(t["x"], t["y"])
        if kind == "~":
            return " [dans l'eau]"
        if kind == "o":
            return f" [debout sur : {self._scenery(t['x'], t['y']) or 'un obstacle'}]"
        beside = []
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                if self._cell(t["x"] + dx, t["y"] + dy) == "o":
                    name = self._scenery(t["x"] + dx, t["y"] + dy)
                    if name and name not in beside:
                        beside.append(name)
        return f" [contre : {' ; '.join(beside[:2])}]" if beside else ""

    def _taken(self, x: int, y: int, ignore: str | None = None) -> bool:
        return any(t["x"] == x and t["y"] == y for k, t in self.tokens.items() if k != ignore and not t.get("mort"))          # one steps over a body

    def _free_near(self, x: int, y: int, ignore: str | None = None, start: int = 0) -> tuple[int, int]:
        """Nearest free, walkable cell, searching outward in rings."""
        cols, rows = self.map["cols"], self.map["rows"]
        x, y = max(0, min(cols - 1, int(x))), max(0, min(rows - 1, int(y)))
        for radius in range(start, max(cols, rows)):
            ring = [(x + dx, y + dy) for dx in range(-radius, radius + 1) for dy in range(-radius, radius + 1)
                    if max(abs(dx), abs(dy)) == radius]
            ring.sort(key=lambda c: (c[0] - x) ** 2 + (c[1] - y) ** 2)
            for cx, cy in ring:
                if 0 <= cx < cols and 0 <= cy < rows and self._cell(cx, cy) == "." and not self._taken(cx, cy, ignore):
                    return cx, cy
            if radius >= 3:                       # nothing plain nearby (a swimmer far from the shore): any square one can be on
                for cx, cy in ring:
                    if 0 <= cx < cols and 0 <= cy < rows and not self._blocked(cx, cy) and not self._taken(cx, cy, ignore):
                        return cx, cy
        return x, y

    # ---- routes: a creature walks around walls and around its enemies, and what its walk sets off is noticed ------------
    def _foes(self, mover: dict) -> list[dict]:
        """Those who would strike at this creature as it walks past: the other side, bystanders left out."""
        if mover.get("neutre"):
            return []
        return [t for t in self.tokens.values() if t["pj"] != mover["pj"] and not t.get("neutre") and not t.get("cache") and not t.get("mort")]

    def _route(self, key: str, done) -> list[tuple[int, int]] | None:
        """Shortest walk of this token to the first square where done(x, y) holds. A square held by the other side cannot be crossed,
        one held by a friend can be crossed but not stopped on; climbing and wading cost double. None when there is no way."""
        mover = self.tokens[key]
        cols, rows = self.map["cols"], self.map["rows"]
        held = {(t["x"], t["y"]): t for k, t in self.tokens.items() if k != key}
        seen_traps = {(cx, cy) for o in self.objects.values() if self._trap(o) and o["etat"] == "armé" and not o["cache"]
                      for cx in range(o["x"], o["x"] + o["w"]) for cy in range(o["y"], o["y"] + o["h"])}
        start = (mover["x"], mover["y"])
        best, came, heap = {start: 0}, {}, [(0, start)]
        while heap:
            cost, at = heapq.heappop(heap)
            if cost > best.get(at, 1e9):
                continue
            if at != start and at not in held and done(*at):
                path = [at]
                while path[-1] in came:
                    path.append(came[path[-1]])
                return path[::-1]
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    to = (at[0] + dx, at[1] + dy)
                    if to == at or not (0 <= to[0] < cols and 0 <= to[1] < rows) or self._blocked(*to):
                        continue
                    if to in held and held[to]["pj"] != mover["pj"]:
                        continue
                    step = cost + (1 if self._cell(*to) == "." else 2) + (0.001 if dx and dy else 0) + (8 if to in seen_traps else 0)      # straight before diagonal, for a natural walk; around a trap one has seen
                    if step < best.get(to, 1e9):
                        best[to], came[to] = step, at
                        heapq.heappush(heap, (step, to))
        return None

    def _watch(self, mover: dict, path: list[tuple[int, int]] | None) -> None:
        """Walking out of an enemy's reach gives that enemy an opportunity attack: the GM is told, it does not have to see it."""
        if not path or len(path) < 2:
            return
        for foe in self._foes(mover):
            near = [max(abs(x - foe["x"]), abs(y - foe["y"])) <= 1 for x, y in path]
            if any(a and not b for a, b in zip(near, near[1:])):
                self.alerts.append(f"en se déplaçant, {mover['nom']} est sorti de la portée de {foe['nom']} : en combat, {foe['nom']} a droit à une attaque "
                                   f"d'opportunité s'il lui reste sa réaction et si {mover['nom']} ne s'est pas désengagé. Si elle n'a pas été jouée, "
                                   + (f"demande à {foe['nom']} s'il la veut" if foe["pj"] else "joue-la") + " avant de continuer")

    @staticmethod
    def distance(a: dict, b: dict) -> float:
        return max(abs(a["x"] - b["x"]), abs(a["y"] - b["y"])) * METRES_PER_CELL

    def _zone_name(self, t: dict) -> str:
        zones = self.map.get("zones", {})
        if not zones:
            return ""
        return min(zones, key=lambda n: max(abs(zones[n][0] - t["x"]), abs(zones[n][1] - t["y"])))

    # ---- GM and player moves -----------------------------------------------------------------------------------
    def _walked(self, key: str, path, start: tuple[int, int]) -> None:
        """Keep the way a token walked, cut where it stopped (a trap can stop it on its way)."""
        tok = self.tokens[key]
        end = (tok["x"], tok["y"])
        path = [tuple(c) for c in path or []]
        if end == start or not path or end not in path:
            self.walks.pop(key, None)
            return
        self.walks[key] = [list(c) for c in path[:path.index(end) + 1]]

    def apply(self, patch: dict) -> None:
        self.walks, self.leaps = {}, set()
        place = patch.get("lieu")
        if place and (place != self.place or not self.map):
            if self._level_of(place):          # where some of the party already stands: the GM turns to it, nobody moves
                self._focus(place)
            else:
                self._enter(place)
        if not self.map:
            return
        for p in patch.get("pions") or []:
            if not isinstance(p, dict) or not p.get("nom"):
                continue
            there = self.where(p["nom"])
            if there and there != self.place:          # a character on the other level: moved there, not made again here
                with self._at(there):
                    self._pion(p)
            else:
                self._pion(p)
        if "objets" in patch:
            self._set_things(patch["objets"])
        if "zone_effet" in patch:
            self._set_effect(patch["zone_effet"])

    def _pion(self, p: dict) -> None:
        """One token of a GM patch: placed, moved, revealed, lit, removed."""
        key = _key(p["nom"])
        if p.get("retire"):
            self.tokens.pop(key, None)
            return
        tok = self.tokens.get(key)
        if p.get("chute"):                              # it fell: the table rolls the fall (server/traps.py)
            self.falls.append((tok["nom"] if tok else str(p["nom"])[:40], p["chute"], bool(tok and tok["pj"])))
        if tok and not tok["pj"]:                       # the GM may reveal, hide or light an existing token
            if "cache" in p:
                tok["cache"] = bool(p["cache"])
            if "mort" in p:                                # a body left where it fell: it can be searched, carried, pushed
                tok["mort"] = bool(p["mort"])
        if tok:                                         # a light lit, put out or dropped, by anybody, a character too
            if "lumiere" in p:
                try:
                    tok["lamp"] = max(0, min(12, int(p["lumiere"] or 0)))
                except (TypeError, ValueError):
                    pass
            if _light_kind(p.get("tient")):
                tok["tient"] = _light_kind(p.get("tient"))
        if "case" in p and isinstance(p["case"], list) and len(p["case"]) == 2:
            target, start = (p["case"][0], p["case"][1]), 0
        elif p.get("pres_de") and _key(p["pres_de"]) in self.tokens and _key(p["pres_de"]) != key:
            other = self.tokens[_key(p["pres_de"])]
            if tok and self.distance(tok, other) <= METRES_PER_CELL:
                return                                     # already in contact
            target, start = (other["x"], other["y"]), 1
        elif p.get("zone"):
            target, start = self._zone_cell(p["zone"]), 0
        elif tok:
            return
        else:
            target, start = self._zone_cell(None), 0
        try:
            x, y = self._free_near(target[0], target[1], ignore=key, start=start)
        except (TypeError, ValueError):
            return
        if tok:
            if start:                           # "next to X": it stops at the first square in contact along its way, not on the far side
                path = self._route(key, lambda cx, cy: max(abs(cx - target[0]), abs(cy - target[1])) == 1)
                if path:
                    x, y = path[-1]
            else:
                path = self._route(key, lambda cx, cy: (cx, cy) == (x, y))
            self._watch(tok, path)
            start = (tok["x"], tok["y"])
            tok["x"], tok["y"] = self._spring(tok, path) or (x, y)
            self._walked(key, path, start)
        else:
            self.tokens[key] = {"nom": str(p["nom"])[:40], "x": x, "y": y, "img": self._portrait(p["nom"], p.get("type")),
                                "pj": False, "lamp": max(0, min(12, int(p.get("lumiere") or 0))), "tient": _light_kind(p.get("tient")) or "lanterne", "cache": bool(p.get("cache")), "neutre": bool({key, _key(p.get("type") or "")} & set(self.catalog().get("neutres", [])))}

    # ---- areas of effect ------------------------------------------------------------------------------------------
    def _point(self, ref) -> tuple[float, float] | None:
        """A map point from a token name, a zone name or a [col, row] cell: the centre of that cell."""
        if isinstance(ref, list) and len(ref) == 2:
            return float(ref[0]) + .5, float(ref[1]) + .5
        if isinstance(ref, str) and _key(ref) in self.tokens:
            t = self.tokens[_key(ref)]
            return t["x"] + .5, t["y"] + .5
        if isinstance(ref, str) and ref:
            x, y = self._zone_cell(ref)
            return x + .5, y + .5
        return None

    def _set_effect(self, e) -> None:
        if not isinstance(e, dict):
            self.effect = None
            return
        origin = self._point(e.get("centre") or e.get("origine"))
        try:
            size = float(e.get("taille", 0)) / METRES_PER_CELL        # metres to cells
        except (TypeError, ValueError):
            size = 0
        shape = _key(e.get("forme") or "sphere")
        if not origin or size <= 0:
            self.effect = None
            return
        aim = self._point(e.get("vers"))
        dx, dy = (aim[0] - origin[0], aim[1] - origin[1]) if aim else (1.0, 0.0)
        norm = (dx * dx + dy * dy) ** .5 or 1.0
        dx, dy = dx / norm, dy / norm
        cells = []
        for cx in range(self.map["cols"]):
            for cy in range(self.map["rows"]):
                px, py = cx + .5 - origin[0], cy + .5 - origin[1]
                along, across = px * dx + py * dy, abs(px * dy - py * dx)
                if shape in ("sphere", "cercle", "rayon"):
                    inside = px * px + py * py <= size * size + 1e-6
                elif shape in ("cube", "carre"):                       # a square starting at the origin, pointing at the aim
                    inside = -1e-6 <= along <= size and across <= size / 2 + 1e-6 if aim else max(abs(px), abs(py)) <= size / 2 + 1e-6
                elif shape == "cone":                                  # as wide at any point as its distance from the origin
                    inside = 1e-6 < along <= size + 1e-6 and across <= along / 2 + 1e-6
                elif shape == "ligne":
                    inside = 1e-6 < along <= size + 1e-6 and across <= .5 + 1e-6
                else:
                    inside = False
                if inside:
                    cells.append([cx, cy])
        caster = _key(e.get("origine") or "") if shape in ("cone", "ligne", "cube") else ""
        touched = [t["nom"] for k, t in self.tokens.items() if [t["x"], t["y"]] in cells and k != caster]
        self.effect = {"nom": str(e.get("nom") or "Zone d'effet")[:40], "forme": shape, "cells": cells, "touches": touched}

    def effect_cells(self, e) -> list:
        """The squares an area would cover, without placing it: a player's private preview."""
        keep = self.effect
        self._set_effect(e)
        cells, self.effect = (self.effect or {}).get("cells", []), keep
        return cells

    # ---- what the players can see ---------------------------------------------------------------------------------
    def _fog(self) -> bool:
        """A lit place drawn on a grid hides what the party has no line of sight to (the dark places have their own night)."""
        return bool(self.map and self.map.get("grille") and not self.map.get("sombre") and any(t["pj"] for t in self.tokens.values()))

    def vision(self) -> set | None:
        """The squares the party sees now on a lit map: those in a straight line from a character with no wall or shut door between
        (the walls themselves show where one looks at them). Every square seen is remembered for the place. None when the place has no fog."""
        if not self._fog():
            return None
        eyes = sorted({(t["x"], t["y"]) for t in self.tokens.values() if t["pj"] and not t.get("mort")})
        shut = sorted((o["x"], o["y"], o["w"], o["h"]) for o in self.objects.values() if self._state(o).get("opaque"))
        key = (self.place, tuple(eyes), tuple(shut))
        if self._sight[0] == key:
            return self._sight[1]
        cols, rows = self.map["cols"], self.map["rows"]
        opaque = {(x, y) for y in range(rows) for x in range(cols) if self._cell(x, y) == "#"}
        opaque |= {(x, y) for x0, y0, w, h in shut for x in range(x0, x0 + w) for y in range(y0, y0 + h)}

        def clear(x0, y0, x1, y1):          # the same line as _clear(), against the squares worked out once
            n = max(abs(x1 - x0), abs(y1 - y0)) * 2
            for i in range(1, n):
                c = (round(x0 + (x1 - x0) * i / n), round(y0 + (y1 - y0) * i / n))
                if c != (x0, y0) and c != (x1, y1) and c in opaque:
                    return False
            return True

        seen = set(eyes)
        for y in range(rows):
            for x in range(cols):
                if (x, y) not in seen and any(clear(ex, ey, x, y) for ex, ey in eyes):
                    seen.add((x, y))
        self._sight = (key, seen)
        self.memory.setdefault(self.place, set()).update(seen)
        return seen

    @staticmethod
    def _cell_runs(cells: set) -> list[list[int]]:
        """Squares as rectangles one row high [x0, y, x1, y], for the screens."""
        out = []
        for x, y in sorted(cells, key=lambda c: (c[1], c[0])):
            if out and out[-1][1] == y and out[-1][2] == x - 1:
                out[-1][2] = x
            else:
                out.append([x, y, x, y])
        return out

    def _shown(self, key: str, t: dict, sight: set | None) -> dict:
        """A token as the screens get it: with the way it just walked, from where the party could first see it (a walk out of sight stays unknown)."""
        way = self.walks.get(key)
        if not way:
            return t
        if sight is not None and not t["pj"]:          # a character's own way is always known to the party, even from a corner it no longer sees
            out = [i for i, c in enumerate(way) if tuple(c) not in sight]
            way = way[out[-1] + 1:] if out else way
        return {**t, "chemin": way, **({"saut": True} if key in self.leaps else {})} if len(way) > 1 else t

    def _seen(self, t: dict) -> bool:
        """Hidden tokens stay hidden; in the dark, others are seen only within 12 m of a light (bright then dim); on a lit place with
        fog, only on a square the party has in sight."""
        if t["pj"]:
            return True
        if t.get("cache"):
            return False
        sight = self.vision()
        if sight is not None:
            return (t["x"], t["y"]) in sight
        if not self.map.get("sombre") or t.get("lamp"):
            return True
        if self.map.get("labyrinthe"):          # in a maze a light stops at the rock: seen only in a straight line from a light, with nothing opaque between
            lights = [(o["x"], o["y"], o["lamp"]) for o in self.tokens.values() if o.get("lamp")] + [(o["x"], o["y"], self._state(o)["lumiere"]) for o in self.objects.values() if self._state(o).get("lumiere")]
            return any(max(abs(t["x"] - x), abs(t["y"] - y)) <= reach + 1 and self._clear(x, y, t["x"], t["y"]) for x, y, reach in lights)
        return (any(max(abs(t["x"] - o["x"]), abs(t["y"] - o["y"])) <= o["lamp"] + 4 for o in self.tokens.values() if o.get("lamp"))
                or any(max(abs(t["x"] - o["x"]), abs(t["y"] - o["y"])) <= self._state(o)["lumiere"] + 4 for o in self.objects.values() if self._state(o).get("lumiere")))

    def _clear(self, x0: int, y0: int, x1: int, y1: int) -> bool:
        """Nothing opaque between two squares (the ends themselves do not count)."""
        n = max(abs(x1 - x0), abs(y1 - y0)) * 2
        for i in range(1, n):
            cx, cy = round(x0 + (x1 - x0) * i / n), round(y0 + (y1 - y0) * i / n)
            if (cx, cy) not in ((x0, y0), (x1, y1)) and (self._cell(cx, cy) == "#" or any(self._state(o).get("opaque") for o in self._things_at(cx, cy))):
                return False
        return True

    def long_jump(self, name: str, run_up: bool = True) -> float:
        """A character's long jump in metres (SRD 5.2.1): its Strength score in feet after a 10-foot run-up, half that standing."""
        sheet = next((s for s in self.pcs if _key(s.get("nom") or "") == _key(name)), {})
        try:
            score = int((sheet.get("caracteristiques") or {}).get("FOR") or 10 + 2 * int((sheet.get("modificateurs") or {}).get("FOR") or 0))
        except (TypeError, ValueError):
            score = 10
        metres = score * 0.3
        return metres if run_up else metres / 2

    def leap_line(self, x0: int, y0: int, x1: int, y1: int) -> bool:
        """Nothing that stops a jump on the straight line between two squares: a wall or a shut door does; the void, water and low
        things (a table, a crate) are jumped over. The same line as the players' screens draw (web/app.js scout.leapLine)."""
        n = max(abs(x1 - x0), abs(y1 - y0)) * 4
        for i in range(n):          # sampled between the grid lines, never on a corner: a diagonal between two rocks that only touch passes
            f = (i + .5) / n
            cx, cy = int((x0 + .5 + (x1 - x0) * f) // 1), int((y0 + .5 + (y1 - y0) * f) // 1)
            if (cx, cy) in ((x0, y0), (x1, y1)):
                continue
            if self._cell(cx, cy) == "#" or any(self._state(o).get("bloque") for o in self._things_at(cx, cy)):
                return False
        return True

    def move_player(self, name: str, x, y, jump: bool = False, run_up: bool = True) -> bool:
        there = self.where(name)
        if there and there != self.place:          # a character on the other level walks there
            with self._at(there):
                return self.move_player(name, x, y, jump, run_up)
        tok = self.tokens.get(_key(name)) if self.map else None
        if not tok or not tok["pj"]:
            return False
        try:
            x, y = int(x), int(y)
        except (TypeError, ValueError):
            return False
        if not (0 <= x < self.map["cols"] and 0 <= y < self.map["rows"]) or self._blocked(x, y) or self._taken(x, y, _key(name)):
            return False
        if jump:          # a long jump: in a straight line, within the character's reach, over what is not a wall
            start = (tok["x"], tok["y"])
            metres = max(abs(x - start[0]), abs(y - start[1])) * METRES_PER_CELL
            if start == (x, y) or metres > self.long_jump(tok["nom"], run_up) + 1e-6 or not self.leap_line(*start, x, y):
                return False
            path = [start, (x, y)]
            self._watch(tok, path)
            self.alerts.append(f"{tok['nom']} saute de [{start[0]},{start[1]}] à [{x},{y}] ({metres:g} m, " + ("avec élan" if run_up else "sans élan") + ")")
            self.walks, self.leaps = {}, {_key(name)}
            tok["x"], tok["y"] = self._spring(tok, path) or (x, y)          # what it jumps over is not stepped on; where it lands is
            self._walked(_key(name), path, start)
            return True
        path = self._route(_key(name), lambda cx, cy: (cx, cy) == (x, y))
        self._watch(tok, path)
        self.walks, self.leaps = {}, set()
        start = (tok["x"], tok["y"])
        tok["x"], tok["y"] = self._spring(tok, path or [(tok["x"], tok["y"]), (x, y)]) or (x, y)
        self._walked(_key(name), path, start)
        return True

    def shove(self, pusher: str, target: str) -> dict:
        """A failed save against a Shove: the target goes one square (1.5 m) straight away from the pusher, the same square the players'
        screens preview (web/app.js scout.shove). A wall, a shut door or anything that blocks: it does not move. Somebody standing
        there (a body is stepped over): it does not move. The void: it goes over the edge, a fall of the height of the map's jump
        there ("saut" link), else of the map's "vide_m", else VOID_FALL_M; a creature of the GM leaves the map, a character holds on
        at the edge. An armed trap there goes off under it (self.sprung), an open pit makes it fall. Returns {"how": "moved",
        "obstacle", "occupied", "void", "edge", "trap", "pit", "x", "y", "fall": metres, "line": for the GM}."""
        with self._at(self.where(pusher)):
            me, it = self.tokens.get(_key(pusher)), self.tokens.get(_key(target))
            if not me or not it:
                return {"how": "none", "line": ""}
            dx, dy = (it["x"] > me["x"]) - (it["x"] < me["x"]), (it["y"] > me["y"]) - (it["y"] < me["y"])
            x0, y0, nx, ny = it["x"], it["y"], it["x"] + dx, it["y"] + dy
            name, out = it["nom"], {"x": it["x"], "y": it["y"]}
            inside = 0 <= nx < self.map["cols"] and 0 <= ny < self.map["rows"]
            if not inside or self._cell(nx, ny) == "#" or any(self._state(o).get("bloque") for o in self._things_at(nx, ny)):
                return {**out, "how": "obstacle", "line": f"{name} heurte un obstacle derrière lui et ne bouge pas, en [{x0},{y0}]."}
            if self._taken(nx, ny, _key(target)):
                return {**out, "how": "occupied", "line": f"quelqu'un se tient derrière {name} : il ne bouge pas, en [{x0},{y0}]."}
            if self._cell(nx, ny) == "x":
                link = next((k for k in self.links() if k.get("moyen") == "saut" and (nx, ny) in {tuple(c) for c in k["cells"]}), None)
                try:
                    metres = float((link or {}).get("hauteur") or self.map.get("vide_m") or VOID_FALL_M)
                except (TypeError, ValueError):
                    metres = VOID_FALL_M
                if it["pj"]:
                    return {**out, "how": "edge", "line": f"{name} bascule au bord du vide mais s'y agrippe : il reste en [{x0},{y0}]."}
                del self.tokens[_key(target)]
                self.walks.pop(_key(target), None)
                return {"how": "void", "x": nx, "y": ny, "fall": metres,
                        "line": f"{name} passe par-dessus le bord, en [{nx},{ny}], et tombe dans le vide ({metres:g} m) : son pion quitte la carte."}
            it["x"], it["y"] = nx, ny
            self.walks, self.leaps = {_key(target): [[x0, y0], [nx, ny]]}, set()
            line = f"{name} est repoussé de [{x0},{y0}] à [{nx},{ny}]."
            for o in self._things_at(nx, ny):
                kind = self._trap(o)
                trap = traps.catalog().get(kind or "")
                if not trap:
                    continue
                if o["etat"] == "armé" and not o.get("manuel") and trap["declencheur"] != "serrure":          # pushed onto it: no stepping over a wire
                    self._fire(o, name, (nx, ny))
                    return {"how": "trap", "x": nx, "y": ny, "line": line + f" Il atterrit sur « {o['nom']} », qui se déclenche."}
                if o["etat"] == "déclenché" and trap["cible"] == "chute":          # the pit is open: it falls in, as if it had just opened
                    self.sprung.append({"piege": kind, "objet": o["nom"], "qui": name, "ouverte": True,
                                        "pj": [name] if it["pj"] else [], "autres": [] if it["pj"] else [name]})
                    return {"how": "pit", "x": nx, "y": ny, "line": line + f" Il tombe dans « {o['nom']} », déjà ouverte."}
            return {"how": "moved", "x": nx, "y": ny, "line": line}

    # ---- places linked to each other: a ladder down to the street, a drainpipe, a jump into the alley ------------------
    # A map may list "liens": squares from which one goes to another map, and the square one lands on there:
    #   {"nom": "échelle de la cour", "en": "the yard ladder", "cases": [[1, 15]] or [[x0, y0, x1, y1]], "vers": "<place>",
    #    "arrivee": [x, y] (absent: the same square as the one used), "sens": "bas" or "haut", "moyen": "echelle", "gouttiere", "saut"...,
    #    "test": {"comp": "Athlétisme", "dd": 10} (a check first; failed: a fall), "hauteur": metres}
    # "saut": the character jumps into the void and falls the whole height. A character uses a link standing on one of its squares or next
    # to it. Characters may then stand on two maps at once: the board plays one (self.map, the GM's), the others wait in self.levels.
    def _level(self) -> dict:
        return {"place": self.place, "map": self.map, "tokens": self.tokens, "objects": self.objects, "effect": self.effect}

    def _use(self, lv: dict) -> None:
        self.place, self.map, self.tokens, self.objects, self.effect = lv["place"], lv["map"], lv["tokens"], lv["objects"], lv["effect"]

    @contextmanager
    def _at(self, place: str | None):
        """Work on another place where characters stand at the same time: every method of the board reads self.map, self.tokens..."""
        place = self._level_of(place)
        if not place:
            yield
            return
        home = self._level()
        self._use(self.levels.pop(place))
        try:
            yield
        finally:
            self.levels[self.place] = self._level()
            self._use(home)

    def _focus(self, place: str) -> None:
        """The GM turns to another place where some of the party stands; the one it leaves waits, with its characters on it."""
        place = self._level_of(place)
        if not place:
            return
        lv = self.levels.pop(place)
        if self.map and any(t["pj"] for t in self.tokens.values()):
            self.levels[self.place] = self._level()
        elif self.place and self.map:
            self.kept[self.place] = self.objects
        self._use(lv)

    def _level_of(self, place: str | None) -> str | None:
        """The waiting place of that name (the GM may write it with spaces), None when it is the one played or no such place waits."""
        pid = lambda p: _key(p or "").replace(" ", "_")
        if not place or pid(place) == pid(self.place):
            return None
        return next((p for p in self.levels if pid(p) == pid(place)), None)

    def where(self, name: str) -> str | None:
        """The place a token stands on: the one played, or another where characters wait."""
        key = _key(name)
        if key in self.tokens:
            return self.place
        return next((p for p, lv in self.levels.items() if key in lv["tokens"]), None)

    def links(self) -> list[dict]:
        """The links of the map played, each with its squares spelled out."""
        out = []
        for i, link in enumerate((self.map or {}).get("liens") or []):
            cells = []
            for c in link.get("cases") or []:
                if isinstance(c, list) and len(c) == 2:
                    cells.append((int(c[0]), int(c[1])))
                elif isinstance(c, list) and len(c) == 4:
                    cells += [(x, y) for y in range(int(c[1]), int(c[3]) + 1) for x in range(int(c[0]), int(c[2]) + 1)]
            if cells and link.get("vers"):
                out.append({**link, "i": i, "cells": cells})
        return out

    @staticmethod
    def _link_cell(tok: dict, link: dict, cell=None) -> tuple[int, int] | None:
        """The square of the link a token uses: the one asked for if it stands on it or next to it, else the nearest such one."""
        near = [c for c in link["cells"] if max(abs(c[0] - tok["x"]), abs(c[1] - tok["y"])) <= 1]
        asked = _cell_of(cell)
        if asked and tuple(asked) in near:
            return tuple(asked)
        return min(near, key=lambda c: (abs(c[0] - tok["x"]) + abs(c[1] - tok["y"]), c[1], c[0])) if near else None

    def reachable(self, name: str) -> list[dict]:
        """The links a character can use from where it stands: [{lien, case}]."""
        with self._at(self.where(name)):
            tok = self.tokens.get(_key(name))
            return [{"lien": link["i"], "case": list(at)} for link in self.links() if tok and (at := self._link_cell(tok, link))]

    def climb(self, name: str, index, cell=None, total=None) -> dict:
        """A character takes a link: down the ladder, up the drainpipe, into the alley. A link with a check asks it first ({"ask": ...},
        the table asks the roll); with the roll's total the check is weighed: passed, it goes; failed, it falls (going down: the whole
        height, and lands below anyway; going up: half of it, back where it was). A jump falls the whole height. The fall is left in
        self.falls for the table to roll (server/traps.py fall()). The GM is told in the next map line."""
        place = self.where(name)
        if not place:
            return {"ok": False}
        with self._at(place):
            tok = self.tokens.get(_key(name))
            try:
                link = self.links()[int(index)] if tok and tok["pj"] else None
            except (TypeError, ValueError, IndexError):
                link = None
            at = link and self._link_cell(tok, link, cell)
            dest = link and self._load(link["vers"]) and link["vers"]
            if not at or not dest:
                return {"ok": False}
            test, down = link.get("test") if isinstance(link.get("test"), dict) else None, link.get("sens") != "haut"
            try:
                metres = float(link.get("hauteur") or 0)
                dc = int(test["dd"]) if test else 0
            except (TypeError, ValueError, KeyError):
                return {"ok": False}
            if test and total is None:
                return {"ok": True, "ask": {"comp": str(test.get("comp") or "Athlétisme"), "dd": dc, "lien": link["i"], "case": list(at), "lieu": place,
                                            "nom": link["nom"], "en": link.get("en") or link["nom"], "bas": down}}
            try:
                passed = not test or int(total) >= dc
            except (TypeError, ValueError):
                return {"ok": False}
            how = f"{test.get('comp') or 'Athlétisme'} {int(total)} contre DD {dc}" if test else ""
            if not passed and not down:          # it slips half way up and falls back where it was
                self.falls.append((tok["nom"], metres / 2, True))
                self.alerts.append(f"{tok['nom']} rate la montée par « {link['nom']} » ({how}) : retombe de {metres / 2:g} m et reste en bas, en [{tok['x']},{tok['y']}]")
                return {"ok": True, "passed": False, "moved": False, "place": place, "fall": metres / 2}
            land = _cell_of(link.get("arrivee")) or list(at)
            del self.tokens[_key(name)]
            self.walks.pop(_key(name), None)
        fall = metres if link.get("moyen") == "saut" or not passed else 0
        x, y = self._arrive(tok, dest, land)
        verb = "saute dans le vide depuis" if link.get("moyen") == "saut" else "descend par" if down else "monte par"
        self.alerts.append((f"{tok['nom']} rate son test ({how}) et tombe de « {link['nom']} » : " if not passed else
                            f"{tok['nom']} {verb} « {link['nom']} »" + (f" ({how}, réussi)" if test else "") + " : ")
                           + f"maintenant sur le lieu `{dest}` en [{x},{y}]" + (f", après une chute de {fall:g} m" if fall else ""))
        if fall:
            self.falls.append((tok["nom"], fall, True))
        self._settle()
        apart = sorted({self.where(t["nom"]) for t in self._all_pcs()})
        if len(apart) > 1:
            self.alerts.append("le groupe est séparé : " + " ; ".join(f"`{p}` : " + ", ".join(t["nom"] for t in self._all_pcs() if self.where(t["nom"]) == p) for p in apart))
        return {"ok": True, "passed": passed, "moved": True, "place": dest, "fall": fall}

    def _all_pcs(self) -> list[dict]:
        return [t for t in self.tokens.values() if t["pj"]] + [t for lv in self.levels.values() for t in lv["tokens"].values() if t["pj"]]

    def _arrive(self, tok: dict, place: str, land) -> tuple[int, int]:
        """A token comes onto a place: the one played, one where characters wait, or a new one opened for it (its things as they were left)."""
        if _key(place).replace(" ", "_") != _key(self.place or "").replace(" ", "_") and not self._level_of(place):
            home = self._level()
            self._use({"place": place, "map": self._load(place), "tokens": {}, "objects": {}, "effect": None})
            if place in self.kept:
                self.objects = self.kept.pop(place)
            else:
                for spec in self.map.get("objets", []):
                    made = self._thing(spec)
                    if made:
                        self.objects[_key(made["nom"])] = made
            self.levels[place] = self._level()
            self._use(home)
        with self._at(place):
            x, y = self._free_near(land[0], land[1], ignore=_key(tok["nom"]))
            tok["x"], tok["y"] = x, y
            tok["lamp"] = tok.get("lamp") or (4 if self.map.get("sombre") else 0)
            self.tokens[_key(tok["nom"])] = tok
        return x, y

    def _settle(self) -> None:
        """After a climb: a place where no character stands any more is left (its things kept as they are), and the GM plays the place
        where most of the party stands (on a tie, the one it played)."""
        if self.map and not any(t["pj"] for t in self.tokens.values()) and self.levels:          # nobody left where the GM was
            self._focus(max(self.levels, key=lambda p: sum(t["pj"] for t in self.levels[p]["tokens"].values())))
        for place in [p for p, lv in self.levels.items() if not any(t["pj"] for t in lv["tokens"].values())]:
            self.kept[place] = self.levels.pop(place)["objects"]
        here = sum(t["pj"] for t in self.tokens.values())
        best = max(self.levels, key=lambda p: sum(t["pj"] for t in self.levels[p]["tokens"].values()), default=None)
        if best and sum(t["pj"] for t in self.levels[best]["tokens"].values()) > here:
            self._focus(best)

    # ---- traps (server/traps.py holds their rules) ------------------------------------------------------------------
    def _trap(self, o: dict) -> str | None:
        return self.kinds().get(o["genre"], {}).get("piege")

    def _spring(self, mover: dict, path: list[tuple[int, int]] | None) -> tuple[int, int] | None:
        """A character's walk crosses an armed trap: it goes off. A wire one has seen is stepped over. Where the walk ends when the
        trap stops it (the pit one falls into, the net), else None."""
        if not mover.get("pj") or not path or len(path) < 2:
            return None
        for x, y in path[1:]:
            for o in self._things_at(x, y):
                kind = self._trap(o)
                trap = traps.catalog().get(kind or "")
                if not trap or o["etat"] != "armé" or o.get("manuel") or trap["declencheur"] == "serrure" or (trap["declencheur"] == "fil" and not o["cache"]):
                    continue
                self._fire(o, mover["nom"], (x, y))
                if trap["cible"] in ("chute",) or kind == "filet":
                    return x, y
        return None

    def _fire(self, o: dict, who: str | None, at: tuple[int, int] | None = None) -> None:
        """The trap goes off: it shows, changes state, and those it catches are noted for the table (self.sprung)."""
        kind = self._trap(o)
        trap = traps.catalog().get(kind or "")
        if not trap:
            return
        level = traps.party_level(self.pcs)
        o["cache"] = False
        o["fois"] = o.get("fois", 0) + 1
        if not trap.get("rearme") or (trap.get("fois_max") and o["fois"] >= trap["fois_max"]):
            o["etat"] = "déclenché"
        foot = {(cx, cy) for cx in range(o["x"], o["x"] + o["w"]) for cy in range(o["y"], o["y"] + o["h"])}
        live = {k: t for k, t in self.tokens.items() if not t.get("mort")}
        who_tok = live.get(_key(who)) if who else None
        if not who_tok:          # set off by the GM: whoever stands on it, else the nearest character next to it
            near = sorted((t for t in live.values() if t["pj"] and min(max(abs(t["x"] - cx), abs(t["y"] - cy)) for cx, cy in foot) <= 1),
                          key=lambda t: min(max(abs(t["x"] - cx), abs(t["y"] - cy)) for cx, cy in foot))
            who_tok = near[0] if near else None
        at = at or ((who_tok["x"], who_tok["y"]) if who_tok else (o["x"], o["y"]))
        caught: list[dict] = []
        if trap["cible"] == "zone":
            caught = [t for t in live.values() if (t["x"], t["y"]) in foot]
            if who_tok and who_tok not in caught:
                caught.append(who_tok)
        elif trap["cible"] in ("premier", "chute"):
            caught = [who_tok] if who_tok else []
        elif trap["cible"] == "cone":
            src = o.get("source") or [o["x"], o["y"]]
            self._set_effect({"nom": trap["nom"], "forme": "cone", "taille": trap["cone_m"][traps.tier(level)], "origine": src, "vers": list(at)})
            hit = {tuple(c) for c in (self.effect or {}).get("cells", [])}
            caught = [t for t in live.values() if (t["x"], t["y"]) in hit or t is who_tok]
        elif trap["cible"] == "ligne":
            src = o.get("source") or [o["x"], o["y"]]
            aim = o.get("vers") or list(at)
            dx, dy = (aim[0] > src[0]) - (aim[0] < src[0]), (aim[1] > src[1]) - (aim[1] < src[1])
            cells, cx, cy = [], src[0], src[1]
            for _ in range(40):          # 18 m a turn, but its first run goes to the wall: the table plays that one
                if dx == dy == 0 or self._blocked(cx + dx, cy + dy):
                    break
                cx, cy = cx + dx, cy + dy
                cells.append((cx, cy))
            caught = [t for t in live.values() if (t["x"], t["y"]) in cells or t is who_tok]
            end = cells[-1] if cells else tuple(src)
            stone = self._thing({"nom": f"Rocher de {o['nom']}"[:60], "genre": "rocher", "case": [max(0, min(self.map["cols"] - 2, end[0])), max(0, min(self.map["rows"] - 2, end[1]))]})
            if stone:
                self.objects[_key(stone["nom"])] = stone
        self.sprung.append({"piege": kind, "objet": o["nom"], "qui": who_tok["nom"] if who_tok else None,
                            "pj": [t["nom"] for t in caught if t["pj"]], "autres": [t["nom"] for t in caught if not t["pj"]]})

    def search(self, name: str, skill: str | None, total) -> list[str]:
        """A character's Perception or Investigation roll near a hidden trap that reaches its DC finds it; a Sleight of Hand roll next to
        a needle one has found disarms it, or sets it off when it fails."""
        there = self.where(name)
        if there and there != self.place:
            with self._at(there):
                return self.search(name, skill, total)
        tok = self.tokens.get(_key(name)) if self.map else None
        try:
            total = int(total)
        except (TypeError, ValueError):
            return []
        if not tok or not skill:
            return []
        lines = []
        level = traps.party_level(self.pcs)
        for o in list(self.objects.values()):
            find = o.get("trouver")
            if o["cache"] and find and not self._trap(o):          # a secret door, a hidden chest: found by the skill it asks, within 3 m
                reach = min(max(abs(tok["x"] - cx), abs(tok["y"] - cy)) for cx in range(o["x"], o["x"] + o["w"]) for cy in range(o["y"], o["y"] + o["h"]))
                if skill == find["comp"] and total >= find["dd"] and reach <= 2:
                    o["cache"] = False
                    lines.append(f"TROUVÉ : {name} ({skill} {total} contre DD {find['dd']}) découvre « {o['nom']} » ({o['genre']}), maintenant visible sur la carte."
                                 + (f" {o['note']}" if o.get("note") else ""))
                continue
            trap = traps.catalog().get(self._trap(o) or "")
            if not trap or o["etat"] != "armé":
                continue
            reach = min(max(abs(tok["x"] - cx), abs(tok["y"] - cy)) for cx in range(o["x"], o["x"] + o["w"]) for cy in range(o["y"], o["y"] + o["h"]))
            if o["cache"]:
                for d in trap["detecte"]:
                    src = o.get("source")
                    near = max(abs(tok["x"] - src[0]), abs(tok["y"] - src[1])) <= 1 if d.get("pres_de_source") and src else reach <= 2
                    if d["comp"] == skill and total >= d["dd"] and near:
                        o["cache"] = False
                        lines.append(f"PIÈGE TROUVÉ : {name} ({skill} {total} contre DD {d['dd']}) repère {d['quoi']} : « {o['nom']} » ({trap['nom']}), "
                                     f"maintenant visible sur la carte. Le désamorcer : {trap['desamorce']}.")
                        break
            elif trap.get("desarme_jet") and skill == trap["desarme_jet"]["comp"] and reach <= 1:
                dd = trap["desarme_jet"]["dd"]
                if total >= dd:
                    o["etat"] = "désamorcé"
                    lines.append(f"PIÈGE DÉSAMORCÉ : {name} ({skill} {total} contre DD {dd}) désarme « {o['nom']} » ({trap['nom']}).")
                else:
                    lines.append(f"{name} rate le désamorçage de « {o['nom']} » ({skill} {total} contre DD {dd}) : le piège part.")
                    self._fire(o, name)
        return lines

    # ---- views -------------------------------------------------------------------------------------------------
    def facing(self) -> list[float]:
        """Which way those who arrive look: into the place, not back at the door they came through. A map may say it itself
        ("regard": [dx, dy], or the name of one of its zones); otherwise it is from the arrival point to the middle of the open ground."""
        ax, ay = self._zone_cell(self.map.get("arrivee"))
        look = self.map.get("regard")
        if isinstance(look, list) and len(look) == 2:
            dx, dy = float(look[0]), float(look[1])
        else:
            if isinstance(look, str):
                tx, ty = self._zone_cell(look)
            else:
                cols, rows = self.map["cols"], self.map["rows"]
                free = [(x, y) for y in range(rows) for x in range(cols) if self._cell(x, y) == "."]
                tx, ty = (sum(c[0] for c in free) / len(free), sum(c[1] for c in free) / len(free)) if free else (cols / 2, rows / 2)
            dx, dy = tx - ax, ty - ay
        far = (dx * dx + dy * dy) ** .5
        return [round(dx / far, 3), round(dy / far, 3)] if far > 0.5 else [0.0, 1.0]

    def public(self) -> dict | None:
        """The map played, as the screens get it; with the other places where characters stand at the same time ("ailleurs"): each
        screen shows the one where its own character is (web/app.js ownMap)."""
        out = self._public()
        if out and self.levels:
            out["ailleurs"] = []
            for place in list(self.levels):
                with self._at(place):
                    other = self._public()
                if other:
                    out["ailleurs"].append(other)
        return out

    def _public(self) -> dict | None:
        if not self.map:
            return None
        sight = self.vision()
        known = self.memory.get(self.place, set()) if sight is not None else None
        # fog of war: what is in sight now and what was seen before, the same on every screen and after a reload; a thing never seen is not sent
        fog = {"brume": True, "vue": self._cell_runs(sight), "vu": self._cell_runs(known)} if sight is not None else {"brume": False}
        unknown = (lambda o: not any((x, y) in known for x in range(o["x"], o["x"] + o["w"]) for y in range(o["y"], o["y"] + o["h"]))) if known is not None else (lambda o: False)
        return {"lieu": self.place, **fog, "image": self.map["image"], "cols": self.map["cols"], "rows": self.map["rows"], "regard": self.facing(),
                "sombre": bool(self.map.get("sombre")), "labyrinthe": bool(self.map.get("labyrinthe")), "pions": [self._shown(k, t, sight) for k, t in self.tokens.items() if self._seen(t)],
                "effet": self.effect and {k: self.effect[k] for k in ("nom", "forme", "cells")},
                "liens": [{"i": k["i"], "nom": k["nom"], "en": k.get("en") or "", "cases": [list(c) for c in k["cells"]], "vers": k["vers"], "sens": "haut" if k.get("sens") == "haut" else "bas",
                           "moyen": str(k.get("moyen") or ""), "hauteur": k.get("hauteur") or 0, **({"test": k["test"]} if isinstance(k.get("test"), dict) else {})} for k in self.links()],
                "objets": [{**{k: o[k] for k in ("nom", "genre", "x", "y", "w", "h", "etat", "angle", "dx", "dy", "echelle")}, "img": "decor/" + self._picture(o),
                            "lumiere": self._state(o).get("lumiere", 0), "pivot": self._state(o).get("pivot", 0), "seuil": bool(self.kinds().get(o["genre"], {}).get("mur")), "peint": bool(o.get("peint")) and o["peint"] == o["etat"], "gestes": self._state(o).get("gestes", [])} for o in self.objects.values() if not o["cache"] and self._picture(o) and not unknown(o)],
                # for the previews on the players' screens: where nobody can stand, and which of those places also hide what is behind
                # "lent": squares that cost double (something to climb on, water)
                **({"bloque": self._runs("#x") + self._things_cells("bloque"), "murs": self._runs("#") + self._things_cells("opaque"), "lent": self._runs("o~") + self._things_cells("lent"),
                    "vide": self._runs("x")}          # the void: one cannot stand there, but one can jump over it
                   if self.map.get("grille") else
                   {"bloque": self.map.get("interdit_zones", []) + [[x, y, x, y] for x, y in self.map.get("interdit", [])], "lent": [],
                    "murs": [z for i, z in enumerate(self.map.get("interdit_zones", [])) if i in self.map.get("opaque", [])]})}

    def note(self) -> str:
        """What the GM needs each turn: where everyone is and how far apart, in metres."""
        pcs = [t for t in self.tokens.values() if t["pj"]]
        others = [t for t in self.tokens.values() if not t["pj"]]
        parts = []
        for t in pcs + others:
            near = [f"{o['nom']} à {self.distance(t, o):g} m" for o in (others if t["pj"] else pcs)]
            unseen = "" if self._seen(t) else (" [caché des joueurs]" if t.get("cache") else " [hors de vue des joueurs]" if self._fog() else " [dans le noir, invisible des joueurs]")
            # in the dark, what is not the rule: a character without its torch, a creature holding up a light
            lit = "" if not self.map.get("sombre") or t.get("mort") else (" (sans lumière)" if not t.get("lamp") else "") if t["pj"] else f" ({t.get('tient') or 'lanterne'} allumée)" if t.get("lamp") else ""
            parts.append(f"{t['nom']}{' (corps, mort)' if t.get('mort') else ''} [{t['x']},{t['y']}] {self._zone_name(t)}{self._stands(t)}{lit}{unseen}" + (f" ({', '.join(near)})" if near else ""))
        if self.effect:
            parts.append(f"zone d'effet « {self.effect['nom']} » : touche " + (", ".join(self.effect["touches"]) or "personne"))
        if self.objects:
            parts.append("objets : " + ", ".join(f"{o['nom']} [{o['x']},{o['y']}] {o['etat']}" + (f" (piège : {o['genre']})" if self._trap(o) else "")
                                                 + (" [caché des joueurs]" if o["cache"] else "") for o in self.objects.values()))
        for place in list(self.levels):          # characters on another map at the same time: where they are, for the GM
            with self._at(place):
                there = [f"{t['nom']} [{t['x']},{t['y']}] {self._zone_name(t)}{self._stands(t)}" + ("" if self._seen(t) else " [caché des joueurs]") for t in self.tokens.values()]
            parts.append(f"sur l'autre lieu `{place}`, où sont aussi des personnages : " + ", ".join(there))
        told, self.alerts = list(dict.fromkeys(self.alerts)), []
        text = (f"(carte `{self.place}` : " if self.levels else "(carte : ") + " ; ".join(parts) + ")" if parts else "(carte : aucun pion)"
        return text + "".join(f"\n(déplacement : {a})" for a in told)

    def prompt_section(self) -> str:
        cat = self.catalog()
        lines = ["# CARTES DES LIEUX", "",
                 "Types de pions disponibles pour `type` : " + ", ".join(sorted(k for k, v in cat.get("types", {}).items() if not v.startswith("livre/"))) + ".",
                 *(["Créatures qui ont leur propre image, à écrire telles quelles dans `type` : " + ", ".join(cat["liste"]) + "."] if cat.get("liste") else []), ""]
        if self.kinds():
            lines += ["Objets qui changent, pour `objets` (genre : états possibles, le premier est celui d'un objet neuf) : "
                      + " ; ".join(f"{k} : {', '.join([v['defaut']] + [e for e in v['etats'] if e != v['defaut']])}" for k, v in self.kinds().items() if not v.get("piege")) + ".", ""]
            if not self.game and any(v.get("piege") for v in self.kinds().values()):
                lines += traps.prompt_lines()
        for path in sorted(self.maps_dir.glob("*.json")):
            m = json.loads(path.read_text(encoding="utf-8"))
            zones = "; ".join(f"{n} [{c[0]},{c[1]}]" for n, c in m.get("zones", {}).items())
            lines.append(f"- Lieu `{path.stem}` ({m['cols']} colonnes sur {m['rows']} lignes, colonne 0 à gauche, ligne 0 en haut). "
                         f"{m.get('description', '')} Zones : {zones}. Entrée des joueurs : {m.get('arrivee')}.")
            for item in m.get("decor", []):       # what the players see painted: the story is told with these things, where they are
                where = ", ".join(f"[{a},{b}]" if (a, b) == (c, d) else f"[{a},{b}] à [{c},{d}]" for a, b, c, d in item["cases"])
                cells = sum((c - a + 1) * (d - b + 1) for a, b, c, d in item["cases"])
                count = ("un seul élément" if len(item["cases"]) == 1 else f"{len(item['cases'])} endroits distincts") + (f", {cells} cases en tout" if cells > 1 else ", une case")
                lines.append(f"  - {item['nom']} ({count}) : {where}" + (f". {item['note']}" if item.get("note") else ""))
            for link in m.get("liens", []):       # where one goes down or up to another map: the players' screens offer it, the table moves them
                test = link.get("test") if isinstance(link.get("test"), dict) else None
                lines.append(f"  - passage vers `{link.get('vers')}` : {link.get('nom')} ({'monter' if link.get('sens') == 'haut' else 'descendre'}"
                             + (f", {test.get('comp')} DD {test.get('dd')}, raté : chute" if test else "") + (", chute" if link.get("moyen") == "saut" else "")
                             + (f" de {link.get('hauteur')} m" if test or link.get("moyen") == "saut" else "") + ") depuis "
                             + ", ".join(f"[{c[0]},{c[1]}]" if len(c) == 2 else f"[{c[0]},{c[1]}] à [{c[2]},{c[3]}]" for c in link.get("cases", [])))
            for o in m.get("objets", []):         # the things of the place that change during the game
                lines.append(f"  - objet « {o['nom']} » ({o['genre']}, {o.get('etat') or self.kinds().get(o['genre'], {}).get('defaut', '')}" + (", caché des joueurs" if o.get("cache") else "")
                             + f") en [{o['case'][0]},{o['case'][1]}]" + treasure.thing_note(o["genre"], o.get("note") or ""))
        return "\n".join(lines)

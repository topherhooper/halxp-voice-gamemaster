"""Other games a table adds for itself, next to the fifth edition rules the table was built for.

A game is a folder `data/games/<id>/` (git-ignored: it usually comes from books the table owns):

    game.json          {"nom": "...", "description": "...", "variantes": {"nom": "Tier", "liste": [{"id": "1", "nom": "Tier I"}]}}
    rules.md           the rules as the game master must apply them, in the table's language (rules.<lang>.md wins when it exists)
    adventures/        <id>.md and <id>.fiche.json, as in data/adventures/ (a <lang>/ folder wins for that language)
    characters/        ready-made characters: {"modele": {"nom", "cadre", "resume"}, "fiche": {a sheet}, "variantes": {"<id>": {keys that replace the sheet's}}}
    maps/              <place>.json, as in data/maps/
    art/               pictures, named "jeu/<id>/<file>" wherever a picture is named (a map's image, a card's image, a portrait)
    tokens.json        {"types": {...}, "noms": {...}}: the pictures of its creatures, over data/tokens.json

An adventure of a game is played with that game's rules: the game master is given rules.md in place of the fifth edition, the
game's maps and creatures only, and none of what the table keeps for the fifth edition (death saving throws, concentration,
encounter budget, treasure). The sheets keep the table's own shape (data/characters/), so the screens show and roll them as usual.
"""
import copy
import json
import os
import re
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
ID_RE = re.compile(r"[a-z0-9][a-z0-9_-]{0,60}")
ART = "jeu/"                    # a game's picture is named jeu/<game>/<file>


def folder() -> Path:
    return Path(os.environ.get("DND_GAMES") or DATA / "games")          # a test table brings its own


def _json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def get(game_id: str | None) -> dict | None:
    """A game by its id: what game.json says, with its id and its folder."""
    if not game_id or not ID_RE.fullmatch(str(game_id)):
        return None
    data = _json(folder() / str(game_id) / "game.json")
    if not isinstance(data, dict):
        return None
    return {**data, "id": str(game_id), "nom": str(data.get("nom") or game_id), "dir": folder() / str(game_id)}


def every() -> list[dict]:
    if not folder().is_dir():
        return []
    return [g for g in (get(p.name) for p in sorted(folder().iterdir()) if p.is_dir()) if g]


def adventure_file(adventure_id: str, lang: str = "fr", suffix: str = ".md") -> tuple[dict, Path] | None:
    """The game an adventure belongs to and its file in the table's language, or None when no game holds it."""
    if not ID_RE.fullmatch(adventure_id or ""):
        return None
    for game in every():
        base = game["dir"] / "adventures"
        if (base / f"{adventure_id}.md").exists():
            own = base / lang / f"{adventure_id}{suffix}"
            return game, own if own.exists() else base / f"{adventure_id}{suffix}"
    return None


def of_adventure(adventure_id: str) -> dict | None:
    found = adventure_file(adventure_id)
    return found[0] if found else None


def adventures() -> list[tuple[dict, str]]:
    """Every adventure of every game: (game, adventure id)."""
    return [(g, p.stem) for g in every() for p in sorted((g["dir"] / "adventures").glob("*.md"))]


def public(game: dict) -> dict:
    """What a screen may know of a game: its name, its variants and the characters it offers."""
    return {"id": game["id"], "nom": game["nom"], "description": game.get("description", ""),
            "variantes": game.get("variantes") if isinstance(game.get("variantes"), dict) else None, "modeles": templates(game)}


# ---- the rules the game master is given -------------------------------------------------------------------------------
ROLE = "une partie de Donjons & Dragons"
RULES = "Règles : D&D 5e"
SWAP = ("Règles : cette partie ne se joue pas avec D&D mais avec « {nom} ». Ses règles sont données plus bas, dans la section « RÈGLES DU JEU » : "
        "elles font foi. Partout où la suite de ces consignes parle des règles de D&D (jets de dés, combat, sorts, repos, mort, niveaux, monnaie, "
        "objets magiques), applique à la place les règles de ce jeu, et ne demande jamais un jet que ces règles ne prévoient pas. Ce qui ne concerne "
        "que la table reste valable tel quel : le format de sortie, la voix, les dés montrés, la carte, les pions, les repères audio. Seuls existent "
        "les classes, les capacités, les objets et les créatures des fiches, de ces règles et de l'aventure. La table ne tient elle-même aucune règle "
        "de ce jeu (ni concentration, ni jets contre la mort, ni pièges) : c'est toi qui les appliques.")


def rules_text(game: dict, lang: str = "fr") -> str:
    for name in (f"rules.{lang}.md", "rules.md"):
        try:
            return (game["dir"] / name).read_text(encoding="utf-8").strip()
        except OSError:
            continue
    return ""


def gm_rules(prompt: str, game: dict, lang: str = "fr") -> str:
    """The game master's instructions for a game that is not the fifth edition: the line that names the rules is replaced, the game's
    own rules are added at the end. The rest (output format, voice, map) is the table's and stays."""
    lines = prompt.split("\n")
    at = next((i for i, line in enumerate(lines) if line.startswith(RULES)), None)
    if at is None or ROLE not in prompt:
        raise RuntimeError("prompts/gm_system.md no longer names the fifth edition the way server/games.py expects: update server/games.py")
    lines[at] = SWAP.format(nom=game["nom"])
    return "\n".join(lines).replace(ROLE, f"une partie de « {game['nom']} », un jeu de rôle", 1) + f"\n\n# RÈGLES DU JEU : {game['nom']}\n\n" + rules_text(game, lang)


# ---- ready-made characters ----------------------------------------------------------------------------------------------
def _template(game: dict, template_id: str) -> dict | None:
    if not ID_RE.fullmatch(template_id or ""):
        return None
    data = _json(game["dir"] / "characters" / f"{template_id}.json")
    return data if isinstance(data, dict) and isinstance(data.get("fiche"), dict) else None


def templates(game: dict) -> list[dict]:
    out = []
    for p in sorted((game["dir"] / "characters").glob("*.json")):
        t = _template(game, p.stem)
        if t:
            about = t.get("modele") if isinstance(t.get("modele"), dict) else {}
            out.append({"id": p.stem, "nom": str(about.get("nom") or t["fiche"].get("classe") or p.stem), "cadre": str(about.get("cadre") or ""),
                        "resume": str(about.get("resume") or ""), "portrait": t["fiche"].get("portrait") or "",
                        "variantes": sorted(t["variantes"]) if isinstance(t.get("variantes"), dict) else []})
    return out


def new_sheet(game: dict, template_id: str, variant: str | None, name: str, player: str = "") -> dict | None:
    """A character sheet made from one of the game's ready-made characters: the sheet of the template, then the keys of the variant
    chosen (a tier, a level...) over it. None when the template or the variant does not exist."""
    t = _template(game, template_id)
    if not t:
        return None
    sheet = copy.deepcopy(t["fiche"])
    variants = t.get("variantes") if isinstance(t.get("variantes"), dict) else {}
    if variants:
        if str(variant) not in variants or not isinstance(variants[str(variant)], dict):
            return None
        sheet.update(copy.deepcopy(variants[str(variant)]))
        sheet["variante"] = str(variant)
    sheet.update({"nom": " ".join(str(name).split())[:40], "joueur": " ".join(str(player).split())[:40], "jeu": game["id"], "modele": template_id})
    return sheet


def fits(sheet: dict, game: dict | None) -> bool:
    """Whether a sheet belongs to the game being played (None: the fifth edition)."""
    return (sheet.get("jeu") or None) == (game["id"] if game else None)


# ---- pictures and maps ----------------------------------------------------------------------------------------------------
def art_file(name: str) -> Path | None:
    """The file of a game's picture named jeu/<game>/<file>, or None (no such game, no such file, or a name that climbs out)."""
    m = re.fullmatch(r"jeu/([a-z0-9][a-z0-9_-]{0,60})/([\w][\w.-]{0,120})", name or "")
    if not m:
        return None
    path = folder() / m.group(1) / "art" / m.group(2)
    return path if path.is_file() else None


def tokens(game: dict) -> dict:
    """The game's own token pictures, shaped like data/tokens.json."""
    data = _json(game["dir"] / "tokens.json")
    return data if isinstance(data, dict) else {}

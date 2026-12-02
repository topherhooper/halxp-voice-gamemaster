"""No server: another game than the fifth edition (data/games/<id>/, server/games.py). A small made-up game is written in a
temporary folder; its adventure is listed with the table's own, the game master gets its rules in place of the fifth edition's,
its ready-made characters become sheets, its maps and pictures are the ones the board uses, and the table keeps none of the
fifth edition's rules while it is played."""
import asyncio, json, os, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.environ["DND_TTS"] = "off"
os.environ["DND_LIGHTS"] = "off"
os.environ["DND_LANGUAGE"] = "fr"          # the test table plays in French whatever data/config.json says
tmp = tempfile.TemporaryDirectory()
os.environ["DND_GAMES"] = str(Path(tmp.name) / "games")
from server import app, games

results = {}


def check(name, ok, detail=""):
    results[name] = bool(ok)
    print(("PASS " if ok else "FAIL ") + name + (f" — {detail}" if detail else ""), flush=True)


def write(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(data if isinstance(data, str) else json.dumps(data, ensure_ascii=False), encoding="utf-8")


home = Path(os.environ["DND_GAMES"]) / "petit-jeu"
write(home / "game.json", {"nom": "Le Petit Jeu", "description": "Un jeu d'essai.", "variantes": {"nom": "Palier", "liste": [{"id": "1", "nom": "Palier un"}, {"id": "2", "nom": "Palier deux"}]}})
write(home / "rules.md", "Dans ce jeu on ne lance qu'un dé six. Un personnage à zéro s'endort.")
write(home / "rules.en.md", "In this game only a six-sided die is rolled.")
write(home / "adventures" / "petit-jeu-la-mare.md", "# La mare aux grenouilles\n\nPlace `pj_mare`. Une grenouille géante garde le pont.\n")
write(home / "adventures" / "petit-jeu-la-mare.fiche.json", {"accroche": "Une grenouille sur le pont.", "niveaux": [1, 2], "joueurs": [1, 4], "image": "jeu/petit-jeu/carte.jpg"})
write(home / "adventures" / "en" / "petit-jeu-la-mare.md", "# The Frog Pond\n\nPlace `pj_mare`.\n")
write(home / "characters" / "lutin.json", {"modele": {"nom": "Lutin", "cadre": "La mare", "resume": "Petit et malin."},
                                           "fiche": {"classe": "Lutin", "niveau": 1, "pv_max": 5, "ca": 11, "attaques": [{"nom": "Caillou", "bonus": "", "degats": "1"}]},
                                           "variantes": {"1": {"niveau": 1}, "2": {"niveau": 2, "pv_max": 8, "attaques": [{"nom": "Caillou", "bonus": "+2", "degats": "1d4"}]}}})
write(home / "maps" / "pj_mare.json", {"cols": 4, "rows": 3, "image": "jeu/petit-jeu/carte.jpg", "arrivee": "rive", "description": "Une mare.", "zones": {"rive": [0, 0], "pont": [2, 1]},
                                       "grille": ["....", ".~~.", "...."]})
write(home / "tokens.json", {"types": {"Grenouille géante": "jeu/petit-jeu/grenouille.jpg"}})
(home / "art").mkdir()
(home / "art" / "carte.jpg").write_bytes(b"jpg")
(home / "art" / "grenouille.jpg").write_bytes(b"jpg")
(Path(os.environ["DND_GAMES"]) / "pas-un-jeu").mkdir()          # a folder without game.json is not a game

# ---- the game and its adventure are found --------------------------------------------------------------------------------
game = games.get("petit-jeu")
check("a folder with game.json is a game, one without is not", [g["id"] for g in games.every()] == ["petit-jeu"] and game["nom"] == "Le Petit Jeu")
check("an id that climbs out of the folder is no game", games.get("../petit-jeu") is None and games.get("") is None)
check("its adventure belongs to it; an adventure of the table belongs to none",
      (games.of_adventure("petit-jeu-la-mare") or {}).get("id") == "petit-jeu" and games.of_adventure("phare-de-brumesel") is None)
check("the adventure is read in the table's language when the game has it", app.adventure_path("petit-jeu-la-mare", "en").read_text(encoding="utf-8").startswith("# The Frog Pond")
      and app.adventure_path("petit-jeu-la-mare", "fr").read_text(encoding="utf-8").startswith("# La mare"))
check("its card is found, in French when the language has none", json.loads(app.adventure_path("petit-jeu-la-mare", "en", ".fiche.json").read_text(encoding="utf-8"))["niveaux"] == [1, 2])
listed = asyncio.run(app.adventures())
mine = next((a for a in listed if a["id"] == "petit-jeu-la-mare"), None)
check("it is listed with the table's adventures and its card says which game it is",
      mine and mine["jeu"] == {"id": "petit-jeu", "nom": "Le Petit Jeu"} and mine["title"] == "La mare aux grenouilles" and any(not a.get("jeu") for a in listed), str(mine))
check("the table's own adventures still resolve", app.adventure_path("phare-de-brumesel", "fr").exists() and app.adventure_path("phare-de-brumesel", "en").parent.name == "en")

# ---- the game master's instructions ------------------------------------------------------------------------------------------
with tempfile.TemporaryDirectory() as chars:
    app.CHAR_DIR = Path(chars)
    t = app.Table()
    made = games.new_sheet(game, "lutin", "2", "  Pim  ", "Zoé")
    check("a ready-made character becomes a sheet: the variant's keys replace the template's, the game is written on it",
          made and made["nom"] == "Pim" and made["pv_max"] == 8 and made["ca"] == 11 and made["attaques"][0]["degats"] == "1d4" and made["jeu"] == "petit-jeu"
          and made["variante"] == "2" and made["modele"] == "lutin" and made["joueur"] == "Zoé", str(made))
    check("an unknown template or variant gives nothing", games.new_sheet(game, "ogre", "1", "X") is None and games.new_sheet(game, "lutin", "9", "X") is None
          and games.new_sheet(game, "../lutin", "1", "X") is None)
    write(Path(chars) / "pim.json", {**made, "id": "pim"})
    write(Path(chars) / "roland.json", {"id": "roland", "nom": "Roland", "niveau": 3, "classe": "Guerrier"})

    t.game = games.of_adventure("petit-jeu-la-mare")
    t.board.play(t.game)
    said = t.system_prompt("petit-jeu-la-mare")
    check("the game master is told the game and given its rules", "« Le Petit Jeu »" in said and "# RÈGLES DU JEU : Le Petit Jeu" in said and "ne lance qu'un dé six" in said)
    check("the fifth edition is no longer named as the rules, nor its content given",
          "Règles : D&D 5e" not in said and "partie de Donjons & Dragons" not in said and not any(h in said for h in ("# TRAINS DE VIE", "# BESTIAIRE", "# OBJETS MAGIQUES", "# ÉQUILIBRE DES COMBATS", "# BUTIN", "# PROFILS DES CRÉATURES")))
    check("the adventure is there, and only the game's own maps", "Une grenouille géante garde le pont" in said and "Lieu `pj_mare`" in said and "Lieu `taverne`" not in said)
    check("with nobody seated, the party is the sheets made for this game", [s["nom"] for s in t.party()] == ["Pim"] and '"Pim"' in said and '"Roland"' not in said)
    t.lang_was, app.Table.lang = app.Table.lang, property(lambda self: "en")
    check("an English table gets the English rules of the game", "only a six-sided die" in t.system_prompt("petit-jeu-la-mare"))
    app.Table.lang = t.lang_was

    # the table keeps none of the fifth edition's rules in another game
    t.state = {"started": True, "combat": {"round": 1, "tour": "Pim", "initiative": [{"nom": "Pim", "init": 3, "pj": True}]}, "pv": {"Pim": {"pv": 0, "max": 8}}}
    t.cast = None
    check("no death saving throw is asked by the table", t.table_rules({"pv": {"Pim": {"pv": 4, "max": 8}}}) == [] and not t.state.get("jets"))
    check("no encounter is weighed", t.balance_line() == "")
    t.look_up(["Zombie"])
    check("a creature looked up is answered by the game, not by the bestiary", not t.sheets_due and "ce jeu n'a pas de fiches" in t.notes_due[-1])

    # the board: the game's map, its picture, its token
    t.board.reset(t.party())
    t.board.apply({"lieu": "pj_mare"})
    t.board.apply({"pions": [{"nom": "Coa", "type": "grenouille géante", "zone": "pont"}]})
    shown = t.board.public()
    check("the game's map is played with its picture", shown and shown["image"] == "jeu/petit-jeu/carte.jpg" and shown["cols"] == 4, str(shown and shown.get("image")))
    check("its creatures have their own picture", next((p["img"] for p in shown["pions"] if p["nom"] == "Coa"), "") == "jeu/petit-jeu/grenouille.jpg", str(shown["pions"]))

    # back to the fifth edition: everything as before
    t.game = games.of_adventure("phare-de-brumesel")
    t.board.play(t.game)
    t.cast = None
    back = t.system_prompt("phare-de-brumesel")
    check("an adventure of the table is played as before", t.game is None and "Règles : D&D 5e" in back and "RÈGLES DU JEU" not in back and "Lieu `pj_mare`" not in back
          and [s["nom"] for s in t.party()] == ["Roland"])

# ---- pictures --------------------------------------------------------------------------------------------------------------
check("a game's picture is found by its name", games.art_file("jeu/petit-jeu/carte.jpg") == home / "art" / "carte.jpg")
check("a name that climbs out, another folder or a missing file gives nothing",
      all(games.art_file(n) is None for n in ("jeu/petit-jeu/../game.json", "jeu/../petit-jeu/art/carte.jpg", "jeu/petit-jeu/absente.jpg", "jeu/petit-jeu/", "carte.jpg", "jeu/petit-jeu/sous/carte.jpg")))
about = games.public(game)
check("the screens learn the game's variants and characters, not its folder",
      about["variantes"]["nom"] == "Palier" and about["modeles"] == [{"id": "lutin", "nom": "Lutin", "cadre": "La mare", "resume": "Petit et malin.", "portrait": "", "variantes": ["1", "2"]}] and "dir" not in about, str(about))

tmp.cleanup()
print("RESULT " + ("PASS" if all(results.values()) else "FAIL"))
sys.exit(0 if all(results.values()) else 1)

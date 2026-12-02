"""Every test of the table in one command, with a summary.

    python tools/run_tests.py [--fast | --browser | --all] [--two-tables] [--list] [pattern ...]

  --fast      (default) pure Python on the rules and the data: no server, no browser, no network, no GPU, no model.
  --browser   the browser and end-to-end tests: each one gets its own scripted test table (DND_ENGINE=script, no model,
              voices and lamp off), started here on a free port of 8460-8469 and stopped by its PID right after the test.
              One table at a time. The test reads the port from DND_TEST_PORT.
  --all       both.
  --two-tables  also the few tests that need two tables at once (left out by default: one table at a time on this PC).
  --list      print the classification and stop.
  pattern     only the tests whose path contains one of these words.

EXCLUDED lists the benches and tests that are never run here (they cost money, or need a real model, voice, GPU,
internet, accounts or devices), with the reason. A test passes when it exits with 0 and prints no "RESULT FAIL" (and,
for a test without a RESULT line, no line starting with FAIL). Exit code 1 when any test fails.

Every Chromium a test launches must be muted (--mute-audio): the runner refuses to start when one is not, so no sound
ever comes out of the PC during a run (the nightly one included).

Browser tests run inside `hal-run --heavy` when it is installed (the run waits for the machine's heavy queue and
nothing it starts can outlive it); DND_TESTS_CONTAINED=1 says the run is already inside it.
"""
import argparse
import os
import re
import shutil
import socket
import ssl
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PY = sys.executable
PORTS = range(8460, 8470)
CHARS = ROOT / "runtime" / "test" / "characters"
# The game master of a table without a script of its own: it opens the trial adventure on the quay (the party placed on the
# village map), then answers "Rien ne se passe." The real GM used to do this opening for the "no GM" browser tests.
DEFAULT_SCRIPT = "bench/table_script.txt"
TRIAL = ("data/essai/characters/tancrede.json", "data/essai/characters/valere.json")          # the sheets most browser tests expect
E2E = ("data/essai/characters/tancrede.json", "bench/characters/test-lysa.json")             # the scripted games of tools/test_*_e2e.py

# ---------------------------------------------------------------- classification ----
# FAST: path -> arguments. `public`: False when the test needs what only the family's copy has (the books' data,
# player sheets, the purchased sounds); the public copy skips it when that data is missing (see needs_private()).
FAST = {
    "bench/balance_test.py": [],
    "bench/chapters_test.py": [],
    "bench/engine_test.py": ["--no-model"],          # its last part plays two real turns: --no-model skips it
    "bench/foes_ledger_test.py": [],
    "bench/games_test.py": [],
    "bench/fog_lit_test.py": [],
    "bench/lamp_test.py": [],
    "bench/links_test.py": [],
    "bench/loot_test.py": [],
    "bench/roll_call_test.py": [],
    "bench/route_test.py": [],
    "bench/rules_test.py": [],
    "bench/settle_test.py": [],
    "bench/shove_test.py": [],
    "bench/map_variants_test.py": [],
    "bench/sheet_lock_test.py": [],
    "bench/test_brain_parse.py": [],
    "bench/test_fog.py": [],
    "bench/test_tactical.py": [],
    "bench/turn_over_test.py": [],
    "bench/walk_note_test.py": [],
    "bench/walk_path_test.py": [],
    "bench/voice_pool_test.py": [],
    "bench/backup_test.py": ["--no-server"],        # its second part, on a table, is in BROWSER
    "bench/items_test.py": ["unit"],                 # its second part needs the real GM
    "tools/test_jump.py": [],
    "tools/test_traps.py": [],
}

# BROWSER: (test, args, table) in run order. table = {"env": {...}, "script": file, "group": name}: tests of one group
# share one table, started before the first and stopped after the last (living light needs the game board look began).
B = lambda path, *args, **table: (path, list(args), table)          # noqa: E731
BROWSER = [
    B("bench/adventure_cards_test.py"),
    B("bench/armor_test.py"),
    B("bench/artificer_test.py"),
    B("bench/asks_test.py"),
    B("bench/audio_test.py", timeout=900),          # plays every cue for 2.5 s,
    B("bench/backup_test.py"),
    B("bench/bag_test.py"),
    B("bench/beat_test.py"),
    B("bench/campaign_cards_test.py"),
    B("bench/conds_test.py"),
    B("bench/confirm_test.py"),
    B("bench/corpse_test.py"),
    B("bench/dice3d_test.py"),
    B("bench/dice_same_test.py"),
    B("bench/dice_view_test.py"),
    B("bench/eco_menu_test.py"),
    B("bench/edit_lock_test.py", env={"DND_EDIT": "regles", "DND_TABLE_CODE": "code-du-test"}),
    B("bench/essai_party_test.py", env={"DND_ESSAI": "1"}),
    B("bench/feat_use_test.py"),
    B("bench/feats_test.py"),
    B("bench/fig_sheet_test.py"),
    B("bench/fight_fx_test.py"),
    B("bench/figs_default_test.py"),
    B("bench/figs_test.py"),
    B("bench/fig_click_test.py"),
    B("bench/form_bag_spells_test.py"),
    B("bench/form_worn_test.py"),
    B("bench/fx_test.py"),
    B("bench/gm_dice_test.py"),
    B("bench/initiate_test.py"),
    B("bench/inventory_test.py"),
    B("bench/lifestyle_test.py"),
    B("bench/log_pace_test.py"),
    B("bench/maneuvers_test.py"),
    B("bench/map_grid_test.py"),
    B("bench/moment_test.py", script="bench/moment_script.txt"),
    B("bench/move_preview_test.py"),
    B("bench/nat_test.py"),
    B("bench/one_choice_test.py"),
    B("bench/options_test.py"),
    B("bench/path_test.py"),
    B("bench/preview_test.py"),
    B("bench/prof_test.py"),
    B("bench/quick_sheet_test.py"),
    B("bench/roll_stack_test.py"),
    B("bench/scene_dice_test.py"),
    B("bench/seat_back_test.py"),
    B("bench/seat_take_test.py"),
    B("bench/sheet_icons_test.py"),
    B("bench/sheet_progress_test.py"),
    B("bench/spells_owed_test.py"),
    B("bench/start_flow_test.py"),
    B("bench/studio_test.py"),
    B("bench/subclass_test.py"),
    B("bench/subtitle_test.py"),
    B("bench/tabs_test.py"),
    B("bench/talk_height_test.py"),
    B("bench/voice_setup_test.py", env={"DND_VOICE_CHOICES": "runtime/test/voix_choix.json"}),
    B("bench/temp_hp_test.py"),
    B("bench/things_test.py", script="bench/things_script.txt"),
    B("bench/turn_dock_test.py"),
    B("bench/vfx_test.py"),
    B("bench/voice_pause_test.py"),
    B("bench/world_test.py"),
    B("bench/worn_test.py"),
    B("tools/test_traps_e2e.py", script="tools/test_traps_script.txt", chars=E2E),
    B("tools/test_join_leave_e2e.py", script="tools/test_join_script.txt", chars=E2E),
    B("tools/test_board_look_e2e.py", script="tools/test_board_look_script.txt", group="look", chars=E2E),
    B("tools/test_living_light_e2e.py", script="tools/test_board_look_script.txt", group="look", chars=E2E),
    B("tools/test_walk_e2e.py", script="tools/test_board_look_script.txt", chars=E2E),
    B("tools/test_torch_e2e.py", script="tools/test_torch_script.txt", chars=E2E),
    B("tools/test_units_e2e.py", script="tools/test_units_script.txt", chars=E2E),
    B("tools/test_leap_e2e.py", script="tools/test_leap_script.txt", chars=E2E),
    B("tools/test_climb_e2e.py", script="tools/test_climb_script.txt", chars=E2E),
    B("tools/test_shove_e2e.py", script="tools/test_shove_script.txt", chars=E2E),
    B("tools/test_music_e2e.py", script="tools/test_music_script.txt", chars=E2E),          # Settings → Music is being redesigned (30 Nov): a failure here may be that work
]

GOOGLE = {"DND_ACCOUNTS": "on", "DND_TABLES": "multi", "DND_TABLES_DIR": "runtime/test/comptes",
          "DND_OIDC_AUTH_URL": "http://localhost:8455/auth", "DND_OIDC_TOKEN_URL": "http://localhost:8455/token",
          "DND_OIDC_ISSUER": "http://localhost:8455", "DND_GOOGLE_CLIENT_ID": "essai-client",
          "DND_GOOGLE_CLIENT_SECRET": "essai-secret", "DND_SUPER_ADMIN_EMAIL": "chef@exemple.test"}
BROWSER.append(B("bench/invites_test.py", env=GOOGLE))          # one table with accounts; the test answers as Google on 8455 itself
# Tests that need two tables at the same time: only with --two-tables. (test, args, [env of table 1, env of table 2])
TWO_TABLES = [
    ("bench/accounts_test.py", [], [GOOGLE, {}]),
    ("bench/tables_test.py", [], [{"DND_TABLES": "multi"}, {}]),
    ("bench/content_free_test.py", [], [{"DND_CONTENT": "srd"}, {}]),
]

EXCLUDED = {
    # real model (subscription or API), or costs money
    "bench/aim_test.py": "real GM (model)",
    "bench/bestiary_test.py": "real GM (model)",
    "bench/book_pieces_test.py": "real GM (model)",
    "bench/campagne_test.py": "real GM (model) for its table part",
    "bench/campaign_test.py": "real GM (model) and the archivist",
    "bench/conditions_test.py": "real GM (model)",
    "bench/e2e_ws.py": "real GM (model) and voices",
    "bench/browser_test.py": "real voices (/tts/), Whisper on a recorded sentence and the real GM answering it",
    "bench/seat_test.py": "real GM answering a roll and real voices (counts the sounds played)",
    "bench/voix_test.py": "makes every voice's sample with the real voices (Edge TTS online, ElevenLabs paid)",
    "bench/essai_test.py": "real GM (model)",
    "bench/fog_screen_test.py": "real GM (model)",
    "bench/game_screen_test.py": "real GM (model) places the tokens",
    "bench/levelup_test.py": "real GM (model) for its last part",
    "bench/look_test.py": "real GM (model)",
    "bench/money_test.py": "real GM (model)",
    "bench/own_character_test.py": "real GM (model)",
    "bench/sound_reload_test.py": "real GM (model)",
    "bench/spells_test.py": "real GM (model) for its last part",
    "bench/story_test.py": "real assistant (model)",
    "bench/table_layout_test.py": "real GM (model)",
    "bench/turn_test.py": "real GM (model)",
    "bench/voice_cast_test.py": "real GM (model) and real voices (DND_TTS=on)",
    "bench/playtest.py": "a whole session against the real GM, players played by a second model",
    "bench/test_campaign.py": "the archivist (model) on a real session log",
    "tools/test_adventure_start_e2e.py": "real GM (model) plays each first scene",
    "bench/maps_tour.py": "real GM (model) walks every place; a capture tool",
    "bench/model_bench.py": "benchmark of models: costs money",
    "bench/brain_bench.py": "benchmark of the model brain",
    "bench/brain_combat_bench.py": "benchmark of the model brain",
    "bench/brain_full_bench.py": "benchmark of the model brain",
    "bench/cost_bench.py": "measures the cost of real model turns",
    "bench/engine_api_probe.py": "pay-per-use API turns: costs money",
    # voices, GPU, speech recognition
    "bench/kyutai_bench.py": "TTS benchmark on the GPU",
    "bench/kyutai_bench_final.py": "TTS benchmark on the GPU",
    "bench/quick_test.py": "Kyutai TTS on the GPU",
    "bench/chatterbox_fr_bench.py": "TTS benchmark on the GPU",
    "bench/tts_bench.py": "online TTS engines (internet, some paid)",
    "bench/tts_pytorch.py": "TTS model on the GPU",
    "bench/tts_pytorch_streaming.py": "TTS model on the GPU",
    "bench/list_voices.py": "lists voices of an online repository (internet)",
    "bench/mic_test.py": "speech recognition model (Whisper) on a recorded sentence",
    # devices, accounts, internet
    "bench/lights_e2e.py": "the room's real lamp and the real GM",
    "bench/test_lights.py": "the room's real WiZ bulb",
    "bench/google_check.py": "Google's real sign-in servers and the table's secrets",
    # tools, audits and probes: no pass/fail
    "bench/shot.py": "screenshot tool, not a test",
    "bench/phone_shots.py": "screenshots of the live table (8443), not a test",
    "bench/turn_dock_probe.py": "probe with JavaScript given by hand, not a test",
    "bench/feature_buttons_audit.py": "audit that prints findings, no pass/fail",
    "bench/flat_buttons_audit.py": "audit that prints findings, no pass/fail",
}

# Fast tests that need the family's own data (books, purchased sounds): skipped when it is missing (the public copy).
PRIVATE_DATA = {}


def needs_private(test):
    """The reason a fast test cannot run in this copy, or ''."""
    if not (ROOT / test).exists():
        return "not in this copy"
    for path in PRIVATE_DATA.get(test, []):
        if not (ROOT / path).exists():
            return f"no {path} in this copy"
    return ""


# ---------------------------------------------------------------- checks ----
def unmuted():
    """Test files that launch Chromium without --mute-audio."""
    bad = []
    for f in sorted(ROOT.glob("bench/*.py")) + sorted(ROOT.glob("tools/test_*.py")):
        text = f.read_text(encoding="utf-8", errors="replace")
        for m in re.finditer(r"chromium\.launch\(", text):
            depth, i = 1, m.end()
            while depth and i < len(text):
                depth += {"(": 1, ")": -1}.get(text[i], 0)
                i += 1
            if "--mute-audio" not in text[m.start():i]:
                bad.append(f"{f.relative_to(ROOT).as_posix()}:{text.count(chr(10), 0, m.start()) + 1}")
    return bad


def unclassified():
    known = set(FAST) | {t for t, _, _ in BROWSER} | {t for t, _, _ in TWO_TABLES} | set(EXCLUDED)
    files = [f.relative_to(ROOT).as_posix() for f in sorted(ROOT.glob("bench/*.py")) + sorted(ROOT.glob("tools/test_*.py"))]
    return [f for f in files if f not in known]


def verdict(code, out):
    if code != 0 or re.search(r"^RESULT:?\s+FAIL", out, re.M):
        return False
    if not re.search(r"^RESULT", out, re.M) and re.search(r"^FAIL\b", out, re.M):
        return False
    return True


# ---------------------------------------------------------------- tables ----
def free_port(taken=()):
    for port in PORTS:
        if port in taken:
            continue
        with socket.socket() as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
    raise SystemExit("no free port in 8460-8469")


def kill(proc):
    """Stop a process and its whole tree, by its PID."""
    if proc.poll() is None:
        if os.name == "nt":
            subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], capture_output=True)
        else:
            proc.kill()
    try:
        proc.wait(timeout=15)
    except subprocess.TimeoutExpired:
        pass


def start_table(port, env_extra=None, script=None, log=None):
    """A scripted test table as tools/test_server.sh makes it, on this port. Returns the process once /api/health answers."""
    CHARS.mkdir(parents=True, exist_ok=True)
    # The pieces a test added as the table's own (tools/test_music_e2e.py: a file, a YouTube link) do not outlive it: left over,
    # the next table would play them (a YouTube bed has no file: bench/audio_test.py cannot check it).
    (ROOT / "runtime" / "test" / "musiques_perso.json").unlink(missing_ok=True)
    shutil.rmtree(ROOT / "runtime" / "test" / "musique_perso", ignore_errors=True)
    env = {**os.environ, "DND_EDIT": "free", "DND_PORT": str(port), "DND_CHARS": "runtime/test/characters",
           "DND_TABLES_DIR": "runtime/test/tables", "DND_VOICE_NOTES": "runtime/test/voix_avis.json",
           "DND_MUSIC_NOTES": "runtime/test/musiques_avis.json",          # the house's music is read from audio/music, as tools/test_server.sh does;
           "DND_MUSIC_OWN_DIR": "runtime/test/musique_perso",          # the table's own files go here, never into the family's data/musique_perso
           "DND_TTS": "off", "DND_LIGHTS": "off", "DND_ART": "off", "DND_ENGINE": "script", "PYTHONIOENCODING": "utf-8"}
    env.pop("DND_SCRIPT", None)
    env.update(env_extra or {})
    env["DND_TTS"], env["DND_LIGHTS"] = "off", "off"          # never a voice nor the room's lamp in a test run
    if script:
        env["DND_SCRIPT"] = script
    out = open(log, "w", encoding="utf-8") if log else subprocess.DEVNULL
    proc = subprocess.Popen([PY, "-m", "server.app"], cwd=ROOT, env=env, stdout=out, stderr=subprocess.STDOUT)
    ctx = ssl.create_default_context()
    ctx.check_hostname, ctx.verify_mode = False, ssl.CERT_NONE
    for _ in range(90):
        if proc.poll() is not None:
            break
        try:
            urllib.request.urlopen(f"https://localhost:{port}/api/health", context=ctx, timeout=2)
            return proc
        except Exception:
            time.sleep(1)
    kill(proc)
    raise RuntimeError(f"the test table did not start on {port} (see {log})")


# ---------------------------------------------------------------- running ----
def run_one(test, args, env=None, timeout=400):
    """Run one test file; its output goes to a file (a pipe held by a leftover browser would never close), and a test past
    its time is stopped with its whole tree, by PID."""
    t0 = time.time()
    with tempfile.TemporaryFile() as sink:
        p = subprocess.Popen([PY, test, *args], cwd=ROOT, env={**os.environ, "PYTHONIOENCODING": "utf-8", **(env or {})},
                             stdout=sink, stderr=subprocess.STDOUT)
        try:
            code = p.wait(timeout=timeout)
            late = ""
        except subprocess.TimeoutExpired:
            kill(p)
            code, late = -1, f"\nTIMEOUT after {timeout} s"
        sink.seek(0)
        out = sink.read().decode("utf-8", "replace").replace("\r\n", "\n") + late
    return verdict(code, out), time.time() - t0, out


def show(kind, test, ok, secs, out, quiet):
    print(f"{'PASS' if ok else 'FAIL'}  {kind:<7} {test:<42} {secs:6.1f} s", flush=True)
    if not ok and not quiet:
        lines = [ln for ln in out.splitlines() if ln.strip()]
        fails = [ln for ln in lines if ln.startswith(("FAIL", "RESULT", "Traceback", "TIMEOUT")) or "Error" in ln]
        for ln in (fails or lines)[-12:]:
            print("        " + ln[:240], flush=True)


def snapshot_chars():
    """What runtime/test/characters holds before the run: given back at the end."""
    CHARS.mkdir(parents=True, exist_ok=True)
    return {p.name: p.read_bytes() for p in CHARS.glob("*.json")}


def restore_chars(saved):
    for p in CHARS.glob("*.json"):
        if p.name not in saved:
            p.unlink()
    for name, data in saved.items():
        (CHARS / name).write_bytes(data)


def seat_chars(files):
    """The test table's sheets before a test: exactly these files (a test may then write its own)."""
    restore_chars({Path(f).name: (ROOT / f).read_bytes() for f in files if (ROOT / f).exists()})


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--fast", action="store_true")
    mode.add_argument("--browser", action="store_true")
    mode.add_argument("--all", action="store_true")
    ap.add_argument("--two-tables", action="store_true")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--quiet", action="store_true", help="no failure details")
    ap.add_argument("pattern", nargs="*")
    a = ap.parse_args()
    fast = a.fast or a.all or not a.browser
    browser = a.browser or a.all
    pick = lambda t: not a.pattern or any(p in t for p in a.pattern)          # noqa: E731

    missing = unclassified()
    if a.list:
        print(f"FAST {len(FAST)}, BROWSER {len(BROWSER)} (+{len(TWO_TABLES)} with two tables), EXCLUDED {len(EXCLUDED)}")
        for t in FAST:
            print("FAST     ", t)
        for t, _, tb in BROWSER:
            print("BROWSER  ", t, tb or "")
        for t, _, envs in TWO_TABLES:
            print("TWO      ", t)
        for t, why in EXCLUDED.items():
            print("EXCLUDED ", t, "-", why)
        for t in missing:
            print("UNKNOWN  ", t)
        return 0
    loud = unmuted()
    if loud:
        print("REFUSED: these tests launch Chromium without --mute-audio (no sound may leave the PC during a run):")
        for x in loud:
            print("   ", x)
        return 1
    if missing:
        print("note: not classified in tools/run_tests.py (not run):", ", ".join(missing))

    hal = shutil.which("hal-run") or shutil.which("hal-run.cmd")
    if browser and hal and not os.environ.get("DND_TESTS_CONTAINED"):
        # The whole run inside hal-run --heavy: it waits for the machine's heavy queue, and nothing it starts outlives it.
        return subprocess.call([hal, "--heavy", "--label", "dnd-tests", "--", PY, str(Path(__file__).resolve()), *sys.argv[1:]],
                               env={**os.environ, "DND_TESTS_CONTAINED": "1"})

    results = []          # (kind, test, ok)
    t_all = time.time()
    if fast:
        for test, args in FAST.items():
            if not pick(test):
                continue
            why = needs_private(test)
            if why:
                print(f"SKIP  fast    {test:<42} {why}", flush=True)
                continue
            ok, secs, out = run_one(test, args, timeout=300)
            show("fast", test, ok, secs, out, a.quiet)
            results.append(("fast", test, ok))
    if browser:
        logs = ROOT / "runtime" / "test" / "run_tests"
        logs.mkdir(parents=True, exist_ok=True)
        saved = snapshot_chars()
        todo = [x for x in BROWSER if pick(x[0]) and (ROOT / x[0]).exists()]          # the public copy has none of them
        i = 0
        while i < len(todo):
            group = todo[i][2].get("group")
            batch = [todo[i]]
            while group and i + len(batch) < len(todo) and todo[i + len(batch)][2].get("group") == group:
                batch.append(todo[i + len(batch)])
            i += len(batch)
            table = batch[0][2]
            seat_chars(table.get("chars", TRIAL))
            port, proc = free_port(), None
            try:
                proc = start_table(port, table.get("env"), table.get("script", DEFAULT_SCRIPT), logs / f"table_{Path(batch[0][0]).stem}.log")
                for test, args, opts in batch:
                    ok, secs, out = run_one(test, args, {**(table.get("env") or {}), "DND_TEST_PORT": str(port)}, opts.get("timeout", 400))
                    (logs / f"{Path(test).stem}.out").write_text(out, encoding="utf-8")
                    show("browser", test, ok, secs, out, a.quiet)
                    results.append(("browser", test, ok))
            except RuntimeError as e:
                for test, _, _ in batch:
                    show("browser", test, False, 0, str(e), a.quiet)
                    results.append(("browser", test, False))
            finally:
                if proc:
                    kill(proc)
        if a.two_tables:
            for test, args, envs in TWO_TABLES:
                if not pick(test):
                    continue
                seat_chars(TRIAL)
                procs, ports = [], []
                try:
                    for n, env in enumerate(envs):
                        ports.append(free_port(ports))
                        procs.append(start_table(ports[-1], env, None, logs / f"table_{Path(test).stem}_{n}.log"))
                    extra = {"DND_TEST_PORT": str(ports[0])} | ({"DND_TEST_PORT2": str(ports[1])} if len(ports) > 1 else {})
                    ok, secs, out = run_one(test, args, extra)
                    (logs / f"{Path(test).stem}.out").write_text(out, encoding="utf-8")
                except RuntimeError as e:
                    ok, secs, out = False, 0, str(e)
                finally:
                    for p in procs:
                        kill(p)
                show("browser", test, ok, secs, out, a.quiet)
                results.append(("browser", test, ok))
        restore_chars(saved)

    print()
    for kind in ("fast", "browser"):
        mine = [r for r in results if r[0] == kind]
        if mine:
            print(f"{kind:<8} {sum(r[2] for r in mine)}/{len(mine)} passed")
    failed = [r[1] for r in results if not r[2]]
    print(f"TOTAL    {len(results) - len(failed)}/{len(results)} passed in {time.time() - t_all:.0f} s"
          + (f"; failed: {', '.join(failed)}" if failed else ""))
    print(f"RESULT {'FAIL' if failed else 'PASS'}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

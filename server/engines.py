"""Where the GM's words come from: one engine per way of reaching a language model.

The GM (server/brain.py) knows nothing of the model behind it. It hands an engine the GM's instructions once, then one
table message per turn, and reads back the text as it is written, then the cost of the turn. To add a model or a vendor,
write a class with the five members of `ClaudeCli` below and name it in ENGINES.

  claude-cli   the headless Claude Code program, on the subscription of whoever is logged in on this PC: the family table.
               A subscription cannot back a product handed to other people; a public version needs a pay-per-use engine.
  anthropic-api  pay-per-use calls to the Messages API (key DND_ANTHROPIC_API_KEY in .credentials).
  script       no model at all: replays lines given in advance. For tests of everything that sits after the model.
"""
import asyncio
import json
import os
import shutil
from pathlib import Path
from typing import AsyncIterator

ROOT = Path(__file__).resolve().parent.parent
BRAIN_CWD = ROOT / "runtime" / "brain_cwd"  # neutral directory: no project CLAUDE.md, no hooks


class ClaudeCli:
    """One persistent headless Claude Code session, streamed. It keeps the conversation itself, and caches the instructions."""
    name = "claude-cli"

    def __init__(self, model: str, extra: list[str] | None = None, env: dict[str, str] | None = None):
        self.model, self.extra, self.env = model, list(extra or []), dict(env or {})
        self.proc: asyncio.subprocess.Process | None = None

    @staticmethod
    def _env() -> dict[str, str]:
        # Drop API keys so the session bills the subscription, never an API account.
        return {k: v for k, v in os.environ.items() if not k.startswith(("ANTHROPIC_", "CLAUDE"))}

    async def start(self, system_prompt: str) -> None:
        BRAIN_CWD.mkdir(parents=True, exist_ok=True)
        prompt_file = BRAIN_CWD / "system_prompt.md"
        prompt_file.write_text(system_prompt, encoding="utf-8")
        exe = shutil.which("claude") or ("claude.cmd" if os.name == "nt" else "claude")          # the npm install is claude.cmd on Windows, the native installer claude.exe
        self.proc = await asyncio.create_subprocess_exec(
            exe, "-p", "--model", self.model,
            "--input-format", "stream-json", "--output-format", "stream-json",
            "--include-partial-messages", "--verbose",
            "--system-prompt-file", str(prompt_file),
            "--tools", "", "--strict-mcp-config", "--setting-sources", "",
            "--no-session-persistence", *self.extra,
            cwd=BRAIN_CWD, env={**self._env(), **self.env},
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL, limit=2**24,
        )

    @property
    def alive(self) -> bool:
        return self.proc is not None and self.proc.returncode is None

    async def stop(self) -> None:
        if self.alive:
            try:
                self.proc.stdin.close()
                await asyncio.wait_for(self.proc.wait(), 5)
            except Exception:
                self.proc.kill()
        self.proc = None

    async def reply(self, message: str) -> AsyncIterator[tuple[str, object]]:
        """One table message in; ("text", piece) as it is written, then ("end", {cost_usd, usage, error}). ("dead", None) if the session is gone."""
        payload = {"type": "user", "message": {"role": "user", "content": message}}
        self.proc.stdin.write((json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8"))
        await self.proc.stdin.drain()
        while True:
            raw = await self.proc.stdout.readline()
            if not raw:
                yield "dead", None
                return
            try:
                ev = json.loads(raw)
            except ValueError:
                continue
            if ev.get("type") == "stream_event":
                delta = ev["event"].get("delta", {})
                if delta.get("type") == "text_delta":
                    yield "text", delta["text"]
            elif ev.get("type") == "result":
                # cost is what the session so far would cost at API prices; on the subscription nothing is billed
                yield "end", {"cost_usd": ev.get("total_cost_usd"), "usage": ev.get("usage"),
                              "error": str(ev.get("result"))[:300] if ev.get("is_error") else None}
                return

    @classmethod
    async def ask(cls, system_prompt: str, message: str, model: str, timeout: float) -> str:
        """One question, one answer, outside the game session."""
        BRAIN_CWD.mkdir(parents=True, exist_ok=True)
        prompt_file = BRAIN_CWD / "ask_prompt.md"
        prompt_file.write_text(system_prompt, encoding="utf-8")
        exe = shutil.which("claude") or ("claude.cmd" if os.name == "nt" else "claude")          # the npm install is claude.cmd on Windows, the native installer claude.exe
        proc = await asyncio.create_subprocess_exec(
            exe, "-p", "--model", model, "--output-format", "json", "--system-prompt-file", str(prompt_file),
            "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence",
            cwd=BRAIN_CWD, env=cls._env(), stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        try:
            out, _ = await asyncio.wait_for(proc.communicate(message.encode("utf-8")), timeout)
        except asyncio.TimeoutError:
            proc.kill()
            return ""
        try:
            return str(json.loads(out).get("result") or "")
        except ValueError:
            return ""


class Script:
    """No model: each turn replays the next reply of `lines` (class attribute, set by a test), cut in small pieces as a model would send it."""
    name = "script"
    lines: list[str] = []
    heard: list[str] = []

    def __init__(self, model: str, extra: list[str] | None = None, env: dict[str, str] | None = None):
        self.model, self.on, self.prompt = model, False, ""

    async def start(self, system_prompt: str) -> None:
        self.on, self.prompt = True, system_prompt
        if os.environ.get("DND_SCRIPT"):          # a test server plays a written game: the replies of that file, in order, a line of "---" between two
            Script.lines = [part.strip() for part in Path(os.environ["DND_SCRIPT"]).read_text(encoding="utf-8").split("\n---\n") if part.strip()]

    @property
    def alive(self) -> bool:
        return self.on

    async def stop(self) -> None:
        self.on = False

    async def reply(self, message: str) -> AsyncIterator[tuple[str, object]]:
        Script.heard.append(message)
        text = Script.lines.pop(0) if Script.lines else "[MJ] Rien ne se passe."
        for i in range(0, len(text), 7):
            yield "text", text[i:i + 7]
        yield "end", {"cost_usd": 0.0, "usage": {}, "error": None}

    @classmethod
    async def ask(cls, system_prompt: str, message: str, model: str, timeout: float) -> str:
        cls.heard.append(message)
        return cls.lines.pop(0) if cls.lines else ""


def _secret(name: str) -> str:
    """A value of this repo's .credentials (never committed, never printed)."""
    path = ROOT / ".credentials"
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            if line.startswith(name + "="):
                return line.split("=", 1)[1].strip()
    return ""


class AnthropicApi:
    """Pay-per-use calls to the Messages API with the Anthropic SDK: what a public version must use.

    The API keeps nothing between calls: this engine holds the conversation and sends it whole each turn. The GM's
    instructions carry a cache marker and the growing conversation is cached automatically, both for an hour, so a
    turn pays full price only for what is new.
    """
    name = "anthropic-api"
    MODELS = {"opus": "claude-opus-5-5", "sonnet": "claude-sonnet-5-5", "haiku": "claude-haiku-5-5"}
    # Dollars per million tokens (input, output, cache read), first-party API, as listed on 2026-11-03. Cache writes: 1.25 x input (5 min), 2 x input (1 h).
    PRICES = {"claude-opus-5-5": (4.0, 20.0, 0.20), "claude-sonnet-5-5": (2.0, 10.0, 0.10), "claude-haiku-5-5": (0.10, 0.50, 0.01)}
    FALLBACK = ("claude-opus-5-5", "claude-sonnet-5-5")          # models whose safety refusals the API can hand to another model

    def __init__(self, model: str, extra: list[str] | None = None, env: dict[str, str] | None = None):
        self.model = self.MODELS.get(model, model)
        extra = list(extra or [])
        self.effort = extra[extra.index("--effort") + 1] if "--effort" in extra[:-1] else None
        self.client, self.system, self.messages, self.cost = None, "", [], 0.0

    @staticmethod
    def _client():
        import anthropic
        key = _secret("DND_ANTHROPIC_API_KEY")
        if not key:
            raise RuntimeError("moteur anthropic-api : la ligne DND_ANTHROPIC_API_KEY= du fichier .credentials est vide")
        return anthropic.AsyncAnthropic(api_key=key)

    async def start(self, system_prompt: str) -> None:
        self.client, self.system, self.messages, self.cost = self._client(), system_prompt, [], 0.0

    @property
    def alive(self) -> bool:
        return self.client is not None

    async def stop(self) -> None:
        if self.client is not None:
            await self.client.close()
        self.client = None

    def _price(self, usage) -> float | None:
        price = self.PRICES.get(self.model)
        if not price or usage is None:
            return None
        base, out, read = price
        made = getattr(usage, "cache_creation", None)
        hour = getattr(made, "ephemeral_1h_input_tokens", None) if made is not None else None
        written = usage.cache_creation_input_tokens or 0
        hour = written if hour is None else hour
        return ((usage.input_tokens or 0) * base + hour * base * 2 + (written - hour) * base * 1.25
                + (usage.cache_read_input_tokens or 0) * read + (usage.output_tokens or 0) * out) / 1e6

    def _request(self) -> dict:
        req = {"model": self.model, "max_tokens": 16000, "messages": self.messages, "cache_control": {"type": "ephemeral", "ttl": "1h"},
               "system": [{"type": "text", "text": self.system, "cache_control": {"type": "ephemeral", "ttl": "1h"}}]}
        if self.effort:
            req["output_config"] = {"effort": self.effort}
        return req

    def _stream(self, req: dict):
        if self.model in self.FALLBACK:          # a safety refusal is retried by the API on another model, inside the same call
            return self.client.beta.messages.stream(**req, betas=["server-side-fallback-2026-07-01"], fallbacks="default")
        return self.client.messages.stream(**req)

    async def reply(self, message: str) -> AsyncIterator[tuple[str, object]]:
        import anthropic
        self.messages.append({"role": "user", "content": message})
        error, usage = None, None
        try:
            async with self._stream(self._request()) as stream:
                async for text in stream.text_stream:
                    yield "text", text
                final = await stream.get_final_message()
            usage = final.usage
            self.messages.append({"role": "assistant", "content": final.content})          # whole blocks, thinking included: the next call needs them unchanged
            if final.stop_reason == "refusal":
                error = "Le modèle a refusé de répondre à ce tour."
            elif final.stop_reason == "max_tokens":
                error = "La réponse du MJ a été coupée (trop longue)."
        except anthropic.AuthenticationError:
            error = "Clé Anthropic refusée : vérifiez DND_ANTHROPIC_API_KEY dans .credentials."
        except anthropic.RateLimitError:
            error = "Trop de demandes au modèle : réessayez dans un instant."
        except anthropic.APIStatusError as e:
            error = f"Erreur du service du modèle ({e.status_code}) : {str(e.message)[:200]}"
        except anthropic.APIConnectionError:
            error = "Pas de connexion au service du modèle."
        if usage is None and self.messages and self.messages[-1]["role"] == "user":
            self.messages.pop()                  # the turn did not happen: the conversation stays as it was
        turn = self._price(usage)
        if turn is not None:
            self.cost += turn
        yield "end", {"cost_usd": self.cost if usage is not None and turn is not None else None, "error": error,
                      "usage": usage.model_dump() if usage is not None else None}

    @classmethod
    async def ask(cls, system_prompt: str, message: str, model: str, timeout: float) -> str:
        import anthropic
        client = cls._client()
        try:
            got = await asyncio.wait_for(client.messages.create(model=cls.MODELS.get(model, model), max_tokens=16000, system=system_prompt,
                                                                messages=[{"role": "user", "content": message}]), timeout)
            return "" if got.stop_reason == "refusal" else "".join(b.text for b in got.content if b.type == "text")
        except (asyncio.TimeoutError, anthropic.APIError):
            return ""
        finally:
            await client.close()


ENGINES = {e.name: e for e in (ClaudeCli, Script, AnthropicApi)}
DEFAULT = "claude-cli"


def named(engine: str | None = None):
    """The engine class a table uses: DND_ENGINE, else the name given (data/config.json "engine", or the older "moteur"), else the subscription."""
    name = os.environ.get("DND_ENGINE") or engine or DEFAULT
    if name not in ENGINES:
        raise ValueError(f"moteur inconnu : {name!r}. Moteurs connus : {', '.join(ENGINES)}")
    return ENGINES[name]

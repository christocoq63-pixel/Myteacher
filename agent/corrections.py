"""Corrections écrites pendant le cours.

À chaque phrase de l'élève, un petit appel Claude Haiku, lancé EN PARALLÈLE de
la conversation (il ne retarde jamais la voix du prof), repère au plus deux
vraies erreurs. Elles sont :
  - envoyées à l'appli (sujet LiveKit « prof.corrections ») pour s'afficher
    sous le prof pendant le cours ;
  - enregistrées dans Supabase (table user_errors) pour les exercices ciblés.
"""

from __future__ import annotations

import json
import logging
import re

import aiohttp
from anthropic import AsyncAnthropic

from accounts import _supabase
from config import LANGUAGES, NATIVE_LANGUAGES, SessionConfig, env

log = logging.getLogger("prof.corrections")

# Haiku 5.5 : 10× moins cher que Haiku 4.5, largement suffisant pour repérer des fautes.
MODEL = "claude-haiku-5-5"
PRICE_IN, PRICE_OUT = 0.10, 0.50  # $ par million de jetons
CATEGORIES = (
    "grammar", "conjugation", "tense", "agreement", "word_order",
    "preposition", "article", "vocabulary", "pronunciation", "other",
)

_SYSTEM = """You check what a language learner just said out loud during a spoken lesson.
The learner is studying {lang} (level: {level}); their native language is {native}.
The variety they are learning is {variety}.
The text is an automatic speech transcription: ignore punctuation, capitalisation,
filler words, hesitations, repetitions and anything that is probably a transcription glitch.
Ignore sentences that are not in {lang}.

Report only REAL mistakes a teacher would point out (at most 2, the most useful first):
wrong conjugation, tense, gender/number agreement, word order, preposition, article,
wrong or invented word, calque from the native language. Do not report style choices
or things that are acceptable in casual speech. Judge only the language form of what
the learner said, never its content or whether it answers the teacher's question.
A word or phrasing typical of another variety of {lang} is not a mistake; report it only
when the {lang} variety above clearly uses a different common word (category "vocabulary",
correction = the word of that variety, explanation saying which variety uses which word).
If everything is fine, return [].

Answer with JSON only, no prose: a list of objects
{{"original": the learner's wrong words (short excerpt),
  "correction": the corrected excerpt,
  "explanation": one short sentence in {native} explaining the rule,
  "category": one of {categories}}}"""


class Corrector:
    def __init__(self, cfg: SessionConfig) -> None:
        self._cfg = cfg
        key = env("ANTHROPIC_API_KEY")
        # Le créole est transcrit comme du français : les corrections n'auraient pas de sens.
        self.enabled = bool(key) and cfg.lang != "mfe"
        self._client = AsyncAnthropic(api_key=key) if self.enabled else None
        self._system = _SYSTEM.format(
            lang=LANGUAGES[cfg.lang]["name"],
            variety=cfg.accent_info["prompt"].split(" (")[0],
            level=cfg.level,
            native=NATIVE_LANGUAGES.get(cfg.native, "French"),
            categories=", ".join(CATEGORIES),
        )
        self.tokens_in = 0
        self.tokens_out = 0

    async def check(self, learner_text: str, teacher_before: str | None) -> list[dict]:
        if not self._client or len(learner_text.split()) < 2:
            return []
        context = f"Teacher said: {teacher_before[:400]}\n" if teacher_before else ""
        try:
            msg = await self._client.messages.create(
                model=MODEL,
                max_tokens=2000,
                output_config={"effort": "low"},
                system=self._system,
                messages=[{"role": "user", "content": f"{context}Learner said: {learner_text[:600]}"}],
            )
        except Exception:
            log.warning("vérification impossible", exc_info=True)
            return []
        self.tokens_in += msg.usage.input_tokens
        self.tokens_out += msg.usage.output_tokens
        text = "".join(b.text for b in msg.content if b.type == "text")
        return _parse(text)


def _parse(text: str) -> list[dict]:
    match = re.search(r"\[.*\]", text, re.S)
    if not match:
        return []
    try:
        items = json.loads(match.group(0))
    except ValueError:
        return []
    out = []
    for it in items[:2] if isinstance(items, list) else []:
        if not isinstance(it, dict):
            continue
        original = str(it.get("original", "")).strip()[:500]
        correction = str(it.get("correction", "")).strip()[:500]
        if not original or not correction or original.lower() == correction.lower():
            continue
        category = it.get("category") if it.get("category") in CATEGORIES else "other"
        out.append({
            "original": original,
            "correction": correction,
            "explanation": str(it.get("explanation", "")).strip()[:1000],
            "category": category,
        })
    return out


async def record_errors(user_id: str, lang: str, room: str, errors: list[dict]) -> None:
    sb = _supabase()
    if not sb or not errors:
        return
    url, key = sb
    rows = [{"user_id": user_id, "lang": lang, "room": room, **e} for e in errors]
    headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json", "Prefer": "return=minimal"}
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=10)) as http:
            async with http.post(f"{url}/rest/v1/user_errors", json=rows, headers=headers) as res:
                if res.status >= 300:
                    log.error("Erreurs non enregistrées (HTTP %s) : %s", res.status, (await res.text())[:300])
    except Exception:
        log.exception("Erreurs non enregistrées (Supabase injoignable)")

"""Configuration du prototype : langues, voix, fournisseurs et grille de prix.

Tout ce qui varie d'un test à l'autre (cerveau, voix, avatar) est choisi par
l'appli au moment de la connexion et transmis à l'agent dans les métadonnées
du job (JSON). Ce fichier définit les valeurs possibles.
"""

from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass, field
from pathlib import Path

# ─── Catalogue des profs et des accents (partagé avec l'appli) ───────────────
CATALOG = json.loads((Path(__file__).resolve().parent.parent / "shared" / "teachers.json").read_text(encoding="utf-8"))
TEACHERS: dict[str, dict] = {t["id"]: t for t in CATALOG["teachers"]}
ACCENTS: dict[str, dict[str, dict]] = {
    lang: {a["id"]: a for a in accents} for lang, accents in CATALOG["accents"].items()
}
DEFAULT_TEACHER = CATALOG["teachers"][0]["id"]

# ─── Langues enseignées ──────────────────────────────────────────────────────
# stt   : code langue pour Deepgram ("multi" = l'élève peut mélanger avec sa
#         langue maternelle ; le créole n'existe pas → on transcrit en français)
# eleven: code langue passé à ElevenLabs (le créole est lu avec une voix FR,
#         comme dans l'appli actuelle — à améliorer plus tard)
# Les voix (par prof et par accent) sont dans le catalogue partagé
# shared/teachers.json, lu aussi par l'appli.
LANGUAGES: dict[str, dict[str, str]] = {
    "en": {"name": "English", "stt": "multi", "eleven": "en"},
    "es": {"name": "Spanish", "stt": "multi", "eleven": "es"},
    "de": {"name": "German", "stt": "multi", "eleven": "de"},
    "it": {"name": "Italian", "stt": "multi", "eleven": "it"},
    "pt": {"name": "Portuguese", "stt": "multi", "eleven": "pt"},
    "fr": {"name": "French", "stt": "multi", "eleven": "fr"},
    "ar": {"name": "Arabic", "stt": "ar", "eleven": "ar"},
    "mfe": {"name": "Mauritian Creole (Kreol Morisien)", "stt": "fr", "eleven": "fr"},
}

NATIVE_LANGUAGES = {"fr": "French", "en": "English", "es": "Spanish", "pt": "Portuguese", "de": "German"}

LEVELS = ("beginner", "intermediate", "advanced")

# Vitesse de la voix du prof (1 = normale). Modifiable aussi pendant le cours.
SPEEDS = (0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.4, 1.5)


def parse_speed(value) -> float | None:
    """Vitesse autorisée la plus proche de la valeur reçue, ou None si invalide."""
    try:
        v = float(value)
    except (TypeError, ValueError):
        return None
    if not SPEEDS[0] - 0.05 <= v <= SPEEDS[-1] + 0.05:
        return None
    return min(SPEEDS, key=lambda s: abs(s - v))

# Silence (s) au-delà duquel on considère que l'élève a fini sa phrase.
# Un débutant cherche ses mots : on l'attend plus longtemps.
MAX_ENDPOINTING_DELAY = {"beginner": 2.0, "intermediate": 1.6, "advanced": 1.3}

# ─── Cerveaux (LLM) disponibles ──────────────────────────────────────────────
LLMS = {
    "claude-haiku": {"provider": "anthropic", "model": "claude-haiku-4-5"},
    "mistral-small": {"provider": "mistral", "model": "mistral-small-latest"},
    "mistral-medium": {"provider": "mistral", "model": "mistral-medium-latest"},
}

TTS_PROVIDERS = ("azure", "elevenlabs", "deepgram")
AVATARS = ("local", "portrait", "simli")  # local (3D) et portrait (vignette) : dessinés sur l'appareil (0 € / min)

# ─── Grille de prix (USD) — ORDRES DE GRANDEUR À VÉRIFIER ────────────────────
# Sert uniquement à estimer le coût d'une session pendant le prototype.
# Mettez ces valeurs à jour avec vos tarifs réels.
PRICES = {
    "llm": {  # $ par million de tokens
        "claude-haiku-4-5": {"in": 1.00, "cached_in": 0.10, "cache_write": 1.25, "out": 5.00},
        "mistral-small-latest": {"in": 0.10, "cached_in": 0.10, "cache_write": 0.10, "out": 0.30},
        "mistral-medium-latest": {"in": 0.40, "cached_in": 0.40, "cache_write": 0.40, "out": 2.00},
    },
    "stt_per_min": {"deepgram": 0.0077},
    "tts_per_char": {"azure": 15.0 / 1_000_000, "elevenlabs": 0.10 / 1000, "deepgram": 0.030 / 1000},
    "avatar_per_min": {"local": 0.0, "portrait": 0.0, "simli": 0.01},
    "livekit_per_min": 0.01,  # minute d'agent + bande passante, estimation
}


# Mises en situation (même fichier que l'appli).
SCENARIOS: dict[str, dict] = {
    s["id"]: s
    for s in json.loads((Path(__file__).resolve().parent.parent / "shared" / "scenarios.json").read_text(encoding="utf-8"))["scenarios"]
}

_UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")


@dataclass
class SessionConfig:
    lang: str = "en"
    level: str = "beginner"
    native: str = "fr"
    llm: str = "claude-haiku"
    tts: str = "azure"
    avatar: str = "local"
    teacher: str = DEFAULT_TEACHER
    accent: str = ""  # vide → premier accent de la langue
    speed: float = 1.0  # vitesse de la voix du prof
    scenario: str = ""  # vide → conversation libre ; sinon id de shared/scenarios.json
    interview: bool = False  # entretien de niveau (7 min) au lieu d'un cours
    timezone: str = ""  # fuseau horaire du navigateur, pour les rendez-vous
    reading_title: str = ""  # texte lu dans « Lecture » dont l'élève veut discuter
    reading_text: str = ""
    # Chargés au début du cours (jamais envoyés par l'appli) :
    memory: dict | None = None  # carnet du prof sur cet élève (table teacher_memory)
    schedule: dict | None = None  # planning et prochain rendez-vous (voir schedule.py)
    visits: list = field(default_factory=list)  # dernières séances avec ce prof, la plus récente d'abord
    memory_failed: bool = False  # carnet illisible au début du cours : il existe peut-être, ne pas l'écraser
    activity: dict = field(default_factory=dict)  # textes lus et exercices (voir memory.load_context)
    skills: list = field(default_factory=list)  # consignes de l'administrateur (table teacher_skills)
    # Posés par le serveur de jetons (jamais par le client) :
    user_id: str | None = None  # élève Supabase
    metrics: bool = False  # administrateur : envoyer les mesures et les coûts à l'appli
    max_seconds: int = 0  # durée max du cours (minutes restantes) ; 0 = pas de limite

    @property
    def teacher_info(self) -> dict:
        return TEACHERS[self.teacher]

    @property
    def teacher_name(self) -> str:
        return self.teacher_info["name"]

    @property
    def accent_info(self) -> dict:
        return ACCENTS[self.lang][self.accent]

    @property
    def scenario_info(self) -> dict | None:
        return SCENARIOS.get(self.scenario)

    def voice(self) -> dict:
        """Voix du prof pour cet accent : {"aura": ..., "azure": ...} (aura optionnelle)."""
        t = self.teacher_info
        voices = self.accent_info["voices"][t["gender"]]
        return voices[t["slot"] % len(voices)]

    @classmethod
    def from_metadata(cls, raw: str | None) -> "SessionConfig":
        """Lit la config envoyée par l'appli ; toute valeur inconnue → défaut."""
        data: dict = {}
        if raw:
            try:
                data = json.loads(raw)
            except json.JSONDecodeError:
                data = {}
        cfg = cls()
        if data.get("lang") in LANGUAGES:
            cfg.lang = data["lang"]
        if data.get("level") in LEVELS:
            cfg.level = data["level"]
        if data.get("native") in NATIVE_LANGUAGES:
            cfg.native = data["native"]
        if data.get("llm") in LLMS:
            cfg.llm = data["llm"]
        if data.get("tts") in TTS_PROVIDERS:
            cfg.tts = data["tts"]
        if data.get("avatar") in AVATARS:
            cfg.avatar = data["avatar"]
        if data.get("teacher") in TEACHERS:
            cfg.teacher = data["teacher"]
        speed = parse_speed(data.get("speed"))
        if speed is not None:
            cfg.speed = speed
        if data.get("scenario") in SCENARIOS:
            cfg.scenario = data["scenario"]
        cfg.interview = data.get("interview") is True
        tz = data.get("timezone")
        if isinstance(tz, str) and re.fullmatch(r"[A-Za-z0-9_+/-]{1,60}", tz):
            cfg.timezone = tz
        reading = data.get("reading")
        if isinstance(reading, dict):
            title, text = reading.get("title"), reading.get("text")
            if isinstance(title, str) and isinstance(text, str) and title.strip() and text.strip():
                cfg.reading_title = title.strip()[:150]
                cfg.reading_text = text.strip()[:2400]
        uid = data.get("user_id")
        if isinstance(uid, str) and _UUID.fullmatch(uid):
            cfg.user_id = uid
        cfg.metrics = data.get("metrics") is True
        secs = data.get("max_seconds")
        if isinstance(secs, int) and 0 < secs <= 4 * 3600:
            cfg.max_seconds = secs
        accents = ACCENTS[cfg.lang]
        cfg.accent = data["accent"] if data.get("accent") in accents else next(iter(accents))
        return cfg


def env(name: str) -> str | None:
    value = os.getenv(name)
    return value.strip() if value and value.strip() else None

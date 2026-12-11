"""Configuration du prototype : langues, voix, fournisseurs et grille de prix.

Tout ce qui varie d'un test à l'autre (cerveau, voix, avatar) est choisi par
l'appli au moment de la connexion et transmis à l'agent dans les métadonnées
du job (JSON). Ce fichier définit les valeurs possibles.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass

# ─── Langues enseignées ──────────────────────────────────────────────────────
# stt   : code langue pour Deepgram ("multi" = l'élève peut mélanger avec sa
#         langue maternelle ; le créole n'existe pas → on transcrit en français)
# azure : voix Azure Neural utilisée pour le prof
# eleven: code langue passé à ElevenLabs (le créole est lu avec une voix FR,
#         comme dans l'appli actuelle — à améliorer plus tard)
LANGUAGES: dict[str, dict[str, str]] = {
    "en": {"name": "English", "stt": "multi", "azure": "en-US-AvaMultilingualNeural", "eleven": "en"},
    "es": {"name": "Spanish", "stt": "multi", "azure": "es-ES-ElviraNeural", "eleven": "es"},
    "de": {"name": "German", "stt": "multi", "azure": "de-DE-KatjaNeural", "eleven": "de"},
    "it": {"name": "Italian", "stt": "multi", "azure": "it-IT-ElsaNeural", "eleven": "it"},
    "pt": {"name": "Portuguese", "stt": "multi", "azure": "pt-BR-FranciscaNeural", "eleven": "pt"},
    "fr": {"name": "French", "stt": "multi", "azure": "fr-FR-DeniseNeural", "eleven": "fr"},
    "mfe": {"name": "Mauritian Creole (Kreol Morisien)", "stt": "fr", "azure": "fr-FR-DeniseNeural", "eleven": "fr"},
}

NATIVE_LANGUAGES = {"fr": "French", "en": "English", "es": "Spanish", "pt": "Portuguese", "de": "German"}

LEVELS = ("beginner", "intermediate", "advanced")

# ─── Cerveaux (LLM) disponibles ──────────────────────────────────────────────
LLMS = {
    "claude-haiku": {"provider": "anthropic", "model": "claude-haiku-4-5"},
    "mistral-small": {"provider": "mistral", "model": "mistral-small-latest"},
    "mistral-medium": {"provider": "mistral", "model": "mistral-medium-latest"},
}

TTS_PROVIDERS = ("azure", "elevenlabs")
AVATARS = ("local", "simli")  # local = avatar dessiné sur l'appareil (0 € / min)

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
    "tts_per_char": {"azure": 15.0 / 1_000_000, "elevenlabs": 0.10 / 1000},
    "avatar_per_min": {"local": 0.0, "simli": 0.01},
    "livekit_per_min": 0.01,  # minute d'agent + bande passante, estimation
}


@dataclass
class SessionConfig:
    lang: str = "en"
    level: str = "beginner"
    native: str = "fr"
    llm: str = "claude-haiku"
    tts: str = "azure"
    avatar: str = "local"
    teacher_name: str = "Emma"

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
        name = str(data.get("teacher_name") or "").strip()
        if name and len(name) <= 30:
            cfg.teacher_name = name
        return cfg


def env(name: str) -> str | None:
    value = os.getenv(name)
    return value.strip() if value and value.strip() else None

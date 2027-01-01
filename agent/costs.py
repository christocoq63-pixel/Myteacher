"""Mesure de la latence et estimation du coût d'une session de prototype.

À chaque tour du prof, on calcule :
  latence ≈ détection de fin de parole + 1er token du LLM + 1er son de la voix
et on cumule le coût estimé (grille PRICES de config.py).
Les chiffres sont envoyés à l'appli (topic "prof.metrics") et écrits dans les logs.
"""

from __future__ import annotations

import json
import logging
import time
from collections import defaultdict
from dataclasses import dataclass, field

from livekit.agents import metrics

from config import LLMS, PRICES, SessionConfig

log = logging.getLogger("prof.costs")


@dataclass
class CostTracker:
    cfg: SessionConfig
    started_at: float = field(default_factory=time.monotonic)
    llm_in: int = 0
    llm_cached_in: int = 0
    llm_cache_write: int = 0
    llm_out: int = 0
    tts_chars: int = 0
    stt_seconds: float = 0.0
    aux_llm_usd: float = 0.0  # corrections écrites (appels Haiku en parallèle)
    turns: list[float] = field(default_factory=list)
    _parts: dict[str, dict[str, float]] = field(default_factory=lambda: defaultdict(dict))

    # ── collecte ─────────────────────────────────────────────────────────────
    def on_metrics(self, m: metrics.AgentMetrics) -> float | None:
        """Enregistre une mesure ; renvoie la latence du tour quand elle est complète."""
        if isinstance(m, metrics.LLMMetrics):
            cached = m.prompt_cached_tokens or 0
            self.llm_cached_in += cached
            self.llm_cache_write += m.cache_creation_tokens or 0
            self.llm_in += max(0, (m.prompt_tokens or 0) - cached - (m.cache_creation_tokens or 0))
            self.llm_out += m.completion_tokens or 0
            if m.speech_id and m.ttft and m.ttft > 0:
                self._parts[m.speech_id]["llm"] = m.ttft
        elif isinstance(m, metrics.TTSMetrics):
            self.tts_chars += m.characters_count or 0
            if m.speech_id and m.ttfb and m.ttfb > 0:
                self._parts[m.speech_id]["tts"] = m.ttfb
        elif isinstance(m, metrics.STTMetrics):
            self.stt_seconds += m.audio_duration or 0.0
        elif isinstance(m, metrics.EOUMetrics):
            if m.speech_id:
                self._parts[m.speech_id]["eou"] = m.end_of_utterance_delay or 0.0

        sid = getattr(m, "speech_id", None)
        parts = self._parts.get(sid) if sid else None
        if parts and {"eou", "llm", "tts"} <= parts.keys():
            latency = parts["eou"] + parts["llm"] + parts["tts"]
            self.turns.append(latency)
            del self._parts[sid]
            return latency
        return None

    # ── calcul ───────────────────────────────────────────────────────────────
    def minutes(self) -> float:
        return (time.monotonic() - self.started_at) / 60

    def cost_breakdown(self) -> dict[str, float]:
        model = LLMS[self.cfg.llm]["model"]
        p = PRICES["llm"].get(model, {"in": 0, "cached_in": 0, "cache_write": 0, "out": 0})
        mins = self.minutes()
        return {
            "llm": (self.llm_in * p["in"] + self.llm_cached_in * p["cached_in"]
                    + self.llm_cache_write * p["cache_write"] + self.llm_out * p["out"]) / 1_000_000
                   + self.aux_llm_usd,
            "stt": self.stt_seconds / 60 * PRICES["stt_per_min"]["deepgram"],
            "tts": self.tts_chars * PRICES["tts_per_char"][self.cfg.tts],
            "avatar": mins * PRICES["avatar_per_min"][self.cfg.avatar],
            "livekit": mins * PRICES["livekit_per_min"],
        }

    def snapshot(self, last_latency: float | None = None) -> dict:
        costs = self.cost_breakdown()
        total = sum(costs.values())
        mins = self.minutes()
        # Le coût par minute n'a de sens qu'après un peu de conversation.
        per_min = total / mins if mins >= 1 else None
        turns = sorted(self.turns)
        return {
            "minutes": round(mins, 2),
            "turns": len(turns),
            "last_latency_s": round(last_latency, 2) if last_latency is not None else None,
            "median_latency_s": round(turns[len(turns) // 2], 2) if turns else None,
            "cost_usd": {k: round(v, 4) for k, v in costs.items()},
            "total_usd": round(total, 4),
            "usd_per_min": round(per_min, 4) if per_min is not None else None,
            # Projection pour un élève qui utilise 30 min/jour pendant 30 jours
            "projected_month_usd": round(per_min * 900, 2) if per_min is not None else None,
            "config": {"llm": self.cfg.llm, "tts": self.cfg.tts, "avatar": self.cfg.avatar, "lang": self.cfg.lang, "accent": self.cfg.accent,
                       # L'entretien de niveau ne compte pas comme un cours avec ce prof.
                       **({"interview": True} if self.cfg.interview else {"teacher": self.cfg.teacher})},
        }

    def to_json(self, last_latency: float | None = None) -> str:
        return json.dumps(self.snapshot(last_latency))

    def log_summary(self) -> None:
        log.info("Bilan de session : %s", self.to_json())

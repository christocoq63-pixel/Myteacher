"""Enregistrement des séances dans Supabase (compteur de minutes de l'élève).

Le prof écrit avec la clé service_role (variable SUPABASE_SERVICE_ROLE_KEY,
jamais envoyée au navigateur). Sans configuration Supabase, rien n'est écrit
et la séance est seulement journalisée.
"""

from __future__ import annotations

import logging
import re
from datetime import datetime, timezone

import aiohttp

from config import env

log = logging.getLogger("prof.accounts")


def _supabase() -> tuple[str, str] | None:
    url = env("SUPABASE_URL") or env("VITE_SUPABASE_URL")
    key = env("SUPABASE_SERVICE_ROLE_KEY")
    if not (url and key):
        return None
    # Tolère une URL copiée avec /rest/v1/ à la fin.
    url = re.sub(r"/(rest|auth)/v1/?$", "", url.rstrip("/") + "/").rstrip("/")
    return url, key


async def record_lesson(
    *,
    user_id: str,
    room: str,
    started_at: datetime,
    seconds: int,
    cost_usd: float | None,
    config: dict,
) -> None:
    sb = _supabase()
    if not sb:
        log.warning("Supabase non configuré : séance de %s s non enregistrée", seconds)
        return
    url, key = sb
    row = {
        "user_id": user_id,
        "room": room,
        "started_at": started_at.isoformat(),
        "ended_at": datetime.now(timezone.utc).isoformat(),
        "seconds": max(0, int(seconds)),
        "cost_usd": round(cost_usd, 4) if cost_usd is not None else None,
        "config": config,
    }
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "Prefer": "return=minimal",
    }
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=10)) as http:
            async with http.post(f"{url}/rest/v1/lesson_sessions", json=row, headers=headers) as res:
                if res.status >= 300:
                    log.error("Séance non enregistrée (HTTP %s) : %s", res.status, (await res.text())[:300])
                else:
                    log.info("Séance enregistrée : %s s pour l'élève %s…", row["seconds"], user_id[:8])
    except Exception:
        log.exception("Séance non enregistrée (Supabase injoignable)")


async def update_lesson_cost(room: str, cost_usd: float) -> None:
    """Ajoute après coup le coût du carnet, calculé une fois la séance enregistrée."""
    sb = _supabase()
    if not sb:
        return
    url, key = sb
    headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json", "Prefer": "return=minimal"}
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=10)) as http:
            async with http.patch(
                f"{url}/rest/v1/lesson_sessions", params={"room": f"eq.{room}"}, json={"cost_usd": round(cost_usd, 4)}, headers=headers
            ) as res:
                if res.status >= 300:
                    log.warning("Coût de la séance non mis à jour (HTTP %s)", res.status)
    except Exception:
        log.warning("Coût de la séance non mis à jour", exc_info=True)

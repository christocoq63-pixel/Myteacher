"""Un seul cours à la fois, dans la limite des minutes qui restent vraiment.

Le jeton du site porte les minutes restantes au moment où il est créé. Ouvrir plusieurs
cours ensemble, ou garder des jetons d'avance, donnerait plusieurs fois ces minutes.
Le prof vérifie donc en arrivant : le cours le plus récent ferme les autres cours du même
élève, puis les minutes sont relues dans la base.
"""

from __future__ import annotations

import logging
import time

import aiohttp
from livekit import api

from accounts import _supabase
from config import SessionConfig

log = logging.getLogger("prof.guard")

MAX_LESSON_SECONDS = 3600  # comme MAX_LESSON_SECONDS dans app/server/access.ts
MIN_SECONDS = 30  # en dessous, le cours ne vaut pas la peine de commencer


def room_prefix(user_id: str) -> str:
    return f"cours-{user_id}-"  # même nom que dans app/server/token.ts


def _age(room) -> tuple[int, str]:
    return (room.creation_time_ms or room.creation_time * 1000, room.name)


async def close_others(ctx, cfg: SessionConfig) -> dict[str, int]:
    """Ferme les cours plus anciens de cet élève. Renvoie leur durée en secondes, par salle."""
    prefix, mine = room_prefix(cfg.user_id), ctx.job.room.name
    rooms = [r for r in (await ctx.api.room.list_rooms(api.ListRoomsRequest())).rooms if r.name.startswith(prefix)]
    me = next((r for r in rooms if r.name == mine), None)
    now = time.time()
    closed: dict[str, int] = {}
    for room in rooms:
        # Deux cours ouverts au même instant : seul le plus récent ferme l'autre.
        if room.name == mine or (me and _age(room) > _age(me)):
            continue
        closed[room.name] = max(0, int(now - _age(room)[0] / 1000))
        try:
            await ctx.api.room.delete_room(api.DeleteRoomRequest(room=room.name))
        except Exception:
            log.warning("Autre cours de l'élève non fermé", exc_info=True)
    if closed:
        log.info("Cours plus ancien(s) fermé(s) : %s", len(closed))
    return closed


async def seconds_left(cfg: SessionConfig, closed: dict[str, int]) -> int | None:
    """Secondes de cours restantes, ou None si la base ne répond pas."""
    sb = _supabase()
    if not sb:
        return None
    url, key = sb
    headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=4), headers=headers) as http:
        pending = dict(closed)
        if closed:
            names = ",".join(f'"{n}"' for n in closed)
            async with http.get(f"{url}/rest/v1/lesson_sessions", params={"room": f"in.({names})", "select": "room"}) as res:
                res.raise_for_status()
                for row in await res.json():
                    pending.pop(row["room"], None)  # déjà comptée dans les minutes utilisées
        async with http.post(f"{url}/rest/v1/rpc/usage_summary", json={"p_user": cfg.user_id}) as res:
            res.raise_for_status()
            rows = await res.json()
    if not rows or rows[0]["status"] != "active":
        return 0
    # Les cours qu'on vient de fermer ne sont pas encore enregistrés : on retire leur durée.
    return max(0, int(float(rows[0]["minutes_left"]) * 60) - sum(pending.values()))


async def allow(ctx, cfg: SessionConfig) -> bool:
    """Ajuste la durée du cours. Faux s'il ne reste plus de minutes. Une panne ne bloque pas l'élève."""
    if not cfg.user_id:
        return True
    closed: dict[str, int] = {}
    try:
        closed = await close_others(ctx, cfg)
    except Exception:
        log.warning("Autres cours de l'élève non vérifiés", exc_info=True)
    try:
        left = await seconds_left(cfg, closed)
    except Exception:
        log.warning("Minutes restantes non vérifiées", exc_info=True)
        return True
    if left is None:
        return True
    if left < MIN_SECONDS:
        return False
    cfg.max_seconds = min(left, cfg.max_seconds or MAX_LESSON_SECONDS)
    return True

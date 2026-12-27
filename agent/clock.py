"""La notion du temps du prof : heure de l'élève, dates des échanges passés."""

from __future__ import annotations

import re
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from config import SessionConfig

DAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")


def zone(cfg: SessionConfig):
    """Fuseau de l'élève : celui de son appareil, sinon celui de son planning, sinon UTC."""
    for name in (cfg.timezone, (cfg.schedule or {}).get("timezone")):
        try:
            if name:
                return ZoneInfo(name)
        except (KeyError, ValueError, OSError):
            pass
    return timezone.utc


def parse(value) -> datetime | None:
    try:
        at = datetime.fromisoformat(value) if value else None
    except (TypeError, ValueError):
        return None
    return at if at is None or at.tzinfo else at.replace(tzinfo=timezone.utc)


def day(at: datetime) -> str:
    """« Monday 14 December 2026 », sans dépendre de la langue du serveur."""
    return f"{DAYS[at.weekday()]} {at.day} {MONTHS[at.month - 1]} {at.year}"


def now_line(cfg: SessionConfig, now: datetime | None = None) -> str:
    here = (now or datetime.now(timezone.utc)).astimezone(zone(cfg))
    return f"{day(here)}, {here:%H:%M}"


def elapsed(at: datetime, cfg: SessionConfig, now: datetime | None = None) -> str:
    """Temps écoulé, compté en jours du calendrier de l'élève."""
    tz = zone(cfg)
    now = now or datetime.now(timezone.utc)
    days = (now.astimezone(tz).date() - at.astimezone(tz).date()).days
    if days <= 0:
        minutes = max(0, int((now - at).total_seconds() // 60))
        if minutes < 60:
            return "a few minutes ago" if minutes < 10 else f"{minutes} minutes ago, today"
        hours = round(minutes / 60)
        return f"{hours} hour{'s' if hours > 1 else ''} ago, today"
    if days == 1:
        return "yesterday"
    if days < 14:
        return f"{days} days ago"
    if days < 60:
        return f"about {round(days / 7)} weeks ago"
    if days < 700:
        return f"about {round(days / 30.4)} months ago"
    return f"about {round(days / 365)} years ago"


def last_seen(cfg: SessionConfig, memory: dict | None = None) -> datetime | None:
    """Fin de la dernière séance avec ce prof, d'après le carnet et les séances enregistrées (même très courtes)."""
    ends = [parse((memory or cfg.memory or {}).get("last_lesson_at")), *(parse(v.get("ended_at")) for v in cfg.visits)]
    return max((at for at in ends if at), default=None)


def visits_today(cfg: SessionConfig, now: datetime | None = None) -> int:
    """Nombre de fois où ils se sont déjà vus aujourd'hui (jour de l'élève)."""
    tz = zone(cfg)
    today = (now or datetime.now(timezone.utc)).astimezone(tz).date()
    n = sum(1 for v in cfg.visits if (at := parse(v.get("ended_at"))) and at.astimezone(tz).date() == today)
    seen = last_seen(cfg)
    return n or int(bool(seen and seen.astimezone(tz).date() == today))


def moment(cfg: SessionConfig, now: datetime | None = None) -> str:
    """Moment de la journée de l'élève, pour choisir entre bonjour et bonsoir."""
    hour = (now or datetime.now(timezone.utc)).astimezone(zone(cfg)).hour
    return "night" if hour < 5 else "morning" if hour < 12 else "afternoon" if hour < 18 else "evening"


def dated(value, cfg: SessionConfig, now: datetime | None = None) -> str:
    """« Monday 14 December 2026 at 18:05 (5 days ago) », ou « date unknown »."""
    at = parse(value)
    if not at:
        return "date unknown"
    here = at.astimezone(zone(cfg))
    return f"{day(here)} at {here:%H:%M} ({elapsed(at, cfg, now)})"


_FR_MONTHS = {"janvier": 1, "février": 2, "mars": 3, "avril": 4, "mai": 5, "juin": 6, "juillet": 7, "août": 8,
              "septembre": 9, "octobre": 10, "novembre": 11, "décembre": 12}
_DATE = re.compile(r"\b(\d{1,2})(?:er)?\s+(" + "|".join(_FR_MONTHS) + r")\s+(\d{4})\b|\b(\d{1,2})/(\d{1,2})/(\d{4})\b", re.I)


def situate(text: str, cfg: SessionConfig, now: datetime | None = None) -> str:
    """Ajoute après chaque date du carnet où elle tombe par rapport à aujourd'hui (calculé, pas deviné par l'IA)."""
    today = (now or datetime.now(timezone.utc)).astimezone(zone(cfg)).date()

    def mark(m: re.Match) -> str:
        try:
            at = date(int(m[3]), _FR_MONTHS[m[2].lower()], int(m[1])) if m[2] else date(int(m[6]), int(m[5]), int(m[4]))
        except ValueError:
            return m[0]
        n = (at - today).days
        where = {0: "TODAY", 1: "TOMORROW, not happened yet", -1: "YESTERDAY"}.get(n) or (
            f"in {n} days, not happened yet" if n > 0 else f"{-n} days ago, in the past")
        return f"{m[0]} [{where}]"

    return _DATE.sub(mark, text)

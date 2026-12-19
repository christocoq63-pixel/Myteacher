"""Agent « prof » : conversation vocale temps réel pour le prototype MyTeacher.

Chaîne : micro de l'élève → Deepgram (transcription) → Claude ou Mistral (le prof)
         → Azure ou ElevenLabs (voix) → avatar (dessiné sur l'appareil, ou Simli).

Lancer en local :  uv run main.py dev
"""

from __future__ import annotations

import asyncio
import json
import logging

from dotenv import load_dotenv
from livekit.agents import (
    Agent,
    AgentServer,
    AgentSession,
    JobContext,
    JobProcess,
    MetricsCollectedEvent,
    cli,
    metrics,
)
from livekit.plugins import anthropic, azure, deepgram, elevenlabs, mistralai, silero, simli
from livekit.plugins.azure.tts import ProsodyConfig as AzureProsody

from datetime import datetime, timezone

from accounts import record_lesson
from memory import load_context, record_vocabulary_use, update_memory
from config import LANGUAGES, LLMS, MAX_ENDPOINTING_DELAY, SessionConfig, env, parse_speed
from corrections import PRICE_IN, PRICE_OUT, Corrector, record_errors
from costs import CostTracker
from prompts import build_greeting_instructions, build_instructions

load_dotenv(".env.local")
load_dotenv()

log = logging.getLogger("prof")
METRICS_TOPIC = "prof.metrics"
CORRECTIONS_TOPIC = "prof.corrections"
SPEED_TOPIC = "prof.speed"


# ─── Fabrication des briques selon la config ─────────────────────────────────

def make_stt(cfg: SessionConfig):
    return deepgram.STT(model="nova-3", language=LANGUAGES[cfg.lang]["stt"])


def make_llm(cfg: SessionConfig):
    spec = LLMS[cfg.llm]
    if spec["provider"] == "anthropic":
        # Cache de prompt : les consignes (longues pour le créole) ne sont payées
        # plein tarif qu'une fois par session.
        return anthropic.LLM(model=spec["model"], max_tokens=400, temperature=0.7, caching="ephemeral")
    return mistralai.LLM(model=spec["model"], max_completion_tokens=400, temperature=0.7)


def make_tts(cfg: SessionConfig):
    lang = LANGUAGES[cfg.lang]
    voice = cfg.voice()
    if cfg.tts == "elevenlabs" and not env("ELEVENLABS_API_KEY"):
        log.warning("ElevenLabs demandé mais ELEVENLABS_API_KEY absente : voix Deepgram Aura-2 utilisée")
        cfg.tts = "deepgram"
    if cfg.tts == "elevenlabs":
        tts = elevenlabs.TTS(
            voice_id=env("ELEVENLABS_VOICE_ID") or "hpp4J3VqNfWAUOO0d1Us",
            model="eleven_flash_v2_5",
            language=lang["eleven"],
        )
    elif cfg.tts == "deepgram" and voice.get("aura"):
        tts = deepgram.TTS(model=voice["aura"])
    else:
        if cfg.tts == "deepgram":
            log.info("Pas de voix Aura-2 pour %s / %s : voix Azure utilisée", cfg.teacher, cfg.accent)
            cfg.tts = "azure"  # pour que le coût affiché corresponde à la voix réelle
        tts = azure.TTS(voice=voice["azure"])
    set_speed(tts, cfg.speed)
    return tts


def set_speed(tts, speed: float) -> None:
    """Règle la vitesse de la voix ; s'applique dès la phrase suivante."""
    if isinstance(tts, deepgram.TTS):
        tts.update_options(speed=None if speed == 1.0 else speed)  # Aura-2 : 0,7 à 1,5
    elif isinstance(tts, azure.TTS):
        tts.update_options(prosody=AzureProsody(rate=float(speed)))
    elif isinstance(tts, elevenlabs.TTS):
        # ElevenLabs n'accepte que 0,8 à 1,2.
        tts.update_options(
            voice_settings=elevenlabs.VoiceSettings(
                stability=0.5, similarity_boost=0.75, speed=max(0.8, min(1.2, speed))
            )
        )


class Prof(Agent):
    def __init__(self, cfg: SessionConfig) -> None:
        super().__init__(instructions=build_instructions(cfg))
        self._cfg = cfg

    async def on_enter(self) -> None:
        # Le prof parle en premier, comme en début de cours.
        self.session.generate_reply(instructions=build_greeting_instructions(self._cfg))


# ─── Serveur d'agents ────────────────────────────────────────────────────────

def prewarm(proc: JobProcess) -> None:
    proc.userdata["vad"] = silero.VAD.load()


server = AgentServer(setup_fnc=prewarm)


@server.rtc_session(agent_name="prof")
async def entrypoint(ctx: JobContext) -> None:
    cfg = SessionConfig.from_metadata(ctx.job.metadata)
    # Carnet du prof sur cet élève + consignes de l'administrateur (avant le prompt).
    cfg.memory, cfg.skills, cfg.activity = await load_context(cfg)
    log.info(
        "Nouvelle session : %s %s/%s — mémoire : %s cours, %s skill(s), %s texte(s) lu(s), exercices : %s",
        cfg.teacher, cfg.lang, cfg.level, (cfg.memory or {}).get("lessons_count", 0), len(cfg.skills),
        len(cfg.activity.get("readings", [])), cfg.activity.get("exercises_status"),
    )

    tts = make_tts(cfg)
    session = AgentSession(
        vad=ctx.proc.userdata["vad"],
        stt=make_stt(cfg),
        llm=make_llm(cfg),
        tts=tts,
        turn_handling={
            # Commence à réfléchir ET à préparer la voix pendant que l'élève finit sa phrase.
            "preemptive_generation": {"enabled": True, "preemptive_tts": True},
            "endpointing": {"min_delay": 0.4, "max_delay": MAX_ENDPOINTING_DELAY[cfg.level]},
        },
    )

    tracker = CostTracker(cfg)

    async def publish(payload: str) -> None:
        try:
            await ctx.room.local_participant.send_text(payload, topic=METRICS_TOPIC)
        except Exception:  # l'élève a pu quitter entre-temps
            log.debug("envoi des mesures impossible", exc_info=True)

    @session.on("metrics_collected")
    def _on_metrics(ev: MetricsCollectedEvent) -> None:
        metrics.log_metrics(ev.metrics)
        latency = tracker.on_metrics(ev.metrics)
        if latency is not None:
            asyncio.create_task(publish(tracker.to_json(latency)))

    # Corrections écrites : vérifiées en parallèle, sans retarder la voix du prof.
    corrector = Corrector(cfg)
    last_teacher: dict[str, str | None] = {"text": None}

    async def _check(learner_text: str, teacher_before: str | None) -> None:
        errors = await corrector.check(learner_text, teacher_before)
        tracker.aux_llm_usd = (corrector.tokens_in * PRICE_IN + corrector.tokens_out * PRICE_OUT) / 1_000_000
        if not errors:
            return
        try:
            await ctx.room.local_participant.send_text(json.dumps({"errors": errors}), topic=CORRECTIONS_TOPIC)
        except Exception:
            log.debug("envoi des corrections impossible", exc_info=True)
        if cfg.user_id:
            await record_errors(cfg.user_id, cfg.lang, ctx.room.name, errors)

    transcript: list[tuple[str, str]] = []  # pour mettre à jour la mémoire du prof en fin de cours

    @session.on("conversation_item_added")
    def _on_item(ev) -> None:
        item = ev.item
        if getattr(item, "type", None) != "message":
            return
        text = item.text_content
        if text and item.role in ("user", "assistant"):
            transcript.append((item.role, text))
        if item.role == "assistant":
            last_teacher["text"] = text
        elif item.role == "user" and text and corrector.enabled:
            asyncio.create_task(_check(text, last_teacher["text"]))

    # Vitesse de la voix changée par l'élève pendant le cours.
    async def _read_speed(reader) -> None:
        speed = parse_speed(await reader.read_all())
        if speed is not None:
            cfg.speed = speed
            set_speed(tts, speed)
            log.info("Vitesse de la voix : x%s", speed)

    ctx.room.register_text_stream_handler(SPEED_TOPIC, lambda reader, _who: asyncio.create_task(_read_speed(reader)))

    started_at = datetime.now(timezone.utc)

    async def _on_shutdown() -> None:
        # Le prof met son carnet à jour avant de partir (compté dans le coût du cours).
        memory_cost, _ = await asyncio.gather(
            update_memory(cfg, cfg.memory, transcript), record_vocabulary_use(cfg, transcript)
        )
        tracker.aux_llm_usd += memory_cost
        tracker.log_summary()
        if cfg.user_id:
            snap = tracker.snapshot()
            await record_lesson(
                user_id=cfg.user_id,
                room=ctx.room.name,
                started_at=started_at,
                seconds=round(tracker.minutes() * 60),
                cost_usd=snap["total_usd"],
                config=snap["config"],
            )

    ctx.add_shutdown_callback(_on_shutdown)

    if cfg.avatar == "simli":
        # Le visage vient du prof choisi ; SIMLI_FACE_ID sert seulement de secours.
        api_key = env("SIMLI_API_KEY")
        face_id = cfg.teacher_info.get("simli_face") or env("SIMLI_FACE_ID")
        if api_key and face_id:
            avatar = simli.AvatarSession(simli_config=simli.SimliConfig(api_key=api_key, face_id=face_id))
            await avatar.start(session, room=ctx.room)
        else:
            log.warning("Avatar Simli demandé mais SIMLI_API_KEY absente : voix seule.")

    await session.start(agent=Prof(cfg), room=ctx.room)

    if cfg.max_seconds:
        asyncio.create_task(_enforce_time_limit(ctx, session, cfg))


async def _enforce_time_limit(ctx: JobContext, session: AgentSession, cfg: SessionConfig) -> None:
    """Prévient l'élève 1 minute avant la fin de ses minutes, puis clôt le cours."""
    warn_at = cfg.max_seconds - 60
    if warn_at > 0:
        await asyncio.sleep(warn_at)
        session.generate_reply(
            instructions="In the target language, briefly tell the learner that there is about one minute left "
            "in today's lesson, then continue naturally."
        )
        await asyncio.sleep(60)
    else:
        await asyncio.sleep(cfg.max_seconds)
    log.info("Fin du temps de cours (%s s)", cfg.max_seconds)
    try:
        handle = session.generate_reply(
            instructions="The lesson time is over. In one or two short sentences in the target language, "
            "warmly say goodbye, congratulate the learner and invite them to come back next time.",
            allow_interruptions=False,
        )
        await asyncio.wait_for(handle.wait_for_playout(), timeout=20)
    except Exception:
        log.debug("au revoir non joué", exc_info=True)
    ctx.shutdown(reason="temps de cours écoulé")


if __name__ == "__main__":
    cli.run_app(server)

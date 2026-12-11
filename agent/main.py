"""Agent « prof » : conversation vocale temps réel pour le prototype MyTeacher.

Chaîne : micro de l'élève → Deepgram (transcription) → Claude ou Mistral (le prof)
         → Azure ou ElevenLabs (voix) → avatar (dessiné sur l'appareil, ou Simli).

Lancer en local :  uv run main.py dev
"""

from __future__ import annotations

import asyncio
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

from config import LANGUAGES, LLMS, SessionConfig, env
from costs import CostTracker
from prompts import build_greeting_instructions, build_instructions

load_dotenv(".env.local")
load_dotenv()

log = logging.getLogger("prof")
METRICS_TOPIC = "prof.metrics"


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
    if cfg.tts == "elevenlabs":
        return elevenlabs.TTS(
            voice_id=env("ELEVENLABS_VOICE_ID") or "hpp4J3VqNfWAUOO0d1Us",
            model="eleven_flash_v2_5",
            language=lang["eleven"],
        )
    return azure.TTS(voice=lang["azure"])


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
    log.info("Nouvelle session : %s", cfg)

    session = AgentSession(
        vad=ctx.proc.userdata["vad"],
        stt=make_stt(cfg),
        llm=make_llm(cfg),
        tts=make_tts(cfg),
        preemptive_generation=True,  # commence à réfléchir pendant que l'élève finit sa phrase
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

    async def _on_shutdown() -> None:
        tracker.log_summary()

    ctx.add_shutdown_callback(_on_shutdown)

    if cfg.avatar == "simli":
        api_key, face_id = env("SIMLI_API_KEY"), env("SIMLI_FACE_ID")
        if api_key and face_id:
            avatar = simli.AvatarSession(simli_config=simli.SimliConfig(api_key=api_key, face_id=face_id))
            await avatar.start(session, room=ctx.room)
        else:
            log.warning("Avatar Simli demandé mais SIMLI_API_KEY / SIMLI_FACE_ID absents : voix seule.")

    await session.start(agent=Prof(cfg), room=ctx.room)


if __name__ == "__main__":
    cli.run_app(server)

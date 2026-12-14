# Image du prof (agent LiveKit). Construite depuis la racine du dépôt :
#   docker build -f agent/Dockerfile .
# (le catalogue partagé shared/ doit être dans le contexte)
FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv

ENV UV_LINK_MODE=copy \
    UV_COMPILE_BYTECODE=1 \
    PYTHONUNBUFFERED=1

RUN useradd --create-home --uid 10001 prof
WORKDIR /srv/agent

# Dépendances d'abord (couche mise en cache tant que uv.lock ne change pas).
COPY agent/pyproject.toml agent/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY shared/ /srv/shared/
COPY agent/ ./
RUN chown -R prof:prof /srv/agent
USER prof

# Modèles locaux (détection de voix, fin de tour) téléchargés à la construction.
RUN uv run --frozen main.py download-files

CMD ["uv", "run", "--frozen", "main.py", "start"]

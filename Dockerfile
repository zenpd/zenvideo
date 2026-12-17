# syntax=docker/dockerfile:1

# ── Stage 1: build the Zen Studio web UI ─────────────────────────────────────
# Pinned to the build machine's own platform (not the target --platform): this
# stage only produces static JS/HTML/CSS, so there's no reason to cross-build
# it, and esbuild (which vite builds through) is a native binary that's known
# to crash under QEMU emulation ("[vite:esbuild] The service was stopped")
# when forced onto a different architecture than the host.
FROM --platform=$BUILDPLATFORM node:20-slim AS studio-build
WORKDIR /src/studio
COPY studio/package.json studio/package-lock.json ./
RUN npm ci
COPY studio/ ./
RUN npm run build

# ── Stage 2: Python runtime ───────────────────────────────────────────────────
FROM python:3.12-slim AS runtime

# ffmpeg: installed directly rather than relying on static-ffmpeg's own
# runtime download, so a cold container start doesn't depend on reaching
# GitHub releases. Playwright's own apt deps are installed via
# `playwright install --with-deps` below.
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && playwright install --with-deps chromium

# App code. The legacy Stage 0-6 routes in api/main.py lazily import these
# root-level pipeline scripts (format_transcript, tts_generator,
# sync_and_merge, generate_recording, screen_recorder,
# webm_transcript_pipeline, convert_webm_to_mp4) - copy all of them rather
# than enumerate, so none are silently missing.
COPY api/ ./api/
COPY demo/ ./demo/
COPY ppt/ ./ppt/
COPY explainer/ ./explainer/
COPY *.py ./
COPY README.md ./

# TTS model files: gitignored and absent from git history (325MB), so CI fetches
# them from Blob Storage at build time rather than relying on COPY from the
# build context. MODEL_SAS is a read-only, container-scoped SAS token supplied
# via --build-arg; never set as ENV so it isn't baked into the final image config.
ARG MODEL_SAS
RUN curl -fsSL "https://zafacastorage.blob.core.windows.net/zenvideo-models/kokoro-v0_19.onnx?${MODEL_SAS}" -o kokoro-v0_19.onnx \
 && curl -fsSL "https://zafacastorage.blob.core.windows.net/zenvideo-models/voices.bin?${MODEL_SAS}" -o voices.bin

# Built Studio web app, served by api/main.py's StaticFiles("/") mount
COPY --from=studio-build /src/studio/dist ./studio/dist

ENV PYTHONUNBUFFERED=1
EXPOSE 8000

CMD ["uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000"]

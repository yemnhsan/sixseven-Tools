FROM node:20-bookworm-slim

# Install Python 3, pip, ffmpeg, and yt-dlp for full 9-platform 1080p MP4 + MP3 downloading
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    ffmpeg \
    ca-certificates \
    && pip3 install --no-cache-dir --break-system-packages -U yt-dlp \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV YTDLP_PYTHON_BIN=python3
ENV FFMPEG_BIN=/usr/bin/ffmpeg

RUN npm run build

EXPOSE 3000
CMD ["sh", "-c", "npx next start -p ${PORT:-3000} -H 0.0.0.0"]

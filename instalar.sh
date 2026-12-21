#!/usr/bin/env bash
# Instala todo lo necesario para producir NOTICIAS DEL MUNDO (idempotente).
set -euo pipefail
cd "$(dirname "$0")/motor"
export HF_HUB_DISABLE_XET=1
pip3 install -q numpy scipy piper-tts
npm ci --silent
if [ ! -x .venv-voz/bin/python ]; then python3 -m venv .venv-voz; fi
.venv-voz/bin/pip install -q chatterbox-tts faster-whisper librosa num2words "setuptools<81"
mkdir -p voces
if [ ! -f voces/es_ES-davefx-medium.onnx ]; then
  curl -sSL -o voces/es_ES-davefx-medium.onnx https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_ES/davefx/medium/es_ES-davefx-medium.onnx
  curl -sSL -o voces/es_ES-davefx-medium.onnx.json https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_ES/davefx/medium/es_ES-davefx-medium.onnx.json
fi
# precarga de modelos de voz y de transcripción
.venv-voz/bin/python -W ignore -c "from chatterbox.mtl_tts import ChatterboxMultilingualTTS as T; T.from_pretrained(device='cpu'); from faster_whisper import WhisperModel; WhisperModel('large-v3-turbo', device='cpu', compute_type='int8')" >/dev/null 2>&1
echo "Instalación completa."

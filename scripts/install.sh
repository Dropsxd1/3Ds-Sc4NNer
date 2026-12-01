#!/usr/bin/env bash

set -euo pipefail

PROJETO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
USUARIO="$(whoami)"

if [ "$EUID" -eq 0 ]; then
    echo "Execute sem sudo. O script solicitará quando necessário."
    exit 1
fi

echo "========================================"
echo " Instalador do 3Ds-Sc4NNer"
echo "========================================"

if [ "$(ps -p 1 -o comm=)" != "systemd" ]; then
    echo "Habilite o systemd no WSL antes de continuar."
    exit 1
fi

echo "[1/6] Instalando dependencias Linux..."

sudo apt update

sudo apt install -y \
    python3 \
    python3-venv \
    python3-pip \
    git \
    curl \
    ca-certificates \
    sqlite3 \
    colmap \
    libusb-1.0-0 \
    libgomp1 \
    libgl1 \
    libegl1 \
    libx11-6 \
    libxext6 \
    libxrender1 \
    libsm6 \
    libglib2.0-0t64

echo "[2/6] Preparando Node.js..."

if [ ! -s "$HOME/.nvm/nvm.sh" ]; then
    export NVM_DIR="$HOME/.nvm"

    git clone --depth 1 --branch v0.40.3 \
        https://github.com/nvm-sh/nvm.git \
        "$NVM_DIR"
fi

export NVM_DIR="$HOME/.nvm"

set +u
source "$NVM_DIR/nvm.sh"

nvm install 26
nvm use 26
set -u

echo "[3/6] Preparando ambiente Python..."

cd "$PROJETO/backend"

python3 -m venv .venv

.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -m pip install -r requirements.txt

mkdir -p data/imagens
mkdir -p data/resultados

echo "[4/6] Compilando frontend..."

cd "$PROJETO/frontend"

npm ci
npm run build

echo "[5/6] Configurando servico systemd..."

sudo tee /etc/systemd/system/sc4nner.service \
    > /dev/null <<SERVICE
[Unit]
Description=3Ds-Sc4NNer - Sistema de Reconstrucao 3D
After=network.target

[Service]
Type=simple
User=$USUARIO
WorkingDirectory=$PROJETO/backend
Environment=QT_QPA_PLATFORM=offscreen
Environment=PYTHONUNBUFFERED=1
Environment=PATH=$PROJETO/backend/.venv/bin:/usr/bin:/bin
ExecStart=$PROJETO/backend/.venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8000
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
SERVICE

sudo systemctl daemon-reload
sudo systemctl enable sc4nner.service
sudo systemctl restart sc4nner.service

echo "[6/6] Verificando aplicacao..."

for tentativa in $(seq 1 30); do
    if curl -fsS http://127.0.0.1:8000/health; then
        echo
        echo "Instalacao concluida!"
        echo "Sistema: http://localhost:8000"
        echo "API: http://localhost:8000/docs"
        exit 0
    fi

    sleep 2
done

echo "O servidor nao respondeu."
sudo journalctl -u sc4nner.service -n 30 --no-pager
exit 1

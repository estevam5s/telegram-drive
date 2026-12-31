#!/bin/bash
# Uso: deploy/ligar-bot.sh arquivo-com-o-token   (o token vai por SSH, sem aparecer na tela)
set -euo pipefail; [ -f "${1:-}" ] || { echo "Diga o arquivo com o token."; exit 1; }
ssh -i "$HOME/.ssh/nexodesk-vps" -o BatchMode=yes "${VPS_HOST:-root@77.216.203.35}" 'docker exec -i bau node servidor/ligar.js' < "$1"

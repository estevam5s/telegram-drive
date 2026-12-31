#!/bin/bash
# Compila no Mac, envia só o Baú e troca o contêiner na VPS. Rodar de uma cópia fora do HD.
# Volta: docker tag bau:anterior e recriar com o mesmo comando daqui.
set -euo pipefail; cd "$(dirname "$0")/.."; H="${VPS_HOST:-root@77.216.203.35}"; S=(ssh -i "$HOME/.ssh/nexodesk-vps" -o BatchMode=yes "$H"); V="bau:$(date +%Y%m%d%H%M)"
# as telas são montadas noutro disco, porque o do Mac tem pouco espaço; OBRA=pasta troca o lugar
O="${OBRA:-/Volumes/obraseo/bau-obra}"; mkdir -p "$O"; rsync -a --delete --exclude node_modules --exclude .next --exclude out web/ "$O/"; [ -d "$O/node_modules" ] || npm --prefix "$O" ci --no-audit --no-fund; (cd "$O" && npx next build >/dev/null); rsync -a --delete --exclude "._*" "$O/out/" web/out/
COPYFILE_DISABLE=1 tar --no-xattrs -czf - package.json package-lock.json servidor web/out deploy/Dockerfile | "${S[@]}" "set -e; mkdir -p /opt/bau; rm -rf /opt/bau/obra; mkdir /opt/bau/obra; cd /opt/bau/obra; tar xzf -; docker build -q -f deploy/Dockerfile -t $V . >/dev/null"
"${S[@]}" bash -s "$V" <<'R'
set -e; V=$1; cd /opt/bau; mkdir -p dados
# a chave que cifra os arquivos nasce uma vez. Perdeu a chave, perdeu tudo: ela tem cópia em /opt/seguranca-chaves
[ -f .env ] || { umask 077; K=$(openssl rand -hex 32); printf 'CIFRA=%s\nAPP_URL=https://bau.77-216-203-35.sslip.io\nRESERVA_GB=60\nCACHE_GB=12\n' "$K" > .env; printf '%s\n' "$K" > /opt/seguranca-chaves/bau-cifra.key; }
chown 1000:1000 dados; A=$(docker inspect -f '{{.Config.Image}}' bau 2>/dev/null || true); docker tag "${A:-$V}" bau:anterior; docker rm -f bau >/dev/null 2>&1 || true
docker run -d --name bau --restart unless-stopped --env-file .env --network easypanel --read-only --tmpfs /tmp:size=64m --cap-drop ALL --security-opt no-new-privileges --memory 900m --cpus 1.5 --pids-limit 200 --log-opt max-size=5m --log-opt max-file=2 -v /opt/bau/dados:/dados "$V" >/dev/null
for i in $(seq 40); do docker exec bau wget -qO- http://127.0.0.1:4300/healthz >/dev/null 2>&1 && break; sleep 1; done; docker exec bau wget -qO- http://127.0.0.1:4300/healthz; echo
docker images bau --format '{{.Repository}}:{{.Tag}}' | grep -v anterior | sort -r | tail -n +3 | xargs -r docker rmi >/dev/null 2>&1 || true
R
"${S[@]}" 'cat > /etc/easypanel/traefik/config/zz-bau.yaml' < deploy/rota.yaml; echo "no ar: $V"

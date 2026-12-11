#!/bin/bash
set -euo pipefail
cd /www/marinesim
umask 077
mkdir -p keys mosq
chmod 700 keys
for role in admin pilot engine; do
  if [ ! -s "keys/$role" ]; then openssl rand -hex 20 > "keys/$role"; fi
  printf '%s:%s\n' "$role" "$(cat "keys/$role")"
done > mosq/passwords
cp control/broker/{acl,mosquitto.conf} mosq/
chown -R 1883:1883 mosq
docker run --rm --network none --user 1883:1883 -v "$PWD/mosq:/config" --entrypoint mosquitto_passwd eclipse-mosquitto:2 -U /config/passwords
docker run -d --name agnsim-broker --restart unless-stopped --memory=64m --cpus=.25 --pids-limit=48 --user 1883:1883 --cap-drop ALL --security-opt=no-new-privileges --log-opt max-size=2m --log-opt max-file=2 -p 127.0.0.1:19083:9001 -p 127.0.0.1:19084:1883 -v "$PWD/mosq:/mosquitto/config:ro" --entrypoint mosquitto eclipse-mosquitto:2 -c /mosquitto/config/mosquitto.conf
install -m 644 control/broker/agnsim.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now agnsim.service

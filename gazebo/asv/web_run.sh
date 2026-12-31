#!/bin/bash
set -eo pipefail
cd "$(dirname "$0")"
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export ASV_STATION_DIR="$PWD/../results/web-$(date +%Y%m%d-%H%M%S)-$$" ASV_COAST=scan
export ASV_ROS_DOMAIN_ID=$((10+$$%80))
mkdir -p "$ASV_STATION_DIR"
python3 scene_sync.py
temp=$(mktemp -d)
export MARINE_KEY=$(openssl rand -hex 24)
mosquitto_passwd -b -c "$temp/pass" marine "$MARINE_KEY"
cat >"$temp/broker.conf" <<EOF
listener 21883 127.0.0.1
listener 29001 127.0.0.1
protocol websockets
allow_anonymous false
password_file $temp/pass
max_packet_size 131072
EOF
mosquitto -c "$temp/broker.conf" >"$ASV_STATION_DIR/broker.log" 2>&1 &
broker=$!
trap 'touch "$ASV_STATION_DIR/stop"; kill "$broker" ${http:-} 2>/dev/null || true; rm -f "$temp/pass" "$temp/broker.conf"; rmdir "$temp"' EXIT
sleep .5
kill -0 "$broker" || exit 1
python3 web_server.py &
http=$!
sleep .5
kill -0 "$http" || exit 1
bash run.sh "$ASV_STATION_DIR/run"

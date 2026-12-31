#!/usr/bin/env bash
set -eo pipefail
cd -- "$(dirname -- "$0")"
target="$1"
if [[ "$target" == ?:* ]]; then target=$(wslpath -u "$target"); fi
export ASV_STATION_DIR="$(realpath "$target")" ASV_COAST=scan
[[ -r "/opt/ros/${ROS_DISTRO:-jazzy}/setup.bash" ]] || { echo 'ROS 2 Jazzy missing in WSL' >&2; exit 1; }
export ASV_STATION_PARTITION="station_$$" GZ_PARTITION="station_$$"
export ASV_ROS_DOMAIN_ID="${ASV_ROS_DOMAIN_ID:-$((10 + $$ % 85))}"
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
source "/opt/ros/${ROS_DISTRO:-jazzy}/setup.bash"
export PKG_CONFIG_PATH=$(echo /opt/ros/*/opt/*/lib/pkgconfig | tr ' ' ':')
bin="$HOME/.cache/asv_station_stream"
mkdir -p "$HOME/.cache"
if [[ ! -x "$bin" || station_stream.cc -nt "$bin" ]]; then
 g++ station_stream.cc -o "$bin.$$" $(pkg-config --cflags --libs gz-transport13 gz-msgs10)
 mv "$bin.$$" "$bin"
fi
bash run.sh "$ASV_STATION_DIR/run" </dev/null >&2 &
job=$!
trap 'touch "$ASV_STATION_DIR/stop"; wait "$job" || true' EXIT
"$bin"

#!/usr/bin/env bash
# Build and run the simplified ASV course in WSL / Gazebo Harmonic.
set -eo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
source ./render_env.sh
here=$PWD
mode=(-s)
if [[ ${1:-} == --gui ]]; then mode=(); shift; fi
check_only=false
if [[ ${1:-} == --check ]]; then check_only=true; shift; fi
if (( $# > 1 )); then printf '%s\n' 'Usage: bash run.sh [--gui] [--check] [new-results-dir]' >&2; exit 2; fi
fail() { printf 'ASV startup: %s\n' "$*" >&2; exit 1; }

# Prefer an explicitly selected ROS, then the OS-matched installed version.
# No packages are installed or changed by this launcher.
# WSL may append Windows tools to PATH. This can make CMake select incompatible
# Windows Anaconda headers and libraries instead of Ubuntu's Protobuf.
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
ros=${ROS_DISTRO:-}
if [[ -z $ros ]]; then
    os_version=$( . /etc/os-release; printf '%s' "${VERSION_ID:-}" )
    preferred=
    case "$os_version" in
        22.04) preferred=humble ;;
        24.04) preferred=jazzy ;;
    esac
    if [[ -n $preferred && -f /opt/ros/$preferred/setup.bash ]]; then
        ros=$preferred
    else
        shopt -s nullglob
        ros_setups=(/opt/ros/*/setup.bash)
        shopt -u nullglob
        (( ${#ros_setups[@]} )) || fail 'No ROS 2 installation found under /opt/ros.'
        (( ${#ros_setups[@]} == 1 )) || fail 'Multiple ROS installations found; set ROS_DISTRO explicitly.'
        ros=${ros_setups[0]%/setup.bash}
        ros=${ros##*/}
    fi
fi
[[ -f /opt/ros/$ros/setup.bash ]] || fail "Missing /opt/ros/$ros/setup.bash"
source "/opt/ros/$ros/setup.bash"
for dependency in python3 cmake gz; do
    command -v "$dependency" >/dev/null || fail "Missing executable: $dependency"
done
gz_versions=$(gz sim --versions 2>&1) || fail "Gazebo Sim unavailable: $gz_versions"
[[ $gz_versions =~ (^|[^0-9])8\.[0-9] ]] || fail "This project requires Gazebo Harmonic (gz-sim8); found: $gz_versions"
python3 - <<'PY'
import numpy, rclpy
from geometry_msgs.msg import TransformStamped
from nav_msgs.msg import Odometry
from sensor_msgs.msg import PointCloud2
from sensor_msgs_py.point_cloud2 import create_cloud_xyz32
from std_msgs.msg import Float64MultiArray, Header
from tf2_msgs.msg import TFMessage
from visualization_msgs.msg import Marker, MarkerArray
from rclpy.signals import SignalHandlerOptions
PY
printf 'Environment: ROS %s; Gazebo Sim %s\n' "$ros" "$gz_versions"
if $check_only; then
    # Configure in a temporary directory to check the gz-sim8 development files.
    check_build=$(mktemp -d /tmp/asv-check.XXXXXX)
    trap 'rm -rf -- "$check_build"' EXIT
    cmake -S "$here" -B "$check_build" -DCMAKE_BUILD_TYPE=Release
    cmake --build "$check_build" --parallel 2
    printf '%s\n' 'Environment and plugin build checks passed.'
    exit 0
fi
output=${1:-"$here/../results/gazebo-$(date +%Y%m%d-%H%M%S)-$$"}
mkdir -- "$output"
output=$(realpath -- "$output")
set -u
unset ROS_DISCOVERY_SERVER
export ROS_DOMAIN_ID=${ASV_ROS_DOMAIN_ID:-79} ROS_LOCALHOST_ONLY=1
export GZ_PARTITION="${ASV_STATION_PARTITION:-asv-demo-$$}"
export ASV_SOCKET_DIR=$(mktemp -d /tmp/asv-demo.XXXXXX)
export PYTHONDONTWRITEBYTECODE=1
build_id=$(printf '%s' "$here" | sha256sum | cut -c1-12)
build="${XDG_CACHE_HOME:-$HOME/.cache}/asv-gazebo-harmonic-$build_id"
export GZ_SIM_SYSTEM_PLUGIN_PATH="$build${GZ_SIM_SYSTEM_PLUGIN_PATH:+:$GZ_SIM_SYSTEM_PLUGIN_PATH}"
bridge= mapper= gazebo=
cleanup() {
    local pid
    for pid in "$gazebo" "$bridge" "$mapper"; do
        if [[ -n $pid ]]; then kill -TERM "$pid" 2>/dev/null || true; fi
    done
    for pid in "$gazebo" "$bridge" "$mapper"; do
        if [[ -n $pid ]]; then wait "$pid" 2>/dev/null || true; fi
    done
    rm -f -- "$ASV_SOCKET_DIR"/{command,scan,ready,map,map_ready,trajectory.jsonl}
    rmdir -- "$ASV_SOCKET_DIR"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
printf 'Run artifacts: %s\n' "$output"
cmake -S "$here" -B "$build" -DCMAKE_BUILD_TYPE=Release
cmake --build "$build" --parallel 2
export MARINE_SYNC="$build/scene_sync"
python3 make_world.py --course harbor_course.json --output "$output"
if [[ -n ${MARINE_KEY:-} ]]; then python3 uvdms_world.py "$output/asv_demo.sdf"; fi
python3 "$here/../tools/accumulated_map.py" "$output" >"$output/map.log" 2>&1 &
mapper=$!
for ((i=0; i<100; i++)); do
    if [[ -f $ASV_SOCKET_DIR/map_ready ]]; then break; fi
    if ! kill -0 "$mapper" 2>/dev/null; then break; fi
    sleep .05
done
if [[ ! -f $ASV_SOCKET_DIR/map_ready ]]; then cat "$output/map.log" >&2; exit 1; fi
python3 -u bridge.py --course harbor_course.json --output "$output" >"$output/bridge.log" 2>&1 &
bridge=$!
for ((i=0; i<100; i++)); do
    if [[ -f $ASV_SOCKET_DIR/ready ]]; then break; fi
    if ! kill -0 "$bridge" 2>/dev/null; then break; fi
    sleep .05
done
if [[ ! -f $ASV_SOCKET_DIR/ready ]]; then cat "$output/bridge.log" >&2; exit 1; fi
if [[ -z ${DISPLAY:-} ]] && (( ${#mode[@]} )); then mode+=(--headless-rendering); fi
gz sim -r "${mode[@]}" "$output/asv_demo.sdf" >"$output/gazebo.log" 2>&1 &
gazebo=$!
result=0
wait -n -p ended "$bridge" "$gazebo" "$mapper" || result=$?
if [[ ${ended:-} != "$bridge" || $result != 0 ]]; then
    tail -n 45 "$output"/{bridge,gazebo,map}.log >&2
    exit 1
fi
bridge=
kill -TERM "$mapper"
wait "$mapper"
mapper=
[[ -s "$output/map.yaml" && -s "$output/map.pgm" ]] || fail 'Mapper did not save map.yaml and map.pgm; inspect map.log.'
gz service -s /world/asv_demo/control --reqtype gz.msgs.WorldControl \
    --reptype gz.msgs.Boolean --timeout 2000 --req 'pause: true'
python3 - "$ASV_SOCKET_DIR/trajectory.jsonl" "$output/trajectory.jsonl" <<'PY'
import json
from pathlib import Path
import sys

raw = Path(sys.argv[1]).read_text()
last = json.loads(raw.splitlines()[-1])
if last['kind'] != 'sample':
    raise RuntimeError('Gazebo did not record the final pose')
end = json.dumps(dict(kind='run_end', sim_time_s=last['sim_time_s']))
Path(sys.argv[2]).write_text(raw + end + '\n')
PY
if [[ -n ${ASV_STATION_DIR:-} ]]; then
    echo "Interactive station stopped. Run saved: $output"
    exit 0
fi
python3 score_trajectory.py --course harbor_course.json --trace "$output/trajectory.jsonl" --report "$output/report.json" || result=$?
if (( ! ${#mode[@]} )); then
    printf '%s\n' 'Mission ended. Close the Gazebo window to exit.'
    wait "$gazebo"
    gazebo=
fi
exit "$result"

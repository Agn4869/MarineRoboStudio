set -e
source /opt/ros/jazzy/setup.bash
export GZ_PARTITION=shore_win_$$ ASV_COAST=scan
export PKG_CONFIG_PATH=$(echo /opt/ros/jazzy/opt/*/lib/pkgconfig | tr ' ' ':')
out=$(mktemp -d /tmp/shore-live.XXXXXX)
bin="$HOME/.cache/shore_stream"
mkdir -p "$HOME/.cache"
if [[ ! -x "$bin" || shore_stream.cc -nt "$bin" ]]; then
 g++ shore_stream.cc -o "$out/stream" $(pkg-config --cflags --libs gz-transport13 gz-msgs10)
 cp "$out/stream" "$bin"
fi
python3 make_world.py --scene-only --course harbor_course.json --output "$out" >&2
python3 - "$out/asv_demo.sdf" <<'PY'
import sys,xml.etree.ElementTree as E
t=E.parse(sys.argv[1])
w=t.find('world')
for sensor in w.findall('.//link/sensor'):
 for link in w.findall('.//link'):
  if sensor in link: link.remove(sensor)
w.append(E.fromstring("""<model name="shore_camera"><static>true</static><pose>-95 -51 11 0 .34 1.14</pose><link name="body"><sensor name="viewer" type="camera"><always_on>true</always_on><update_rate>10</update_rate><topic>/shore_view</topic><camera><horizontal_fov>1.05</horizontal_fov><image><width>960</width><height>540</height></image><clip><near>0.2</near><far>4500</far></clip></camera></sensor></link></model>"""))
t.write(sys.argv[1])
PY
gz sim -s -r "$out/asv_demo.sdf" </dev/null >&2 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
"$bin"

set -e
source ./render_env.sh
source /opt/ros/jazzy/setup.bash
export GZ_PARTITION=shore_gui_$$ QT_QPA_PLATFORM=xcb ASV_COAST=scan
out=$(mktemp -d /tmp/shore-preview.XXXXXX)
python3 make_world.py --scene-only --course harbor_course.json --output "$out"
sed -i 's|<camera_pose>.*</camera_pose>|<camera_pose>-95 -51 11 0 0.34 1.14</camera_pose>|' "$out/asv_demo.sdf"
exec gz sim "$out/asv_demo.sdf"
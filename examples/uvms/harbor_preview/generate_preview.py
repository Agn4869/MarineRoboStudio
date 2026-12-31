"""Build a static dual-arm UVDMS preview using the Studio harbor scene."""

import argparse
import json
from pathlib import Path
import sys


ROOT = Path(__file__).resolve().parents[3]
GAZEBO = ROOT / "gazebo" / "asv"
sys.path.insert(0, str(GAZEBO))

from make_world import generate
from uvdms_world import add_uvdms


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "dist" / "uvdms_harbor_preview")
    args = parser.parse_args()
    with (GAZEBO / "harbor_course.json").open(encoding="utf8") as stream:
        course = json.load(stream)
    world = generate(course, args.output.resolve(), scene_only=True)
    add_uvdms(world)
    print(world)


if __name__ == "__main__":
    main()

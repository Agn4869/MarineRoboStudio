"""Materialize the pinned MarineRoboAssets hull for a Gazebo or web build."""

from hashlib import sha256
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen


ROOT = Path(__file__).resolve().parents[2]
REVISION = "7317b1243831c09dc8b0c3dec6d902654cd0d5ff"
ASSET_DIR = Path("assets/vehicles/asv/asv_175")
FILES = {
    "hull.obj": ("asv_175_hull.obj", "fac35dea6bc96bb93c38856603e5102c851d66b535776be9df97a17f3608f615"),
    "hull.mtl": ("asv_175_hull.mtl", "9fe2cc55c4b79ab34958c1fb5f699f9bb14794cc087577597981d15654a45e93"),
    "hull_collision.obj": ("asv_175_hull_collision.obj", "6064cc600af76f5ef6841367c6aa11b1146ac8917b53370b12673b2f5ea15672"),
}


def atomic_write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        pending = Path(stream.name)
        stream.write(data)
    try:
        pending.replace(path)
    finally:
        pending.unlink(missing_ok=True)


def read_mesh(name, digest):
    checkout = Path(os.environ.get("MARINE_ROBO_ASSETS", ROOT.parent / "MarineRoboAssets"))
    local = checkout / ASSET_DIR / name
    cache = ROOT / "dist" / "asv_assets" / REVISION / name
    for candidate in (local, cache):
        if candidate.is_file():
            data = candidate.read_bytes().replace(b"\r\n", b"\n")
            if sha256(data).hexdigest() == digest:
                return data
    url = f"https://raw.githubusercontent.com/Agn4869/MarineRoboAssets/{REVISION}/{ASSET_DIR.as_posix()}/{name}"
    try:
        with urlopen(url, timeout=30) as stream:
            data = stream.read()
    except OSError as error:
        raise OSError(
            f"Cannot read the pinned ASV hull. Set MARINE_ROBO_ASSETS to a local "
            f"MarineRoboAssets checkout at {REVISION}."
        ) from error
    if sha256(data).hexdigest() != digest:
        raise ValueError(f"ASV hull checksum mismatch for {name}")
    atomic_write(cache, data)
    return data


def stage_asv_assets(directory):
    directory.mkdir(parents=True, exist_ok=True)
    for name, (target, digest) in FILES.items():
        data = read_mesh(name, digest)
        if name == "hull.obj":
            data = data.replace(b"mtllib hull.mtl", b"mtllib asv_175_hull.mtl")
        (directory / target).write_bytes(data)
    (directory / "ASV175-NOTICE.txt").write_text(
        "175 ASV mesh © 2026 Agn4869 / MarineRoboAssets\n"
        f"https://github.com/Agn4869/MarineRoboAssets/tree/{REVISION}/{ASSET_DIR.as_posix()}\n"
        "CC BY-NC 4.0 · https://creativecommons.org/licenses/by-nc/4.0/\n"
        "Studio renames generated files and the OBJ material reference. See the linked source for attribution.\n",
        encoding="utf8",
    )

#!/usr/bin/env python3
"""Generate the Gazebo ASV course and its local OBJ assets (standard library only)."""

import argparse
from copy import deepcopy
import re
from collections import defaultdict
import json
import math
import os
from pathlib import Path
import shutil
import xml.etree.ElementTree as ET
from coast import HARBOR as QUAY_POSITION, MOORED_SHIP, SUBMARINE, SAILBOAT
from asv_assets import stage_asv_assets


PROJECT = Path(__file__).resolve().parent.parent
BOAT_DXF = PROJECT / "resources" / "asv_hull_design.dxf"
RESOURCE = PROJECT / "resources"
VRX_WATER = Path(__file__).with_name("vrx_water")
HARBOR = PROJECT.parent / "harbor_mesh_assets"
# Bits 0 and 1 are reserved by gz-rendering. Keep the boat and sea out of the
# depth pass: otherwise downward rays return the deck or a ring of water hits.
LIDAR_MASK = 1 << 2
NON_TARGET_FLAGS = 0x0FFFFFFF & ~LIDAR_MASK

# Paint colors, PBR roughness and metalness. SENSOR is the DXF's cabin glazing.
BOAT_PAINT = {
    "HULL": ((0.10, 0.26, 0.37), 0.40, 0.13),
    "ORANGE": ((1.0, 0.26, 0.035), 0.30, 0.03),
    "DECK": ((0.71, 0.79, 0.82), 0.62, 0.02),
    "CABIN": ((0.92, 0.94, 0.89), 0.38, 0.05),
    "SENSOR": ((0.07, 0.22, 0.26), 0.22, 0.22),
    "ANTENNA": ((0.24, 0.30, 0.33), 0.42, 0.34),
    "RADAR": ((0.97, 0.80, 0.41), 0.35, 0.10),
}
BEACONS = {
    "GoalBeaconWest": ("west", (0.88, 0.075, 0.055), (1.0, 0.32, 0.22)),
    "GoalBeaconEast": ("east", (0.035, 0.66, 0.24), (0.27, 1.0, 0.48)),
}
REEF_PAINT = ((0.24, 0.32, 0.34), (0.39, 0.43, 0.41), (0.56, 0.51, 0.40))


def dxf_faces(path):
    """Yield (layer, polygon) from the source's ASCII 3DFACE group codes."""
    with path.open(encoding="cp1252") as stream:
        face = None
        for code, value in zip(stream, stream):
            code, value = int(code), value.strip()
            if code == 0:
                if face is not None:
                    points = tuple(tuple(float(face[axis + i]) for axis in (10, 20, 30))
                                   for i in range(4))
                    yield face[8], points[:3] if points[2] == points[3] else points
                face = {} if value == "3DFACE" else None
            elif face is not None:
                face[code] = value


def obj_parts(path):
    """Read the project OBJs' positions and split their faces by source material."""
    vertices, parts = [], defaultdict(list)
    material = None
    with path.open(encoding="ascii") as stream:
        for line in stream:
            words = line.split()
            if not words:
                continue
            if words[0] == "v":
                vertices.append(tuple(map(float, words[1:4])))
            elif words[0] == "usemtl":
                material = words[1]
            elif words[0] == "f":
                parts[material].append(tuple(int(token.split("/", 1)[0]) - 1
                                             for token in words[1:]))
    return vertices, parts


def vector_text(values):
    return " ".join(f"{value:.10g}" for value in values)


def triangles(polygon):
    for i in range(1, len(polygon) - 1):
        yield polygon[0], polygon[i], polygon[i + 1]


def normal(a, b, c):
    ux, uy, uz = (b[i] - a[i] for i in range(3))
    vx, vy, vz = (c[i] - a[i] for i in range(3))
    return uy*vz - uz*vy, uz*vx - ux*vz, ux*vy - uy*vx


def write_obj(path, polygons, *, smooth=False):
    """Write one SDF-painted mesh, with explicit normals for Gazebo's OBJ loader."""
    vertices, faces, seen = {}, [], set()
    neighbors = defaultdict(list) if smooth else None
    for polygon in polygons:
        # The DXF often repeats a polygon in reverse order; SDF paints both sides.
        key = tuple(sorted(polygon))
        if key in seen:
            continue
        seen.add(key)
        for points in triangles(polygon):
            n = normal(*points)
            length = math.hypot(*n)
            if length == 0:
                continue
            unit = tuple(a / length for a in n)
            indices = tuple(vertices.setdefault(p, len(vertices) + 1) for p in points)
            faces.append((indices, unit))
            if neighbors is not None:
                for i in indices:
                    neighbors[i].append(unit)

    with path.open("w", encoding="ascii", newline="\n") as stream:
        stream.write(f"o {path.stem}\n")
        for point in vertices:
            stream.write(f"v {vector_text(point)}\n")
        if neighbors is None:
            for _, unit in faces:
                stream.write(f"vn {vector_text(unit)}\n")
            for index, (corners, _) in enumerate(faces, 1):
                stream.write("f " + " ".join(f"{i}//{index}" for i in corners) + "\n")
        else:
            # Smooth curved paintwork, but do not average across hard edges or
            # opposite windings where thin panels meet.
            for corners, unit in faces:
                for i in corners:
                    nearby = [n for n in neighbors[i] if sum(a*b for a, b in zip(n, unit)) > 0.707]
                    stream.write(f"vn {vector_text(map(sum, zip(*nearby)))}\n")
            for index, (corners, _) in enumerate(faces):
                stream.write("f " + " ".join(f"{i}//{3*index + j}"
                                             for j, i in enumerate(corners, 1)) + "\n")


def add(parent, tag, text=None, **attributes):
    element = ET.SubElement(parent, tag, attributes)
    if text is not None:
        element.text = str(text)
    return element


def pose(parent, *values):
    add(parent, "pose", vector_text(values))


def paint(visual, rgb, roughness, metalness, *, double_sided=False, emissive=None):
    material = add(visual, "material")
    add(material, "ambient", vector_text((*rgb, 1)))
    add(material, "diffuse", vector_text((*rgb, 1)))
    if double_sided:
        add(material, "double_sided", "true")
    if emissive is not None:
        add(material, "emissive", vector_text((*emissive, 1)))
    pbr = add(add(material, "pbr"), "metal")
    add(pbr, "roughness", roughness)
    add(pbr, "metalness", metalness)


def mesh_visual(link, assets, name, polygons, color, roughness, metalness, *,
                flags=None, cast_shadows=True, smooth=False, double_sided=False, emissive=None):
    filename = name + ".obj"
    write_obj(assets / filename, polygons, smooth=smooth)
    visual = add(link, "visual", name=name)
    mesh = add(add(visual, "geometry"), "mesh")
    # SDFormat resolves mesh paths relative to the SDF, even when the caller's
    # working directory is elsewhere. Do not percent-escape the Unicode path.
    add(mesh, "uri", f"{assets.name}/{filename}")
    if flags is not None:
        add(visual, "visibility_flags", flags)
    if not cast_shadows:
        add(visual, "cast_shadows", "false")
    paint(visual, color, roughness, metalness, double_sided=double_sided, emissive=emissive)


def boat(world, assets, course, scene_only):
    hull, start = course["hull"], course["start"]
    model = add(world, "model", name="asv")
    # Preserve the MRDF compass convention: north is zero, clockwise positive.
    yaw = math.pi / 2 - math.radians(start["heading_deg"])
    pose(model, *start["enu"], 0, 0, 0, yaw)
    link = add(model, "link", name="base_link")
    add(link, "gravity", "false")
    add(link, "kinematic", "true")
    if not scene_only:
        plant = add(model, "plugin", filename="libasv_gazebo.so", name="asv::PlantSystem")
        if "surge_mps" in start:
            add(plant, "initial_surge", start["surge_mps"])
        tuning = course.get("maneuvering", {})
        for name in ("Izz", "Yuudelta", "Nuudelta", "Nur", "Nrr"):
            if name in tuning:
                add(plant, name, tuning[name])

    sx = 2 * hull["half_length_m"] / 186.2598419
    sz = (hull["top_z_m"] - hull["bottom_z_m"]) / 78.7484283
    offset = (-5.84*sx, 0, hull["bottom_z_m"] + 23.85*sz)
    # The visual OBJ also contains 46 unreferenced collision vertices.
    # Use only face-referenced extrema for the visible length and centre.
    visible = 2 * hull["half_length_m"] / 185.997734
    fleet_mesh(link, assets, "asv_175_hull", (-5.8077736*visible, 0, offset[2]), (visible,)*3)
    fleet_mesh(link, assets, "asv_175_hull_collision", offset, (sx, sx, sz), True)

    sensor = add(link, "sensor", name="lidar", type="gpu_lidar")
    pose(sensor, 0, 0, hull["lidar_z_m"], 0, 0, 0)
    add(sensor, "topic", "/asv/lidar")
    add(sensor, "always_on", "true")
    add(sensor, "update_rate", 5)
    lidar = add(sensor, "lidar")
    scan = add(lidar, "scan")
    for axis, samples, lower, upper in (("horizontal", 720, -180, 180), ("vertical", 19, -24, 12)):
        axis_scan = add(scan, axis)
        add(axis_scan, "samples", samples)
        add(axis_scan, "resolution", 1)
        add(axis_scan, "min_angle", math.radians(lower))
        add(axis_scan, "max_angle", math.radians(upper))
    limits = add(lidar, "range")
    add(limits, "min", 0.15)
    add(limits, "max", 155)
    add(lidar, "visibility_mask", LIDAR_MASK)


def fleet_mesh(link, assets, name, offset, scale, collision=False):
    source = Path(__file__).with_name("fleet") / "assets"
    if name not in ("asv_175_hull", "asv_175_hull_collision") and source.resolve() != assets.resolve():
        for ext in ((".obj",) if collision else (".obj", ".mtl")):
            shutil.copyfile(source / (name+ext), assets / (name+ext))
    part = add(link, "collision" if collision else "visual", name=name)
    pose(part, *offset, 0, 0, 0)
    if not collision:
        add(part, "visibility_flags", NON_TARGET_FLAGS)
    mesh = add(add(part, "geometry"), "mesh")
    add(mesh, "uri", "assets/"+name+".obj")
    add(mesh, "scale", vector_text(scale))


def original_visual(link, assets, hull):
    parts = defaultdict(list)
    for layer, polygon in dxf_faces(BOAT_DXF):
        parts[layer].append(polygon)
    min_y, max_y = min(p[1] for f in parts["DECK"] for p in f), max(p[1] for f in parts["DECK"] for p in f)
    half_x = max(abs(p[0]) for f in parts["DECK"] for p in f)
    min_z = min(p[2] for f in parts["HULL"] for p in f)
    max_z = max(p[2] for f in parts["ANTENNA"] for p in f)
    mid_y = (max_y + min_y) / 2
    length_scale = 2 * hull["half_length_m"] / (max_y - min_y)
    width_scale = hull["half_width_m"] / half_x
    draft_scale = hull["bottom_z_m"] / min_z
    height_scale = hull["top_z_m"] / max_z

    def remap(point):
        x, y, z = point
        # The narrow end is +Y in the CAD file: rotate it to +X, keep Z up
        # and pin the drawing's z=0 to the simulated waterline.
        return length_scale*(y - mid_y), -width_scale*x, z*(height_scale if z >= 0 else draft_scale)

    for layer, (rgb, roughness, metalness) in BOAT_PAINT.items():
        mesh_visual(link, assets, "asv_" + layer.lower(),
                    (tuple(map(remap, polygon)) for polygon in parts[layer]),
                    rgb, roughness, metalness, flags=NON_TARGET_FLAGS,
                    smooth=layer in {"HULL", "ORANGE", "DECK"}, double_sided=True)

def static_link(world, name, x, y):
    model = add(world, "model", name=name)
    pose(model, x, y, 0, 0, 0, 0)
    add(model, "static", "true")
    return add(model, "link", name="body")


def obstacle(world, assets, spec):
    name, radius = spec["name"], spec["radius_m"]
    link = static_link(world, name, *spec["center_enu"])
    beacon = BEACONS.get(name)
    if beacon:
        side, color, lamp = beacon
        source = RESOURCE / "dual_beacon_goal" / f"{side}.obj"
    else:
        source = RESOURCE / "single_reef.obj"
    vertices, parts = obj_parts(source)
    # Fit the actual maximum vertex radius, not just the axis-aligned bounds.
    # Leave a tiny margin for OBJ serialization and single precision rendering.
    scale = 0.999999 * radius / max(math.hypot(x, y) for x, y, _ in vertices)
    vertices = [(x*scale, y*scale, z*scale) for x, y, z in vertices]
    low = min(p[2] for p in vertices)
    high = max(p[2] for p in vertices)
    collision = add(link, "collision", name="course_envelope")
    pose(collision, 0, 0, (low + high) / 2, 0, 0, 0)
    cylinder = add(add(collision, "geometry"), "cylinder")
    add(cylinder, "radius", radius)
    add(cylinder, "length", high - low)

    if beacon:
        palette = {"green": color, "lamp": lamp, "white": (0.91, 0.91, 0.80),
                   "metal": (0.45, 0.53, 0.55), "dark_green": tuple(c * 0.60 for c in color)}
        for material, faces in parts.items():
            glow = tuple(c * 0.32 for c in lamp) if material == "lamp" else None
            mesh_visual(link, assets, f"{name}_{material}",
                        (tuple(vertices[i] for i in face) for face in faces),
                        palette[material], 0.33, 0.10, emissive=glow)
    else:
        bands = [[], [], []]
        for faces in parts.values():
            for face in faces:
                polygon = tuple(vertices[i] for i in face)
                z = sum(p[2] for p in polygon) / len(polygon)
                bands[(z > 0.14*high) + (z > 0.54*high)].append(polygon)
        for i, (polygons, rgb) in enumerate(zip(bands, REEF_PAINT)):
            mesh_visual(link, assets, f"{name}_stone_{i}", polygons, rgb, 0.92, 0)


def web_obstacles(world, assets, course, reef_base, prototypes):
    """Build reusable local-frame prototypes even when the saved scene is empty."""
    from coast import BUOYS, BUOY_COLORS, buoy_faces, ISLAND_LAYOUT

    positions = {m.get("name"): ISLAND_LAYOUT[m.get("name")][:2] for m in prototypes}
    for spec in course["obstacles"]:
        positions[spec["name"]] = spec["center_enu"]
        obstacle(prototypes, assets, dict(spec, center_enu=(0, 0)))
    positions.update({f"Buoy{i}": xy for i, xy in enumerate(BUOYS, 1)})
    link = static_link(prototypes, "Buoy", 0, 0)
    collision = add(link, "collision", name="buoy_envelope")
    pose(collision, 0, 0, .5, 0, 0, 0)
    cylinder = add(add(collision, "geometry"), "cylinder")
    add(cylinder, "radius", 1)
    add(cylinder, "length", 2.3)
    for key, faces in buoy_faces().items():
        mesh_visual(link, assets, "buoy_"+key, faces, BUOY_COLORS[key], .84, 0,
                    flags=NON_TARGET_FLAGS | LIDAR_MASK, double_sided=True)
    models = {m.get("name"): m for m in prototypes}
    if reef_base is not None and "Reef" in models:
        models["Reef"].find("link").append(reef_base)
    station = os.environ.get("ASV_STATION_DIR")
    if station:
        templates = Path(station) / "templates"
        templates.mkdir(exist_ok=True, parents=True)
        for kind, prototype in models.items():
            root = ET.Element("sdf", version="1.10")
            root.append(deepcopy(prototype))
            for uri in root.iter():
                if uri.tag in ("uri", "albedo_map", "normal_map"):
                    uri.text = (assets.parent / uri.text).resolve().as_posix()
            ET.indent(root)
            ET.ElementTree(root).write(templates / (kind+".sdf"), encoding="utf-8",
                                       xml_declaration=True)
        saved = Path(station) / "objects.json"
        if os.environ.get("MARINE_KEY") != "export" and saved.is_file():
            positions = json.loads(saved.read_text(encoding="utf-8-sig"))
    if not isinstance(positions, dict):
        raise ValueError("objects.json must be an object of ENU coordinate pairs")
    for name, xy in positions.items():
        kind = re.sub(r"[0-9]+$", "", name)
        if kind not in models or not isinstance(xy, (list, tuple)) or len(xy) != 2 or not all(
                type(n) in (int, float) and math.isfinite(n) for n in xy):
            raise ValueError(f"Invalid station object or position: {name}")
        instance = deepcopy(models[kind])
        instance.set("name", name)
        instance.find("pose").text = vector_text((*xy, 0, 0, 0, 0))
        world.append(instance)


def ocean_mesh(path, span):
    """Keep the course densely tessellated and extend to the horizon without a seam."""
    half = max(240., 2.3 * span)
    step = half / 80
    outer = (half + 40, half + 100, half + 240, half + 500,
             half + 900, half + 1700, half + 3200, half + 5200)
    axis = [*(-p for p in reversed(outer)), *(step*i for i in range(-80, 81)), *outer]
    size = len(axis)
    with path.open("w", encoding="ascii") as mesh:
        for y in axis:
            for x in axis:
                mesh.write(f"v {x:.5f} {y:.5f} 0\nvt {x/3000+.5:.7f} {y/3000+.5:.7f}\n")
        for row in range(size-1):
            for col in range(size-1):
                i = row*size + col + 1
                mesh.write("f " + " ".join(f"{j}/{j}" for j in (i, i+1, i+size+1, i+size)) + "\n")


def sea(world, assets, x, y, span):
    link = static_link(world, "water", x, y)
    wave = add(link, "visual", name="vrx_ocean")
    add(wave, "visibility_flags", NON_TARGET_FLAGS)
    add(wave, "cast_shadows", "false")
    ocean_mesh(assets / "ocean.obj", span)
    add(add(add(wave, "geometry"), "mesh"), "uri", "assets/ocean.obj")
    paint(wave, (0.04, 0.14, 0.20), 0.38, 0)

    # VRX coast_waves shaders and textures, bound by Gazebo Harmonic instead of
    # WaveVisual. This is render-only: no collision or wave forces on the ASV.
    plugin = add(wave, "plugin", filename="gz-sim-shader-param-system",
                 name="gz::sim::systems::ShaderParam")
    shader = add(plugin, "shader", language="glsl")
    for stage, suffix in (("vertex", "vs"), ("fragment", "fs")):
        filename = f"GerstnerWaves_{suffix}_330.glsl"
        shutil.copyfile(VRX_WATER / filename, assets / filename)
        add(shader, stage, f"assets/{filename}")

    def bind(stage, name, kind=None, value=None, arg=None):
        param = add(plugin, "param")
        add(param, "shader", stage)
        add(param, "name", name)
        for key, entry in (("type", kind), ("value", value), ("arg", arg)):
            if entry is not None:
                add(param, key, entry)

    for key in ("worldviewproj_matrix", "camera_position_object_space"):
        bind("vertex", key)
    bind("vertex", "t", "float", "TIME")
    bind("vertex", "Nwaves", "int", 3)
    bind("vertex", "rescale", "float", 0.19)
    bind("vertex", "tau", "float", 1.8)
    # Three modest, oblique swells; speed follows the deep-water dispersion law.
    wavelengths = (39, 24, 61)
    k = [math.tau / length for length in wavelengths]
    for name, values in (("amplitude", (.04, .016, .028)), ("wavenumber", k),
                         ("omega", (math.sqrt(9.81*v) for v in k)),
                         ("steepness", (.38, .25, .19)),
                         ("bumpScale", (75, 75)), ("bumpSpeed", (.008, .005))):
        bind("vertex", name, "float_array", vector_text(values))
    for i, angle in enumerate((18, 65, -32)):
        angle = math.radians(angle)
        bind("vertex", f"dir{i}", "float_array", vector_text((math.cos(angle), math.sin(angle))))

    bind("fragment", "hdrMultiplier", "float", .43)
    bind("fragment", "fresnelPower", "float", 4.5)
    bind("fragment", "shallowColor", "float_array", "0.035 0.18 0.23 1")
    bind("fragment", "deepColor", "float_array", "0.018 0.08 0.14 1")
    for name, kind, filename, arg in (("bumpMap", "texture", "wave_normals.dds", None),
                                       ("cubeMap", "texture_cube", "skybox_lowres.dds", 1)):
        shutil.copyfile(VRX_WATER / filename, assets / filename)
        bind("fragment", name, kind, f"assets/{filename}", arg)


def harbor_backdrop(world, assets):
    # Place the existing colored quay behind the gate. Scenery never enters
    # Gazebo's collision system, the LiDAR depth pass, or the scored obstacles.
    link = static_link(world, "harbor_backdrop", *QUAY_POSITION)
    vertices, groups = obj_parts(HARBOR / "harbor.obj")
    palette = {}
    for line in (HARBOR / "harbor.mtl").read_text(encoding="ascii").splitlines():
        words = line.split()
        if not words:
            continue
        if words[0] == "newmtl":
            key = words[1]
        elif words[0] == "Kd":
            palette[key] = tuple(float(v)**2.2 for v in words[1:4])
    for key, faces in groups.items():
        mesh_visual(link, assets, "quay_"+key,
                    (tuple(vertices[i] for i in face) for face in faces),
                    palette[key], .78, .12, flags=NON_TARGET_FLAGS, double_sided=True)


def overview(world, course, x, y, span):
    start_x, start_y = course["start"]["enu"]
    finish_x, finish_y = course["route"]["finish"]
    yaw = math.atan2(finish_y - start_y, finish_x - start_x) + math.radians(10)
    distance = 1.64 * span
    pitch = math.radians(14)
    plan = distance * math.cos(pitch)
    camera = vector_text((x-plan*math.cos(yaw), y-plan*math.sin(yaw),
                          2 + distance*math.sin(pitch), 0, pitch, yaw))
    gui = add(world, "gui", fullscreen="0")
    view = add(gui, "plugin", filename="MinimalScene", name="3D View")
    view_properties = add(view, "gz-gui")
    add(view_properties, "title", "3D View")
    add(view_properties, "property", "false", type="bool", key="showTitleBar")
    add(view_properties, "property", "docked", type="string", key="state")
    add(view, "engine", "ogre2")
    add(view, "scene", "scene")
    add(view, "camera_pose", camera)
    clip = add(view, "camera_clip")
    add(clip, "near", .25)
    add(clip, "far", 4500)
    for filename, name in (("GzSceneManager", "Scene Manager"),
                           ("InteractiveViewControl", "Orbit camera"),
                           ("WorldControl", "World control")):
        plugin = add(gui, "plugin", filename=filename, name=name)
        properties = add(plugin, "gz-gui")
        add(properties, "property", "false", type="bool", key="showTitleBar")
        add(properties, "property", "false", type="bool", key="resizable")
        add(properties, "property", "floating", type="string", key="state")
        if filename == "WorldControl":
            add(properties, "property", 72, type="double", key="height")
            add(properties, "property", 121, type="double", key="width")
            add(properties, "property", 1, type="double", key="z")
            anchors = add(properties, "anchors", target="3D View")
            for edge in ("left", "bottom"):
                add(anchors, "line", own=edge, target=edge)
            add(plugin, "play_pause", "true")
            add(plugin, "step", "true")
            add(plugin, "service", "/world/asv_demo/control")
            add(plugin, "stats_topic", "/world/asv_demo/stats")
        else:
            for size in ("width", "height"):
                add(properties, "property", 5, type="double", key=size)


def generate(course, output, scene_only):
    assets = output / "assets"
    stage_asv_assets(assets)
    sdf = ET.Element("sdf", version="1.10")
    world = add(sdf, "world", name="asv_demo")
    physics = add(world, "physics", name="asv_step", type="ignored")
    add(physics, "max_step_size", 0.02)
    station = bool(os.environ.get("ASV_STATION_DIR"))
    add(physics, "real_time_factor", 1 if station else 3)
    add(physics, "real_time_update_rate", 50 if station else 150)
    for system, library in (("Physics", "physics"), ("Sensors", "sensors"),
                            ("SceneBroadcaster", "scene-broadcaster"), ("UserCommands", "user-commands")):
        plugin = add(world, "plugin", filename=f"gz-sim-{library}-system",
                     name=f"gz::sim::systems::{system}")
        if system == "Sensors":
            add(plugin, "render_engine", "ogre2")
    scene = add(world, "scene")
    add(scene, "sky")
    add(scene, "ambient", "0.54 0.60 0.66 1")
    add(scene, "background", "0.62 0.77 0.85 1")
    add(scene, "grid", "false")
    sun = add(world, "light", name="sun", type="directional")
    add(sun, "cast_shadows", "true")
    add(sun, "diffuse", "1 0.94 0.84 1")
    add(sun, "specular", "0.28 0.28 0.27 1")
    add(sun, "direction", "-0.42 0.30 -0.86")

    points = [course["start"]["enu"], *course["route"]["waypoints"], course["route"]["finish"],
              *(spec["center_enu"] for spec in course["obstacles"])]
    east, north = zip(*points)
    x, y = (min(east) + max(east)) / 2, (min(north) + max(north)) / 2
    span = max(40, max(math.hypot(px - x, py - y) for px, py in points))
    overview(world, course, x, y, span)
    sea(world, assets, x, y, span)
    harbor_backdrop(world, assets)
    web = "MARINE_KEY" in os.environ
    island_models = ET.Element("sdf", version="1.10") if web else None
    if not web:
        for spec in course["obstacles"]:
            obstacle(world, assets, spec)
    boat(world, assets, course, scene_only)
    ship = static_link(world, "moored_ship", *MOORED_SHIP)
    # Reference lengths are the longitudinal spans of the source meshes.
    lengths = course["vessel_lengths_m"]
    yacht = lengths["moored_ship"] / 85.6
    fleet_mesh(ship, assets, "ship", (-42.8*yacht, 0, .85*yacht), (yacht,)*3)
    uuv = lengths["surfaced_submarine"] / 19.033273
    sub = static_link(world, "surfaced_submarine", *SUBMARINE)
    for part in ("submarine_body", "submarine_blade"):
        fleet_mesh(sub, assets, part, (0, 0, -.55), (uuv,)*3)
    if output.resolve() != (Path(__file__).parent / "fleet").resolve():
        from sailboat import build_sailboat
        sail = static_link(world, "sailboat", *SAILBOAT)
        build_sailboat(sail, assets, mesh_visual, NON_TARGET_FLAGS)
        for mesh in sail.findall("visual/geometry/mesh"):
            add(mesh, "scale", vector_text((lengths["sailboat"] / 14.908,)*3))
        from coast import populate
        populate(world, assets, static_link, mesh_visual, NON_TARGET_FLAGS,
                 separate_buoys=web, island_models=island_models)
    reef_base = None
    if station:
        from underwater import populate as seabed
        reef_base = seabed(world, assets, separate_reef=web, island_models=island_models)
        sub_model = world.find("model[@name='surfaced_submarine']")
        sub_model.find("pose").text = "-47 -92 -0.55 0 0 0"
        for visual in sub.findall("visual"):
            visual.find("pose").text = "0 0 0 0 0 0"
        world.append(ET.fromstring("""<model name="shore_camera"><static>true</static>
          <pose>-47 -126 -3 0 0 1.570796</pose><link name="body">
          <sensor name="viewer" type="camera"><always_on>true</always_on>
          <update_rate>16</update_rate><topic>/shore_view</topic>
          <camera><horizontal_fov>1.05</horizontal_fov><image><width>960</width>
          <height>540</height></image><clip><near>0.2</near><far>4500</far></clip>
          </camera></sensor></link></model>"""))
    if web:
        web_obstacles(world, assets, course, reef_base, island_models)
    ET.indent(sdf)
    world_path = output / "asv_demo.sdf"
    ET.ElementTree(sdf).write(world_path, encoding="utf-8", xml_declaration=True)
    return world_path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--course", required=True, type=Path, help="course JSON")
    parser.add_argument("--output", required=True, type=Path, help="output directory")
    parser.add_argument("--scene-only", action="store_true", help="omit the plant plugin for scene previews")
    args = parser.parse_args()
    course = json.loads(args.course.read_text(encoding="utf-8"))
    print(generate(course, args.output.resolve(), args.scene_only))


if __name__ == "__main__":
    main()

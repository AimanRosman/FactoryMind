#!/usr/bin/env python3
"""Convert the supplied Gaussian PLY assets to the standard 32-byte .splat format.

Usage:
    python scripts/convert-splats.py /path/to/model-directory
    python scripts/convert-splats.py /workspace/attachments

Sources are searched recursively and never changed. No third-party Python packages
are required. Positions remain in the original Z-up coordinate system; the
manifest records the rotation needed by @react-three/drei's Splat component.
Each splat stores xyz and exp(log scale) as float32, SH-DC RGB and sigmoid opacity
as uint8, and a normalized wxyz quaternion quantized to uint8.
"""

import argparse
import hashlib
import json
import math
from pathlib import Path
import struct

SH_C0 = 0.28209479177387814
NAMES = {
    0: "Conveyor belt",
    1: "Guided conveyor",
    2: "Motor & gearbox",
    3: "Status tower light",
    4: "Sorting gate",
    5: "Inspection camera",
    6: "Controller enclosure",
    7: "Emergency stop",
    8: "Conveyor roller",
    9: "Support frame",
    10: "Safety barrier",
    11: "Good product box",
    12: "Defective product box",
    13: "Accepted-product bin",
    14: "Rejected-product bin",
}
REQUIRED = ["x", "y", "z", "f_dc_0", "f_dc_1", "f_dc_2", "opacity", "scale_0", "scale_1", "scale_2", "rot_0", "rot_1", "rot_2", "rot_3"]


def u8(value):
    return max(0, min(255, round(value)))


def sigmoid(value):
    if value >= 0:
        return 1.0 / (1.0 + math.exp(-value))
    exp_value = math.exp(value)
    return exp_value / (1.0 + exp_value)


def bounds_dict(lower, upper):
    return {
        "min": [round(v, 7) for v in lower],
        "max": [round(v, 7) for v in upper],
        "size": [round(upper[i] - lower[i], 7) for i in range(3)],
    }


def convert(path, output_dir):
    index = int(path.stem.split("_")[-1])
    fields = []
    count = None
    with path.open("rb") as source:
        if source.readline().strip() != b"ply":
            raise ValueError(f"{path.name}: missing PLY signature")
        if source.readline().strip() != b"format binary_little_endian 1.0":
            raise ValueError(f"{path.name}: only little-endian binary PLY is supported")
        while True:
            raw_line = source.readline()
            if not raw_line:
                raise ValueError(f"{path.name}: truncated PLY header")
            line = raw_line.decode("ascii").strip()
            if line == "end_header":
                break
            if line.startswith("element vertex "):
                count = int(line.split()[-1])
            elif line.startswith("property float "):
                fields.append(line.split()[-1])
            elif line.startswith("property ") or line.startswith("element "):
                raise ValueError(f"{path.name}: unsupported header declaration: {line}")
        if count is None or count < 1 or not all(field in fields for field in REQUIRED):
            raise ValueError(f"{path.name}: Gaussian splat vertex schema not found")
        payload = source.read()

    record = struct.Struct("<" + "f" * len(fields))
    if len(payload) != count * record.size:
        raise ValueError(f"{path.name}: vertex count does not match binary payload")
    field_indices = {field: fields.index(field) for field in REQUIRED}
    lower, upper = [math.inf] * 3, [-math.inf] * 3
    output = bytearray(count * 32)
    for i, row in enumerate(record.iter_unpack(payload)):
        if not all(math.isfinite(v) for v in row):
            raise ValueError(f"{path.name}: nonfinite vertex {i}")
        get = lambda field: row[field_indices[field]]
        position = [get(axis) for axis in ("x", "y", "z")]
        scale = [math.exp(get(f"scale_{j}")) for j in range(3)]
        color = [u8((0.5 + SH_C0 * get(f"f_dc_{j}")) * 255) for j in range(3)]
        opacity = u8(sigmoid(get("opacity")) * 255)
        quaternion = [get(f"rot_{j}") for j in range(4)]
        length = math.sqrt(sum(q * q for q in quaternion))
        if length <= 1e-12:
            raise ValueError(f"{path.name}: zero quaternion at vertex {i}")
        rotation = [u8(q / length * 128 + 128) for q in quaternion]
        struct.pack_into("<6f8B", output, i * 32, *position, *scale, *color, opacity, *rotation)
        for j in range(3):
            lower[j] = min(lower[j], position[j])
            upper[j] = max(upper[j], position[j])

    destination = output_dir / f"{path.stem}.splat"
    destination.write_bytes(output)
    # The assembled line has many repeated components. Keep a bounded preview
    # density for its overview; the component inspector loads the full original.
    # Deterministic stratified sampling preserves coverage over the source order.
    preview_count = min(count, 6000)
    preview = bytearray(preview_count * 32)
    footprint = max(1.0, math.sqrt(count / preview_count) * 0.9)
    for j in range(preview_count):
        source_index = min(count - 1, int((j + 0.5) * count / preview_count))
        preview[j * 32:(j + 1) * 32] = output[source_index * 32:(source_index + 1) * 32]
        original_scales = struct.unpack_from("<3f", preview, j * 32 + 12)
        struct.pack_into("<3f", preview, j * 32 + 12, *(v * footprint for v in original_scales))
    preview_destination = output_dir / f"{path.stem}.preview.splat"
    preview_destination.write_bytes(preview)
    # Drei's loader maps raw (x,y,z) to (x,-y,-z). A +PI/2 X rotation then
    # produces Three world (x,z,-y), preserving the original asset upright.
    world_min = [lower[0], lower[2], -upper[1]]
    world_max = [upper[0], upper[2], -lower[1]]
    print(f"{path.name}: {count:,} splats -> {destination.name} ({len(output):,} bytes)")
    return {
        "id": path.stem,
        "index": index,
        "name": NAMES.get(index, f"Component {index + 1}"),
        "src": f"/models/{destination.name}",
        "previewSrc": f"/models/{preview_destination.name}",
        "previewSplats": preview_count,
        "splatCount": count,
        "bytes": len(output),
        "sourceFile": path.name,
        "sourceSha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "bounds": bounds_dict(lower, upper),
        "worldBounds": bounds_dict(world_min, world_max),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Directory containing object_*.ply, searched recursively")
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "public" / "models")
    args = parser.parse_args()
    sources = sorted(args.source.rglob("object_*.ply"), key=lambda path: int(path.stem.split("_")[-1]))
    if not sources:
        parser.error("No object_*.ply assets found")
    if len({path.stem for path in sources}) != len(sources):
        parser.error("Duplicate object filenames found; provide a unique source directory")
    args.output.mkdir(parents=True, exist_ok=True)
    models = [convert(path, args.output) for path in sources]
    manifest = {
        "format": "gaussian-splat",
        "bytesPerSplat": 32,
        "sourceUpAxis": "Z",
        "dreiRotation": [math.pi / 2, 0, 0],
        "coordinates": "Independently normalized component-local coordinates; not an assembled scene.",
        "totalSplats": sum(model["splatCount"] for model in models),
        "totalBytes": sum(model["bytes"] for model in models),
        "models": models,
    }
    (args.output / "models.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Saved {len(models)} components, {manifest['totalSplats']:,} splats total.")


if __name__ == "__main__":
    main()

"""Clover mark: a four-petal flower, built once as a 3D model and rendered to the app's images.

    python build_clover.py            (needs numpy and Pillow; writes next to this file)

One height function (`height`) describes the flower: a smooth union of four heart-shaped
petals, each inflated like a pillow, with a small round centre. The GLB is a mesh of that
surface; the PNGs are a face-on render of the same function (clay material, soft light), so
model and pictures always agree. Colours come from the app's brand gradient (palettes.ts).
"""
from __future__ import annotations

import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

OUT = Path(__file__).parent
ROSE = np.array([240, 50, 110], float)  # gradientStart
VIOLET = np.array([139, 92, 246], float)  # gradientEnd
GOLD = np.array([255, 213, 107], float)

PETAL_AXIS = 0.43  # distance of a petal's centre from the middle
PETAL_RU, PETAL_RV = 0.36, 0.30  # petal half-length / half-width
BLEND = 0.09  # smooth-union radius: the webbing between petals
INFLATE = 0.30  # distance over which a petal rises to full height
H = 0.30  # petal height
CENTRE_R = 0.125  # radius of the centre bead
ANGLES = np.deg2rad([45, 135, 225, 315])  # petals point to the corners, like a clover


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def ellipse_sdf(u, v, ru, rv):
    """Approximate signed distance to an ellipse (inside negative)."""
    k0 = np.sqrt((u / ru) ** 2 + (v / rv) ** 2)
    return (k0 - 1.0) * min(ru, rv)  # smooth everywhere (the exact formula pinches at the centre)


def petal_sdfs(x, y):
    """Signed distance to each of the four petals (inside negative)."""
    out = []
    for a in ANGLES:
        ca, sa = np.cos(a), np.sin(a)
        u = (x * ca + y * sa) - PETAL_AXIS
        v = -x * sa + y * ca
        petal = ellipse_sdf(u, v, PETAL_RU, PETAL_RV)
        notch = 0.07 - np.hypot(u - PETAL_RU * 0.97, v)  # a soft dent at the tip: the heart shape
        out.append(smax(petal, notch, 0.11))
    return out


def shape_sdf(x, y):
    """Signed distance to the four-petal outline (inside negative)."""
    d = np.full(x.shape, 1e3)
    for p in petal_sdfs(x, y):
        d = smin(d, p, BLEND)
    return d


def pillow(depth, reach, top):
    t = np.clip(depth / reach, 0, 1)
    return top * np.sqrt(1 - (1 - t) ** 2)


def height(x, y):
    """Surface height and the outline distance. Each petal is its own dome; creases form where they meet."""
    sdf = shape_sdf(x, y)
    z = pillow(np.maximum(-sdf, 0.0), INFLATE * 1.4, H * 0.62)  # the web under and between the petals
    for p in petal_sdfs(x, y):
        z = smax(z, pillow(np.maximum(-p, 0.0), INFLATE, H), 0.045)
    return np.where(sdf < 0, z, 0.0), sdf


def centre_height(x, y):
    r2 = x**2 + y**2
    return np.where(r2 < CENTRE_R**2, np.sqrt(np.maximum(CENTRE_R**2 - r2, 0)), -1.0)


def base_colour(x, y):
    t = np.clip(((-x + y) * 0.5 + 0.55) / 1.1, 0, 1)[..., None]  # top-left rose to bottom-right violet
    return ROSE * (1 - t) + VIOLET * t


# ───────────────────────── face-on render ─────────────────────────


def blur(a, radius):
    img = Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8))
    return np.asarray(img.filter(ImageFilter.GaussianBlur(radius)), float) / 255


def render(size=1024, ss=2, span=0.98):
    """Face-on clay render. Returns float RGBA (size x size x 4, 0..1) with a transparent ground."""
    n = size * ss
    xs = (np.arange(n) + 0.5) / n * 2 * span - span
    x, y = np.meshgrid(xs, -xs)
    z, sdf = height(x, y)
    zc = centre_height(x, y)
    top = z + 0.02
    on_centre = (zc >= 0) & (z + zc * 0.9 > z - 1)  # the bead sits on the surface
    z0 = float(height(np.array([0.0]), np.array([0.0]))[0][0])
    zc_top = np.where(zc >= 0, H * 0.62 + zc, -1)  # the bead sits above the petals' meeting point
    use_centre = zc_top > z + 0.0
    zs = np.where(use_centre, zc_top, z)
    inside = (sdf < 0) | use_centre

    px = 2 * span / n
    gy, gx = np.gradient(zs, px)
    gx = np.clip(gx, -30, 30)
    gy = np.clip(gy, -30, 30)
    nrm = np.stack([-gx, gy, np.ones_like(gx)], -1)
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)

    col = base_colour(x, y)
    col = np.where(use_centre[..., None], GOLD, col)

    key = np.array([-0.45, 0.62, 0.64]); key /= np.linalg.norm(key)
    fill = np.array([0.55, -0.35, 0.60]); fill /= np.linalg.norm(fill)
    ndl = np.clip((nrm @ key) * 0.85 + 0.15, 0, 1)  # wrapped diffuse: soft, clay-like
    ndf = np.clip(nrm @ fill, 0, 1)
    half = key + np.array([0, 0, 1.0]); half /= np.linalg.norm(half)
    spec = np.clip(nrm @ half, 0, 1) ** 70
    fres = (1 - nrm[..., 2]) ** 2.2

    # cavities: darker where the surface lies below its own blur (between petals, around the bead)
    zn = zs / max(zs.max(), 1e-6)
    cavity = np.clip(blur(zn, 7 * ss) - zn, 0, 1)
    ao = 1 - np.clip(cavity * 4.2, 0, 0.55)

    lit = col * (0.34 + 0.78 * ndl[..., None]) * ao[..., None]
    lit += np.array([200, 190, 255]) * 0.22 * ndf[..., None] * ao[..., None] * 0.45  # cool fill
    lit += 255 * spec[..., None] * 0.55
    lit += np.array([255, 170, 210]) * fres[..., None] * 0.16  # warm rim
    rgb = np.clip(lit, 0, 255) / 255

    # soft edge from the signed distance (anti-aliased by the supersampling as well)
    alpha = inside.astype(float)
    img = np.dstack([rgb, alpha])
    # downsample with premultiplied alpha
    img[..., :3] *= img[..., 3:4]
    img = img.reshape(size, ss, size, ss, 4).mean((1, 3))
    a = img[..., 3:4]
    img[..., :3] = np.where(a > 1e-4, img[..., :3] / np.maximum(a, 1e-4), 0)
    return img


def to_image(rgba):
    return Image.fromarray((np.clip(rgba, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")


def with_shadow(flower: Image.Image, offset=(0.0, 0.035), blur_px=0.028, strength=0.32, tint=(120, 40, 90)):
    w = flower.width
    a = np.asarray(flower.split()[3], float) / 255
    shadow = np.roll(a, int(offset[1] * w), axis=0)
    shadow = np.roll(shadow, int(offset[0] * w), axis=1)
    s = Image.fromarray((shadow * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur_px * w))
    layer = Image.new("RGBA", flower.size, tint + (0,))
    layer.putalpha(s.point(lambda v: int(v * strength)))
    return Image.alpha_composite(layer, flower)


def place(flower: Image.Image, canvas: int, scale: float, background=None, circle=False):
    """Flower scaled to `scale` of the canvas, centred, on a background (colour/RGBA image) or transparent."""
    base = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0)) if background is None else background.copy()
    side = int(canvas * scale)
    f = flower.resize((side, side), Image.LANCZOS)
    base.alpha_composite(f, ((canvas - side) // 2, (canvas - side) // 2))
    if circle:
        mask = Image.new("L", (canvas * 4, canvas * 4), 0)
        from PIL import ImageDraw

        ImageDraw.Draw(mask).ellipse((0, 0, canvas * 4 - 1, canvas * 4 - 1), fill=255)
        base.putalpha(mask.resize((canvas, canvas), Image.LANCZOS))
    return base


def gradient_bg(size, c0, c1):
    t = (np.add.outer(np.arange(size), np.arange(size)) / (2 * (size - 1)))[..., None]
    arr = np.array(c0, float) * (1 - t) + np.array(c1, float) * t
    return Image.fromarray(np.dstack([arr, np.full((size, size, 1), 255.0)]).astype(np.uint8), "RGBA")


# ───────────────────────── GLB model ─────────────────────────


def build_mesh(grid=260, span=0.98):
    xs = np.linspace(-span, span, grid)
    x, y = np.meshgrid(xs, xs)
    z, sdf = height(x, y)
    inside = sdf < 0.004
    vid = -np.ones(x.shape, int)
    idx = np.argwhere(inside)
    vid[inside] = np.arange(len(idx))
    px, py, pz = x[inside], y[inside], z[inside]
    verts = np.stack([px, py, pz], 1)
    tris = []
    for i in range(grid - 1):
        for j in range(grid - 1):
            q = [vid[i, j], vid[i, j + 1], vid[i + 1, j + 1], vid[i + 1, j]]
            if all(v >= 0 for v in q):
                tris.append([q[0], q[1], q[2]])
                tris.append([q[0], q[2], q[3]])
    tris = np.array(tris, np.uint32)
    # back face: a flat, slightly shrunken copy would be nicer, but a thin skirt keeps it closed enough to view
    return verts, tris


def sphere_mesh(radius, centre, nu=48, nv=24):
    verts, tris = [], []
    for j in range(nv + 1):
        th = np.pi / 2 * j / nv  # upper hemisphere
        for i in range(nu):
            ph = 2 * np.pi * i / nu
            verts.append([centre[0] + radius * np.sin(th) * np.cos(ph), centre[1] + radius * np.sin(th) * np.sin(ph), centre[2] + radius * np.cos(th)])
    for j in range(nv):
        for i in range(nu):
            a, b = j * nu + i, j * nu + (i + 1) % nu
            c, d = (j + 1) * nu + i, (j + 1) * nu + (i + 1) % nu
            tris += [[a, c, b], [b, c, d]]
    return np.array(verts), np.array(tris, np.uint32)


def normals(verts, tris):
    n = np.zeros_like(verts)
    f = np.cross(verts[tris[:, 1]] - verts[tris[:, 0]], verts[tris[:, 2]] - verts[tris[:, 0]])
    for k in range(3):
        np.add.at(n, tris[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def write_glb(path: Path):
    pv, pt = build_mesh()
    cz = H * 0.78 + 0.10 * 0.0  # bead rests on the middle of the flower
    mid_z = float(height(np.array([0.0]), np.array([0.0]))[0][0])
    sv, st = sphere_mesh(CENTRE_R, (0, 0, H * 0.62))
    colours = (base_colour(pv[:, 0], pv[:, 1]) / 255).astype(np.float32)

    prims = []
    blob = bytearray()
    views, accs = [], []

    def add(arr, comp, typ, target, mn=None, mx=None):
        nonlocal blob
        while len(blob) % 4:
            blob.append(0)
        off = len(blob)
        blob += arr.tobytes()
        views.append({"buffer": 0, "byteOffset": off, "byteLength": arr.nbytes, "target": target})
        acc = {"bufferView": len(views) - 1, "componentType": comp, "count": len(arr), "type": typ}
        if mn is not None:
            acc["min"], acc["max"] = mn, mx
        accs.append(acc)
        return len(accs) - 1

    def prim(v, t, c, material):
        v = v.astype(np.float32)
        n = normals(v, t).astype(np.float32)
        attrs = {
            "POSITION": add(v, 5126, "VEC3", 34962, v.min(0).tolist(), v.max(0).tolist()),
            "NORMAL": add(n, 5126, "VEC3", 34962),
        }
        if c is not None:
            attrs["COLOR_0"] = add(c.astype(np.float32), 5126, "VEC3", 34962)
        idx = add(t.astype(np.uint32).reshape(-1), 5125, "SCALAR", 34963)
        prims.append({"attributes": attrs, "indices": idx, "material": material})

    prim(pv, pt, colours, 0)
    prim(sv, st, None, 1)
    gltf = {
        "asset": {"version": "2.0", "generator": "build_clover.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        # glTF is Y-up: the flower faces +Z in the source, so turn it to face the viewer's +Z with Y up as built
        "nodes": [{"mesh": 0, "name": "Clover"}],
        "meshes": [{"name": "Clover", "primitives": prims}],
        "materials": [
            {"name": "Petals", "pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0.0, "roughnessFactor": 0.38}},
            {"name": "Centre", "pbrMetallicRoughness": {"baseColorFactor": [1.0, 0.83, 0.42, 1], "metallicFactor": 0.0, "roughnessFactor": 0.30}},
        ],
        "accessors": accs,
        "bufferViews": views,
        "buffers": [{"byteLength": len(blob)}],
    }
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    while len(blob) % 4:
        blob.append(0)
    total = 12 + 8 + len(js) + 8 + len(blob)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        f.write(struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))
    return len(pv) + len(sv), len(pt) + len(st)


def main():
    hero = render(1024, 2)
    flower = to_image(hero)
    flower.save(OUT / "clover-mark.png")  # transparent, no shadow: logo use

    shaded = with_shadow(flower)
    avatar_bg = Image.new("RGBA", (1024, 1024), (253, 241, 245, 255))  # primarySoft
    place(shaded, 1024, 0.74, avatar_bg).resize((512, 512), Image.LANCZOS).save(OUT / "clover-avatar.png")

    icon_bg = gradient_bg(1024, (255, 244, 248), (238, 240, 255))  # pale rose to pale indigo
    place(shaded, 1024, 0.80, icon_bg).convert("RGB").save(OUT / "icon.png")
    place(shaded, 1024, 0.58).save(OUT / "adaptive-icon.png")  # Android foreground: inside the 66% safe zone
    place(shaded, 1024, 0.62).save(OUT / "splash-icon.png")
    place(flower, 256, 0.92, gradient_bg(256, (255, 244, 248), (238, 240, 255))).resize((256, 256), Image.LANCZOS).save(OUT.parent / "favicon.png")

    verts, tris = write_glb(OUT / "clover.glb")
    print(f"clover.glb: {verts} vertices, {tris} triangles, {(OUT / 'clover.glb').stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()

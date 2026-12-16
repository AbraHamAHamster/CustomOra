"""Build the Customora token from paths sampled from public/customora.svg."""

import math, json, bpy, os, bmesh
from mathutils import Vector
from math import sin, cos, pi

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.samples = int(os.getenv("SAMPLES", "44"))
sc.cycles.use_denoising = False
sc.cycles.max_bounces = 5
sc.cycles.diffuse_bounces = 2
sc.cycles.sample_clamp_indirect = 2.0
sc.cycles.blur_glossy = 1
sc.cycles.use_adaptive_sampling = True
sc.cycles.adaptive_threshold = 0.048
sc.cycles.glossy_bounces = 4
sc.render.resolution_x = sc.render.resolution_y = int(os.getenv("SIDE", "1120"))
sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = "PNG"
sc.render.film_transparent = True
sc.render.image_settings.color_mode = "RGBA"
sc.view_settings.view_transform = "AgX"
sc.view_settings.look = "AgX - Medium High Contrast"
sc.render.filepath = os.path.abspath(os.getenv("RESULT", "token.png"))
sc.world = bpy.data.worlds.new("studio")
sc.world.use_nodes = True
sc.world.node_tree.nodes.get("Background").inputs[0].default_value = (
    0.042,
    0.035,
    0.033,
    1,
)


def mat(name, c, metal=0, rough=0.25, glow=0, grain=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*c, 1)
    p.inputs["Metallic"].default_value = metal
    p.inputs["Roughness"].default_value = rough
    if glow:
        p.inputs["Emission Color"].default_value = (*c, 1)
        p.inputs["Emission Strength"].default_value = glow
    if grain:
        tex = nt.nodes.new("ShaderNodeTexNoise")
        tex.inputs["Scale"].default_value = grain
        tex.inputs["Detail"].default_value = 2
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.14
        bump.inputs["Distance"].default_value = 0.009
        nt.links.new(tex.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], p.inputs["Normal"])
    return m


steel = mat("polished titanium", (0.34, 0.32, 0.29), 0.97, 0.195)
edge = mat("black chrome", (0.13, 0.13, 0.14), 0.97, 0.155)
black = mat("gunmetal", (0.024, 0.022, 0.025), 0.89, 0.26)
face = mat("milled face", (0.022, 0.021, 0.023), 0.65, 0.33, grain=200)
gutter = mat("recess", (0.004, 0.003, 0.003), 0.5, 0.34)
groove = mat("fine hairlines", (0.038, 0.036, 0.035), 0.78, 0.33)
copper = mat("anodised copper", (0.84, 0.13, 0.008), 0.93, 0.225)
ember = mat("neon", (1, 0.112, 0.002), 0.4, 0.2, 3)
light = mat("incandescent", (1, 0.215, 0.012), 0.35, 0.18, 6)

logo = mat("logo enamel", (1, 0.16, 0.002), 0.42, 0.225, 0.89, grain=155)
n = logo.node_tree.nodes
links = logo.node_tree.links
sep = n.new("ShaderNodeSeparateXYZ")
links.new(n.new("ShaderNodeTexCoord").outputs["Object"], sep.inputs[0])
ramp = n.new("ShaderNodeValToRGB")
rng = n.new("ShaderNodeMapRange")
rng.inputs["From Min"].default_value = -1.36
rng.inputs["From Max"].default_value = 1.36
links.new(sep.outputs["Y"], rng.inputs["Value"])
links.new(rng.outputs[0], ramp.inputs[0])
cr = ramp.color_ramp
cr.elements[0].color = (1, 0.047, 0.001, 1)
cr.elements[1].color = (1, 0.32, 0.028, 1)
cr.elements.new(0.51).color = (1, 0.158, 0.003, 1)
p = n.get("Principled BSDF")
links.new(ramp.outputs[0], p.inputs["Base Color"])
links.new(ramp.outputs[0], p.inputs["Emission Color"])


def mesh(name, verts, faces, m, bev=0, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    ob = bpy.data.objects.new(name, data)
    sc.collection.objects.link(ob)
    ob.data.materials.append(m)
    if smooth:
        for poly in data.polygons:
            poly.use_smooth = True
    if bev:
        b = ob.modifiers.new("Machined bevel", "BEVEL")
        b.width = bev
        b.segments = 4
        b.limit_method = "ANGLE"
        w = ob.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
        w.keep_sharp = True
    return ob


def lathe(profile, m, name="band", N=384):
    verts = [
        (r * cos(2 * pi * i / N), r * sin(2 * pi * i / N), z)
        for i in range(N)
        for r, z in profile
    ]
    L = len(profile)
    faces = []
    for i in range(N):
        for j in range(L):
            i2 = (i + 1) % N
            j2 = (j + 1) % L
            faces.append((i * L + j, i2 * L + j, i2 * L + j2, i * L + j2))
    return mesh(name, verts, faces, m, 0, True)


def band(a, b, z, t, m, bevel=0.002):
    r = min((b - a) * 0.46, t * 0.47, bevel)
    pr = []
    for cx, cy, angle in [
        (b - r, z - t + r, -pi / 2),
        (b - r, z - r, 0),
        (a + r, z - r, pi / 2),
        (a + r, z - t + r, pi),
    ]:
        for i in range(5):
            A = angle + pi / 2 * i / 4
            pr.append((cx + r * cos(A), cy + r * sin(A)))
    return lathe(pr, m)


def slots(n, ri, ro, top, height, share, m, bev=0.002, skip=(), offset=0):
    P = []
    F = []
    for i in range(n):
        if i % 12 in skip:
            continue
        a = offset + 2 * pi * i / n
        off = share * pi / n
        start = len(P)
        for z in [top - height, top]:
            for r, t in [(ri, a - off), (ro, a - off), (ro, a + off), (ri, a + off)]:
                P.append((r * cos(t), r * sin(t), z))
        F.extend(
            tuple(start + j for j in f)
            for f in [
                (0, 3, 2, 1),
                (4, 5, 6, 7),
                (0, 1, 5, 4),
                (1, 2, 6, 5),
                (2, 3, 7, 6),
                (3, 0, 4, 7),
            ]
        )
    return mesh("inlay", P, F, m, bev)


# Machined, reeded edge with orange core and inset bezel
band(0.0001, 1.948, 0.188, 0.466, black, 0.035)
band(1.91, 1.997, -0.19, 0.087, edge, 0.021)
band(1.956, 1.994, -0.164, 0.021, ember, 0.006)
band(1.963, 1.991, -0.116, 0.034, copper, 0.01)
slots(196, 1.935, 2.0, 0.088, 0.212, 0.64, steel, 0.009)
band(1.96, 1.992, 0.117, 0.031, black, 0.008)
band(1.95, 1.992, 0.146, 0.023, light, 0.005)
band(1.825, 2, 0.254, 0.098, steel, 0.026)
band(1.89, 1.987, 0.256, 0.05, black, 0.012)
band(1.94, 1.95, 0.259, 0.011, ember, 0.004)
band(1.838, 1.874, 0.259, 0.026, copper, 0.006)
band(1.553, 1.84, 0.229, 0.062, black, 0.018)
band(1.584, 1.816, 0.231, 0.026, edge, 0.012)
band(1.595, 1.792, 0.234, 0.022, black, 0.008)
band(1.756, 1.773, 0.238, 0.018, steel, 0.005)
slots(144, 1.657, 1.737, 0.24, 0.008, 0.17, steel, 0.001, skip=(0, 1, 11))
slots(12, 1.646, 1.742, 0.244, 0.014, 0.095, ember, 0.003)
band(1.609, 1.625, 0.242, 0.018, copper, 0.005)
band(0.001, 1.606, 0.235, 0.099, gutter, 0.012)
band(0.0001, 1.565, 0.244, 0.062, face, 0.009)
band(1.566, 1.578, 0.241, 0.016, ember, 0.004)
for i in range(8):
    r = 1.55 - 0.018 * i
    band(r - 0.004, r, 0.246, 0.005, groove, 0.001)


def extrude(points, scale, z0, z1, material, b):
    verts = [
        ((x - 24) * scale, (24 - y) * scale, z) for z in (z0, z1) for x, y in points
    ]
    N = len(points)
    faces = [tuple(range(N)), tuple(range(2 * N - 1, N - 1, -1))] + [
        (i, (i + 1) % N, (i + 1) % N + N, i + N) for i in range(N)
    ]
    o = mesh("emblem", verts, faces, material, b)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(o.data)
    bm.free()
    return o


with open("logo.json") as file:
    outlines = json.load(file)
for points in outlines:
    extrude(points, 0.054, 0.241, 0.369, copper, 0.019)
    extrude(points, 0.054, 0.365, 0.412, logo, 0.019)


# Studio lighting
def aim(o, pt):
    o.rotation_euler = (Vector(pt) - o.location).to_track_quat("-Z", "Y").to_euler()


def lamp(x, y, z, power, tone, w, h, pt=(0, 0, 0)):
    data = bpy.data.lights.new("strip", "AREA")
    data.energy = power
    data.color = tone
    data.shape = "RECTANGLE"
    data.size = w
    data.size_y = h
    o = bpy.data.objects.new("strip", data)
    sc.collection.objects.link(o)
    o.location = (x, y, z)
    aim(o, pt)
    return o


warm = (1, 0.218, 0.035)
white = (1, 0.883, 0.77)
lamp(-3, 4, 4, 160, white, 4, 0.85)
lamp(-3, 1, 4, 28, (0.61, 0.67, 0.85), 1.7, 3.2)
lamp(0, 4, -2, 1150, warm, 4, 1.3)
lamp(-4, 2, -1, 1500, warm, 5, 2)
lamp(4, -1, -3, 660, (1, 0.085, 0.005), 3, 1.3)
lamp(1.3, -4, 0.1, 310, warm, 4, 0.5)
lamp(4.1, 2.7, 2, 330, white, 0.6, 4.2)
lamp(-4, -1, 2, 110, warm, 0.6, 4)
lamp(2, -4.6, 2, 130, white, 0.65, 1.45)
cam = bpy.data.cameras.new("hero")
ob = bpy.data.objects.new("hero", cam)
sc.collection.objects.link(ob)
ob.location = (7.5, -4.05, 9.45)
cam.lens = 99
aim(ob, (0, 0, 0))
ob.rotation_euler.rotate_axis("Z", math.radians(-48))
sc.camera = ob
bpy.ops.render.render(write_still=True)

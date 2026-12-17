from pathlib import Path

Path("anim").mkdir(exist_ok=True)
exec(
    Path("../render_coin.py")
    .read_text()
    .split("bpy.ops.render.render(write_still=True)")[0]
)
from mathutils import Matrix

sc.render.use_persistent_data = True
sc.cycles.max_bounces = 3
sc.cycles.glossy_bounces = 2
sc.cycles.use_denoising = False
sc.render.resolution_x = sc.render.resolution_y = 706
sc.cycles.samples = 3
sc.render.image_settings.compression = 15
bpy.context.view_layer.update()
ori = ob.matrix_world.copy()
axis = ori.to_3x3() @ Vector((0.23, 1, 0)).normalized()
verts = [item for item in sc.objects if item.type == "MESH"]
for i in range(
    int(os.getenv("BEGIN", "0")),
    int(os.getenv("END", "64")),
    int(os.getenv("STRIDE", "1")),
):
    if Path(f"anim/{i:03d}.png").exists():
        continue
    t = i / 63
    # Approach from an edge-on view, roll to reveal the embossed face.
    a = -72 * (1 - t) ** 3 + 26 * math.sin(pi * t) ** 2
    mat = Matrix.Rotation(math.radians(a), 4, axis) @ Matrix.Rotation(
        math.radians(-19 * (1 - t) ** 2), 4, "Z"
    )
    for item in verts:
        item.matrix_world = mat
    sc.render.filepath = os.path.abspath(f"anim/{i:03d}.png")
    bpy.ops.render.render(write_still=True)

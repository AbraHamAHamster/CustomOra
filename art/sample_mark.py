"""Sample the vector mark into polylines for extrusion in Blender."""

from svgpathtools import svg2paths
import json

out = []
for path in svg2paths("../public/customora.svg")[0]:
    pts = []
    for seg in path:
        count = 1 if type(seg).__name__ == "Line" else 16
        for i in range(count):
            z = seg.point(i / count)
            if pts and abs(complex(*pts[-1]) - z) < 0.0002:
                continue
            pts.append((z.real, z.imag))
    if abs(complex(*pts[0]) - complex(*pts[-1])) < 0.001:
        pts.pop()
    out.append(pts)
with open("logo.json", "w") as file:
    json.dump(out, file)

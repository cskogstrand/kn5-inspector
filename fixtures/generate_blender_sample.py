"""Generate blender-sample.kn5 with the exporter from https://github.com/moppius/blender-assetto-corsa-tools
(tested with commit 5f0c163 and Blender 5.1.2).

  git clone https://github.com/moppius/blender-assetto-corsa-tools <dir>/blender_assetto_corsa_tools
  Blender --background --factory-startup --python-exit-code 1 \
      --python fixtures/generate_blender_sample.py -- <dir> fixtures/blender-sample.kn5

Prints the expected totals and Blender coordinates that packages/kn5-parser/test/blender-sample.test.ts checks.
"""
import json
import math
import sys
import bpy

addon_parent, output = sys.argv[sys.argv.index("--") + 1:]
sys.path.insert(0, addon_parent)
import blender_assetto_corsa_tools as addon
from blender_assetto_corsa_tools.exporter import node_writer


class CopiedVertex(node_writer.UvVertex):
    """The add-on reads loop.tangent after freeing its mesh, which crashes Blender 5.1. Copy it while it is alive.
    This is the only change to the add-on; it still writes every byte of the file."""

    def __init__(self, co, normal, uv, tangent):
        super().__init__(co, normal, uv, tangent.copy())


node_writer.UvVertex = CopiedVertex

bpy.ops.wm.read_factory_settings(use_empty=True)
addon.register()
collection = bpy.context.scene.collection


def empty(name, location, degrees_z=0.0, parent=None):
    obj = bpy.data.objects.new(name, None)
    collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler.z = math.radians(degrees_z)
    obj.parent = parent
    return obj


def mesh(name, material, vertices, faces, uvs, parent=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    layer = data.uv_layers.new(name="UVMap")
    for loop in data.loops:
        layer.data[loop.index].uv = uvs[loop.vertex_index]
    data.materials.append(material)
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    obj.parent = parent
    return obj


def material(name, image):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    node.assettoCorsa.shaderInputName = "txDiffuse"
    return mat


# 2 x 2 texture. Blender's first pixel row is the bottom: red, green / blue, white on top.
image = bpy.data.images.new("corners.png", 2, 2)
image.pixels = [1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1, 1, 1, 1, 1]
image.file_format = "PNG"
image.pack()
road, sign = material("road", image), material("sign", image)

# L shape: long arm along Blender +X, short arm along +Y. Not the same when mirrored.
L = [(0, 0, 0), (6, 0, 0), (6, 1, 0), (1, 1, 0), (1, 3, 0), (0, 3, 0)]
mesh("1ROAD_L", road, L, [(0, 1, 2, 3), (0, 3, 4, 5)], [(x / 6, y / 3) for x, y, _ in L])

# Upright sign facing Blender -Y, with an upright, unmirrored texture. Its parent moves it.
holder = empty("holder", (10, 20, 0))
mesh("SIGN", sign, [(0, 0, 1), (2, 0, 1), (2, 0, 2), (0, 0, 2)], [(0, 1, 2, 3)],
     [(0, 0), (1, 0), (1, 1), (0, 1)], holder)

# The exporter maps Blender local -Y to kn5 local +Z, so this car faces Blender +X.
empty("AC_START_0", (2, 0.5, 1), 90)

bpy.context.view_layer.update()
bpy.ops.exporter.kn5(filepath=output)
print("EXPECTED", json.dumps({
    "version": bpy.app.version_string,
    "triangles": {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH"},
    "loops": {o.name: len(o.data.loops) for o in bpy.data.objects if o.type == "MESH"},
    "materials": len(bpy.data.materials), "textures": len(bpy.data.images),
    "AC_START_0": [list(row) for row in bpy.data.objects["AC_START_0"].matrix_world],
}))

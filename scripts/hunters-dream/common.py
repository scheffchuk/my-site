import os
import bpy

bpy.ops.wm.open_mainfile(
    filepath=os.environ["DREAM_PROJECT"], load_ui=False, use_scripts=False
)
obs = list(bpy.context.scene.objects)
meshes = [o for o in obs if o.type == "MESH"]


def v(p):
    return tuple(round(x, 3) for x in p)

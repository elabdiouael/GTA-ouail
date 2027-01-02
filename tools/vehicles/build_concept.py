"""The supercar: Khronos "Car Concept" (CC BY 4.0, Eric Chadwick / DGG, from a CC0 model by Unity Fan) cut down to the parts the game knows.

usage: python build_concept.py <CarConcept.gltf> <out.glb> [share of the triangles, .35 for phones]      then: node ../pack.mjs <out.glb>
Same conventions as build_vehicles.py: +Z forward, +X left, nodes body / cabin / wheel_* / door, material names bound at runtime, no textures.
"""
import bpy, sys
from mathutils import Matrix, Vector
SRC, OUT = sys.argv[1:3]; LESS = float(sys.argv[3]) if len(sys.argv) > 3 else 1
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=SRC)
LOOK = dict(paint=((.7, .05, .05), .3, .25), glass=((.02, .03, .04), .1, .05), carbon=((.022, .023, .026), .55, .28), trim=((.012, .012, .014), .1, .6), inside=((.03, .03, .033), 0, .7), leather=((.30, .11, .045), 0, .5), metal=((.42, .43, .45), 1, .35), disc=((.45, .45, .46), 1, .5), rimdark=((.02, .021, .023), .7, .3), rim=((.78, .79, .81), 1, .16), tire=((.016, .016, .017), 0, .85), caliper=((.5, .02, .015), .4, .3),
            headlight=((.95, .97, 1), .2, .1), brake=((.45, .01, .01), .2, .2), blinker=((.9, .35, .02), .2, .2), plate=((.85, .85, .82), 0, .5), chrome=((.75, .77, .8), 1, .12))
mats = {}
for n, (c, m, r) in LOOK.items():
    q = mats[n] = bpy.data.materials.new('x_' + n); q.use_nodes = True; b = q.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Metallic"].default_value = m; b.inputs["Roughness"].default_value = r
IS = {'Paint 1 Carmine': 'paint', 'Paint 2 Carmine': 'carbon', 'Glass': 'glass', 'Material_2': 'trim', 'Mechanical': 'trim', 'Interior 1': 'inside', 'Interior 2': 'inside', 'Interior 3 Carmine': 'leather', 'Panel Sides': 'inside', 'Floormat': 'inside', 'Dashboard': 'inside', 'Hardware': 'metal', 'Mirror': 'chrome', 'Disc': 'disc', 'Brake': 'caliper', 'Rim1': 'rimdark', 'Rim2': 'rim', 'Tireside': 'tire', 'Tiretread': 'tire', 'Headlight': 'headlight', 'Brakelight': 'brake', 'Signallight': 'blinker', 'License': 'plate'}
KEEP = {'paint': .5, 'carbon': .2, 'glass': .35, 'trim': .22, 'inside': .3, 'leather': .5}         # share of the triangles that stays
EACH = {'BodyWindshieldWipers': .035, 'InteriorSeatsFrame1': .12, 'InteriorSeatsFrame2': .12}
SKIP = ('WheelFront', 'Engine', 'InteriorPedal', 'InteriorFloormats', 'InteriorSteeringEmblem', 'InteriorPillar')
MID = Vector((0, .2385, 0)); SIDE = .37
def world(o):
    me = o.data.copy(); me.transform(o.matrix_world); q = bpy.data.objects.new('p', me); bpy.context.scene.collection.objects.link(q); q.data.transform(Matrix.Translation(MID)); return q
def slim(o, ratio):
    """Fewer triangles, but lit as if they were all still there: the normals come from the full model."""
    if ratio >= 1: return o
    full = o.copy(); full.data = o.data.copy(); bpy.context.scene.collection.objects.link(full); bpy.context.view_layer.objects.active = o
    w = o.modifiers.new('w', 'WELD'); w.merge_threshold = .0002
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = ratio
    t = o.modifiers.new('t', 'DATA_TRANSFER'); t.object = full; t.use_loop_data = True; t.data_types_loops = {'CUSTOM_NORMAL'}; t.loop_mapping = 'POLYINTERP_NEAREST'
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me; bpy.data.objects.remove(full); return o
def front_seat_only(o):
    """The model has one seat in the middle and two behind; the game wants a driver on the left and a passenger next to them."""
    import bmesh; bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); seen = set(); drop = []
    for f in bm.faces:
        if f.index in seen: continue
        isle, todo = [], [f]; seen.add(f.index)
        while todo:
            g = todo.pop(); isle.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen: seen.add(h.index); todo.append(h)
        c = sum((g.calc_center_median() for g in isle), Vector()) / len(isle)
        if c.y > .30 or abs(c.x) > .3: drop += isle
    bmesh.ops.delete(bm, geom=drop, context='FACES'); bm.to_mesh(o.data); bm.free()
parts = {'body': [], 'door': [], 'wheel': [], 'cabin': []}     # cabin: hidden while the player sits inside, where cockpit.glb takes over
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    chain = [o.name]; p = o.parent
    while p: chain.append(p.name); p = p.parent
    if any(n.startswith(SKIP) for n in chain) or any(n.startswith('WheelRearR') for n in chain): continue
    q = world(o); names = [IS[m.name] for m in q.data.materials]; q.data.materials.clear(); [q.data.materials.append(mats[n]) for n in names]
    wheel = any(n.startswith('WheelRearL') for n in chain); where = 'wheel' if wheel else 'door' if any(n.startswith('BodyDoorL') for n in chain) else 'cabin' if o.name.startswith('Interior') or o.name in ('BodyHoodInterior02', 'BodyRoofPanel', 'BodyWindshieldGasket') else 'body'
    if 'BrakePad' in o.name: bpy.data.objects.remove(q); continue
    slim(q, (.28 if wheel and 'Rim' in o.name else 1 if wheel else EACH.get(o.name, KEEP.get(names[0], 1))) * (LESS if 'Rim' in o.name or not wheel and names[0] in KEEP else 1))
    if o.name.startswith('InteriorSeats'):
        front_seat_only(q); r = q.copy(); r.data = q.data.copy(); bpy.context.scene.collection.objects.link(r); q.data.transform(Matrix.Translation((SIDE, 0, 0))); r.data.transform(Matrix.Translation((-SIDE, 0, 0))); parts['cabin'].append(r)
    if o.name.startswith('InteriorSteering'): q.data.transform(Matrix.Translation((SIDE, 0, 0)))
    parts[where].append(q)
def join(name, l):
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in l]; bpy.context.view_layer.objects.active = l[0]; bpy.ops.object.join(); l[0].name = name; return l[0]
out = [join('body', parts['body']), join('door', parts['door']), join('cabin', parts['cabin'])]; w = join('wheel_rl', parts['wheel'])
lo, hi = [Vector([f(v.co[i] for v in w.data.vertices) for i in range(3)]) for f in (min, max)]; c = (lo + hi) / 2; w.data.transform(Matrix.Translation(-c)); print('wheel', c, 'radius', (hi.z - lo.z) / 2)
flip = w.data.copy(); flip.transform(Matrix.Rotation(3.14159265, 4, 'Z'))                 # turned round, not mirrored
front = -1.4875 + MID.y
for n, me, x, y in (('wheel_rl', w.data, c.x, c.y), ('wheel_rr', flip, -c.x, c.y), ('wheel_fl', w.data, c.x, front), ('wheel_fr', flip, -c.x, front)):
    o = w if n == 'wheel_rl' else bpy.data.objects.new(n, me); o.location = (x, y, c.z)
    if o is not w: bpy.context.scene.collection.objects.link(o)
    out.append(o)
for o in list(bpy.data.objects):
    if o not in out: bpy.data.objects.remove(o)
for n in LOOK: 
    if n in bpy.data.materials: bpy.data.materials[n].name = 'old'
    mats[n].name = n
for o in out:
    o.data.calc_loop_triangles(); v = [o.matrix_world @ q.co for q in o.data.vertices]; print(o.name, len(o.data.loop_triangles), [round(f(p[i] for p in v), 2) for f in (min, max) for i in range(3)])
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_animations=False, export_texcoords=False)

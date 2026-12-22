"""Read local benchmark STEP files with native OCP and 3MF with the Python standard library."""

import json
import math
import sys
import xml.etree.ElementTree as ET
from itertools import combinations
from zipfile import ZipFile

from OCP.Bnd import Bnd_Box
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepExtrema import BRepExtrema_DistShapeShape
from OCP.BRepGProp import BRepGProp
from OCP.GeomAbs import GeomAbs_Cylinder, GeomAbs_Plane
from OCP.GProp import GProp_GProps
from OCP.IFSelect import IFSelect_RetDone
from OCP.STEPControl import STEPControl_Reader
from OCP.TopAbs import TopAbs_FACE, TopAbs_SOLID
from OCP.TopExp import TopExp_Explorer
from OCP.TopoDS import TopoDS


def children(shape, kind):
    explorer = TopExp_Explorer(shape, kind)
    while explorer.More():
        yield explorer.Current()
        explorer.Next()


def bounds(shape):
    box = Bnd_Box()
    BRepBndLib.AddOptimal_s(shape, box, False, False)
    return vec(box.CornerMin()), vec(box.CornerMax())


def volume(shape):
    props = GProp_GProps()
    BRepGProp.VolumeProperties_s(shape, props)
    return props.Mass()


def vec(v):
    return [round(value, 8) for value in (v.X(), v.Y(), v.Z())]


def inspect(shape):
    low, high = bounds(shape)
    cylinders = []
    planes = [[], [], []]
    area = GProp_GProps()
    BRepGProp.SurfaceProperties_s(shape, area)
    for item in children(shape, TopAbs_FACE):
        surface = BRepAdaptor_Surface(TopoDS.Face(item))
        if surface.GetType() == GeomAbs_Cylinder:
            c = surface.Cylinder()
            cylinders.append(
                {
                    "axis": vec(c.Axis().Direction()),
                    "radius": c.Radius(),
                    "center": vec(c.Location()),
                    "z": [b[2] for b in bounds(item)],
                }
            )
        elif surface.GetType() == GeomAbs_Plane:
            p = surface.Plane()
            for i, component in enumerate(vec(p.Axis().Direction())):
                if math.isclose(abs(component), 1.0):
                    planes[i].append(round(vec(p.Location())[i], 6))
    return {
        "valid": BRepCheck_Analyzer(shape).IsValid(),
        "volume": volume(shape),
        "area": area.Mass(),
        "bounds": [low, high],
        "cylinders": cylinders,
        "planes": [sorted(set(row)) for row in planes],
    }


def read_3mf(path):
    with ZipFile(path) as package:
        model = ET.fromstring(package.read("3D/3dmodel.model"))
    ns = "{http://schemas.microsoft.com/3dmanufacturing/core/2015/02}"
    assert model.attrib["unit"] == "millimeter"
    objects = {o.attrib["id"]: o for o in model.iter(ns + "object")}
    palette = [c.attrib["displaycolor"] for c in model.iter(ns + "base")]
    parts = []
    for item in model.iter(ns + "item"):
        obj = objects.pop(item.attrib["objectid"])
        vertices = [
            tuple(float(v.attrib[k]) for k in "xyz") for v in obj.iter(ns + "vertex")
        ]
        bounds_xyz = [[min(a), max(a)] for a in zip(*vertices)]
        # Layout rests the analytical body on Z=0. Inscribed mesh chords
        # can sit above that support plane by the tessellation tolerance.
        assert -1e-4 <= bounds_xyz[2][0] <= 0.05
        for prior in parts:
            assert any(
                a[1] < b[0] or b[1] < a[0]
                for a, b in zip(prior["bounds"][:2], bounds_xyz[:2])
            )
        edges = set()
        signed = 0.0
        for tri in obj.iter(ns + "triangle"):
            i, j, k = [int(tri.attrib[key]) for key in ("v1", "v2", "v3")]
            assert min(i, j, k) >= 0 and len({i, j, k}) == 3
            (a, b, c), (d, e, f), (g, h, z) = vertices[i], vertices[j], vertices[k]
            signed += a * (e * z - f * h) + b * (f * g - d * z) + c * (d * h - e * g)
            for edge in ((i, j), (j, k), (k, i)):
                assert edge not in edges
                edges.add(edge)
        assert signed > 0 and all((b, a) in edges for a, b in edges)
        parts.append(
            {
                "name": obj.attrib["name"],
                "color": palette[int(obj.attrib["pindex"])],
                "volume": signed / 6,
                "bounds": bounds_xyz,
            }
        )
    assert not objects
    return parts


def read(path):
    if path.endswith(".3mf"):
        return read_3mf(path)
    reader = STEPControl_Reader()
    if reader.ReadFile(path) != IFSelect_RetDone or not reader.TransferRoots():
        raise ValueError("Failed to read STEP")
    model = reader.OneShape()
    solids = list(children(model, TopAbs_SOLID))
    fits = []
    if 1 < len(solids) <= 12:
        for i, j in combinations(range(len(solids)), 2):
            first, second = solids[i], solids[j]
            overlap = BRepAlgoAPI_Common(first, second)
            if not overlap.IsDone():
                raise ValueError("Failed solid intersection")
            dist = BRepExtrema_DistShapeShape(first, second)
            fits.append(
                {
                    "pair": [i, j],
                    "distance": dist.Value(),
                    "overlap": volume(overlap.Shape()),
                }
            )
    return {"solids": [inspect(s) for s in solids], "fits": fits}


if __name__ == "__main__":
    print(json.dumps([read(path) for path in sys.argv[1:]]))

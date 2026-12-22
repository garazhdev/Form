# Solid modeling reference

The editable model is a versioned JSON document. Each part has a stable ID, a shape, a display name and an RGB color. The worker constructs boundary-representation solids with [Replicad](https://replicad.xyz/docs/api/classes/Shape/) and its Open Cascade WebAssembly module. It uses the same solids for area, volume, intersection checks, tessellation and [STEP export](https://replicad.xyz/docs/api/functions/exportSTEP/). Edits regenerate the document. Each production evaluation runs in a separate Node process.

## Coordinates and parameters

Coordinates use a right-handed system in millimeters with Z up. Angles use degrees. A node can have a string `name` or `label` up to 160 characters. Node transforms rotate about the origin around X, Y and then Z, followed by translation with `at`. Part transforms use the same sequence with `move` for translation. Child transforms apply before the parent's operations. To swing a hinge around Z, offset the leaf in its shape and rotate the entire part.

Each numeric input in a shape or transform accepts a literal or an arithmetic string. The parser accepts numbers, parameter names, `pi`, parentheses, unary signs and `+ - * /`. A parameter called `pi` takes precedence over the constant. Parameters have numeric values and optional numeric bounds. The unit field labels the control. Convert inches to millimeters before entering lengths. No functions, assignments, property access, or code execution are supported.

```json
{
  "version": 1,
  "name": "Index wheel",
  "params": {
    "holes": { "value": 6, "min": 2, "max": 12, "unit": "count" },
    "pitchRadius": { "value": 16, "min": 12, "max": 19, "unit": "mm" }
  },
  "parts": [
    {
      "id": "wheel",
      "name": "Wheel",
      "color": "#4a8499",
      "shape": {
        "op": "cut",
        "children": [
          { "op": "cylinder", "diameter": 48, "height": 4 },
          { "op": "cylinder", "diameter": 8, "height": 6 },
          {
            "op": "array",
            "label": "Bolt circle",
            "count": "holes",
            "axis": "Z",
            "angle": "360/holes",
            "children": [
              {
                "op": "cylinder",
                "diameter": 4,
                "height": 6,
                "at": ["pitchRadius", 0, 0]
              }
            ]
          }
        ]
      }
    }
  ]
}
```

## Shape syntax

| op                   | Inputs                                         | Behavior                                                                                                                                             |
| -------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| box                  | size [X,Y,Z], optional radius                  | Centered block. Radius rounds the four edges parallel to Z, up to half the shorter XY side.                                                          |
| cylinder             | diameter, height                               | Axis Z, centered.                                                                                                                                    |
| cone                 | diameter, height, optional topDiameter         | Axis Z, centered. The lower face uses diameter, and the upper diameter defaults to zero.                                                             |
| sphere               | diameter                                       | Centered ball.                                                                                                                                       |
| extrude              | points [[x,y],…], height, optional twist       | Close a simple straight-sided XY profile. Its original XY coordinates lie at −height/2. A twist turns the profile around Z as it rises to +height/2. |
| revolve              | points [[radius,z],…]                          | Close a radial profile in the XZ plane and revolve 360° around Z. All radii must be nonnegative.                                                     |
| cut, fuse, intersect | children with at least two nodes               | Apply the operation to the first child and each subsequent child, in order. A fuse of separated objects can produce multiple solids.                 |
| fillet, chamfer      | children with one node, radius, optional axis  | Round or bevel all edges, or select the edges parallel to X, Y or Z. Use straight edges for the direction filter.                                    |
| mirror               | children with one node, plane                  | Reflect through XY, YZ or XZ at the origin. To retain both sides include the original in a fuse.                                                     |
| array                | children with one node, count, step [dx,dy,dz] | Make and fuse a linear series. Count includes the original.                                                                                          |
| array                | children with one node, count, axis, angle     | Make and fuse a rotational series. Angle gives the increment around X, Y or Z at the origin. Offset the child to set a pattern radius.               |
| step                 | base64                                         | Import an ISO 10303-21 solid file in memory. The original coordinate frame is retained. Multiple solids are treated as one part.                     |

Provide simple profiles in boundary order. The last segment closes automatically. Avoid repeated vertices, self-intersection, tangential Boolean contacts and zero-thickness features. A cutter should extend past both faces of a through-hole. If a cutter misses the stock, the solid can pass validation without changing. Check that each cut produced the feature you intended.

## Validation and output

- The worker requires at least one solid per part. It checks the final shape with OCCT's BRepCheck analyzer. Bounds use AddOptimal without mesh approximation. Volume in mm³ and area in mm² use adaptive integration of the underlying surfaces with a requested relative tolerance of 1e-8. This integration setting does not guarantee a particular dimensional or volumetric error on arbitrary shapes.
- Interference checks first compare bounds, then intersect candidate pairs. Each result identifies parts with shared volume above 1e-7 mm³. Tangent surfaces are allowed. This is a static check for up to 12 parts in the current pose. It cannot certify clearance during motion, strength, fit after printing, or printability.
- The display mesh uses a 0.05 mm deflection setting and 0.24 radians angular deflection. Binary STL uses 0.01 mm and 0.12 radians. The mesher stores float32 coordinates. The worker rounds to 1e-7 mm to suppress seam noise and discards triangles with cross-product norm at or below 1e-12 mm². It checks that each directed STL edge occurs once with a reverse edge in the same part. This check does not prove freedom from self-intersections.
- STL coordinates are millimeters by convention. Multi-part export retains assembly coordinates. Faces touching across components can form non-manifold seams when treated as a single mesh. For printing separate components, select one at a time or use the print bed arrangement for 3MF.
- STEP uses OCCT's assembly writer with names, colors and millimeter units. STEP retains the solid geometry. Keep a JSON copy for parameters, constraints, build instructions and semantic part IDs. Reimport treats STEP as geometry without editable feature history.

## Runtime and bounds

Use `node build.mjs --kernel` after installing dependencies and run `node --test tests/kernel.test.mjs`. The bundled kernel needs `replicad_single.wasm` in the same directory. The entry point consumes one JSON object on stdin with `doc`, optional `format` (step or stl), optional `selection` (part IDs) and optional `check` (boolean). An empty selection means all parts. It writes one JSON response with `parts`, optional `interferences` and optional `base64`, or an `error` on failure. Each part carries flat position, normal, triangle index and edge segment arrays plus ID, solid count, bounds, area and volume.

Model limits include 64 parts, 320 shape nodes across all evaluated parts including expanded array seeds, nesting depth 32 below a root, 64 copies per array, 3–256 profile points, twist up to 720° in either direction, 160 characters per expression and 250,000 triangles. Inputs and arithmetic intermediates must be finite with magnitude at most 1,000,000. Primitive lengths and diameters must generally be between 0.001 and 100,000 mm. STEP data is limited to 8 MiB decoded. The caller enforces process timeouts and transfer sizes. Very fine details, large coordinate offsets, complex profiles or pathological booleans can exceed practical precision or runtime limits earlier.

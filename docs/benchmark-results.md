# Geometry benchmark

The December 2026 Windows run passed all eight cases. Seven STEP files reopened as 13 valid solids. All 13 individual STL files passed edge and winding checks. All eight 3MF layouts reopened with 25 named objects in total. These results measure the shipped examples and three parameter edits. They do not measure how often a language model produces a correct design.

## Run it locally

Install the project dependencies, then run these commands from the repository root.

```sh
node build.mjs --kernel
node scripts/benchmark.mjs
```

The default run checks the worker and reads back STL triangles. It checks STEP signatures and cylindrical surface records, then opens each 3MF archive and checks its units, object count and names. To repeat the full measurements below, install native OCP for the same Python that runs the script. This extra dependency is only for verification.

```sh
python -m pip install --target .tmp/bench-python cadquery-ocp-novtk==8.0.1.1.0
node scripts/benchmark.mjs --ocp
```

The second mode also reads STEP with native Open Cascade through Python and checks 3MF using the Python standard library. This is a separate installation and reader from the WebAssembly writer, with a shared Open Cascade lineage. The plate formula, STL reader and 3MF checks are independent of the solid kernel. Output files stay in `.tmp/benchmarks/`. Each run replaces the previous files with matching names.

## Measured results

Windows x64, Node 22.23.4, Python 3.11.14. Each time measures one fresh worker launch, local geometry evaluation, tessellation and return of the display mesh. Machine load and filesystem caching varied during development. The values exclude chat, rendering and export.

| Example | Parts | Display triangles | Worker time | Reimported STEP volume in mm³ | Largest per-part STL volume error |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Plate](../examples/plate.json) | 1 | 1,316 | 1,009 ms | 26,952.85413 | 0.00338% |
| Plate at 130 mm width | 1 | 1,316 | 639 ms | 35,952.85413 | 0.00253% |
| [Hinge](../examples/hinge.json) | 3 | 3,388 | 813 ms | 13,343.57142 | 0.05967% |
| Hinge at 90° | 3 | 3,388 | 738 ms | 13,343.57142 | 0.05967% |
| [Enclosure](../examples/enclosure.json) | 2 | 6,680 | 1,391 ms | 55,534.29460 | 0.00993% |
| Enclosure at 45 mm height and USB offset +12 mm | 2 | 6,680 | 1,332 ms | 69,767.59515 | 0.01156% |
| [Desk](../examples/desk.json) | 12 | 11,814 | 1,718 ms | 3MF only | — |
| [Vase](../examples/vase.json) | 1 | 7,516 | 3,149 ms | 73,647.84097 | 0.09294% |

### Dimensions and edits

- **Plate.** For width W the volume in mm³ is `5 × (60W − (4 − π) × 8² − π × (12.5² + 4 × 2.25²))`. Both widths agreed with this calculation to within 0.0001 mm³. The four mounting centers moved from (±40, ±20) to (±55, ±20) mm. Native reimport identified all four corner cylinders and five hole cylinders at their expected radii and depths. On the 2,592-triangle plate STL the largest estimated radial loss between adjacent angular samples of the holes was 0.00492 mm. A 75 mm corner radius failed as expected. A new evaluation of the valid plate reproduced its volume and triangle count.
- **Hinge.** At both tested angles the five knuckles share one axis. Reimported minimum distances were 0.20 mm between the pin and either leaf and 0.40 mm between the leaves. The 4 mm pin sits inside 4.4 mm bores. All four axial gaps measured 0.40 mm. Pairwise intersection volumes were zero. This checks two positions. The hinge could still collide between them.
- **Enclosure.** Both STEP assemblies show 2.4 mm walls and floor, a flush 94.6 × 64.6 × 2.4 mm lid with 0.30 mm clearance per side, and four aligned screw pilots with matching clearance holes. The base and lid meet with no positive overlap. The 11 mm port moved 12 mm and the overall height increased by 15 mm. These are nominal dimensions. Fit depends on the connector, hardware and fabrication process.
- **Vase.** A 240-point profile approximates 24 ribs over a 60° twist. Native reimport measured a 70 × 70 × 160 mm envelope, 32.35 mm inside radius and 2 mm floor. The 2 mm wall parameter describes a nominal radial average. Rib peaks and valleys vary by about 0.65 mm.
- **Desk.** The layout check separated 12 named objects and preserved their colors. This miniature scene tests organization, nested geometry and appearance. Its pieces have no fabricated assembly joints.

## Acceptance limits

The tests use 0.01 mm for nominal mechanical dimensions and a 0.001 mm³ absolute volume difference for STEP round trips. For STL the tests allow 0.1 mm total extent error and 1% relative volume error to accommodate tessellation on both sides of a part. The separate 0.05 mm radial limit catches excessive faceting of the plate holes. Each triangle must have nonzero area, every directed edge must have exactly one reverse, and signed volume must be positive. Export touching assembly parts separately for these checks.

The 3MF verifier checks names, colors, build references, orientation, closed edges and separation on a virtual 600 × 600 mm bed. It allows 2% total volume deviation for the coarser display mesh and up to 0.05 mm above the support plane for inscribed curved surfaces. These are regression limits for the examples. They are neither manufacturing tolerances nor guarantees against self-intersections. No physical print, slicer compatibility study, load test or stress analysis was performed.

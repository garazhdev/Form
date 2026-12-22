# Furniture, named views and load estimates

The room preview adds a person, shoes and a bag. Your model stays in its original assembly coordinates. Drag the red shoes near the shelf to snap them into place, use **Tuck the shoes away** for the pair, or drag the bag from the seat. Switch between **Come home** and **Sit at the end**. These are staged interactions. They do not establish clearance, fit for a specific person or resistance to tipping.

## Making a bench

Use a full-size model in mm with the long direction along X and the seat facing −Y. The room uses horizontal member bounds to identify the seat and lower shelf. It expects a width of 580–3,000 mm and seat height of 270–660 mm. Set `scene: "bench"` on the document or give it a recognizable bench name. If the bench has no shelf, the shoes sit on the floor. Narrow, rotated, single-mesh or unusual furniture may need a different arrangement.

The independent 15-part fixture in `scripts/bench-fixture.mjs` produces seven board groups and 31 illustrated stages. **Build it** groups repeated members using names, dimensions and materials, allows a STEP download per group, and generates a materials list. The timeline includes marking, cuts, glue-up, routing, drilling, arranging boards, placing fasteners and turning the model upright. The listed sizes come from each part’s outer dimensions. Allowances, joinery and hardware placement in the illustration are approximate. The fixture has no engineered joints or rated load capacity. Do not use a generated list as a purchasing or cutting specification without review.

Codex can author the sequence using the [modeling reference](../plugin/skills/builds-3d/references/solids.md). Geometry changes can make instructions stale. Form flags old notes and suggests a new sequence if the saved plan is out of date or refers to missing parts. **+ → Review build plan** prepares a request for the Codex composer. The model can revise the saved design and plan in a new version. The app does not initiate model calls on its own or claim that a safety audit is complete.

## Additional tabs

Use **+** on the mode strip to add a named load, exploded or in-use view. Rename, duplicate or remove the active view through its menu. Saved views travel with project JSON and support undo. Suitable benches initially suggest separate seat and shelf views. Each view starts with blank load fields and saves its own values.

The stress display implements the [simply supported beam under one center load](https://courses.grainger.illinois.edu/tam251/fa2016/BeamDeflectionTables.pdf). It requires a straight, horizontal, axis-aligned solid rectangular member, the actual support spacing, force on that member, and elastic modulus. It uses mm, N and MPa. Optional strength produces a strength-to-peak-stress ratio. In the equations below, b is width, h is vertical depth, L is span, P is force, E is Young’s modulus and I is second moment of area.

- I = bh³ / 12
- Maximum moment = PL / 4
- Peak bending stress = PLh / (8I)
- Midspan deflection = PL³ / (48EI)

The model assumes simple supports, small deflection and linear elasticity. Color is relative to the peak for this force. The toggle amplifies visible deformation only. Three supports or an off-center load are outside this model. No load-sharing, impact, connection, lateral strength, wood variability, or child safety result follows from it. There is no automatic pass verdict.

Run `npm run test:bench` after building to check room interactions, scenario creation and persistence, shop stages and assembly. `npm test` includes known-answer calculations, grouped part checks, stale instructions and invalid inputs.

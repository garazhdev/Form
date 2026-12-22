# Form

[Form by @garazhdev](https://github.com/garazhdev/Form) · Local 3D modeling for Codex

Design a part in the Codex sidebar, check the fit in 3D, then export it to your CAD editor or slicer. Form calculates the geometry on your computer. The [modeling skill](plugin/skills/builds-3d/SKILL.md) uses your existing Codex account and composer, so you don’t need another service or API key.

![Editing only the center hole of a mounting plate](docs/feature-editor.png)

## Install through the Codex marketplace

On Windows, you’ll need Node.js 22.23 or newer, npm and a current version of Codex Desktop with the Codex CLI on your PATH. Download or clone this repository. Open a terminal in the project folder and run these commands.

```sh
npm ci --ignore-scripts
npm run build
codex plugin marketplace add .
codex plugin add 3d-builds@local-builds
```

The first two commands install the locked dependencies with install hooks disabled and build the app, server and geometry engine locally. The third registers this folder as a marketplace. You can then install **Form** from the Plugins directory or run the last command. Keep the folder in place for updates.

Open **Form** in the sidebar or [open the workspace](codex://plugins/3d-builds@local-builds/app/workspace_global). See [installation, updates and removal](docs/integration.md) for details.

## License

Form is [source-available](LICENSE). You can sell your designs, exported models and physical products without credit or royalties. If you share Form or a fork, keep it free, include the license and show the author credit and project link. Selling the software or charging for access requires separate written permission.

## First build

Open a project with the **+** beside the project tabs, try the [working hinge](examples/hinge.json) from the gallery, or ask in the Codex composer.

> Make a compact flanged spacer, 22 mm overall height, with a 36 × 4 mm flange, a 20 mm stem and a 10 mm through bore. Keep the bore editable.

1. In **Editor**, orbit with a left drag, pan with a right drag, and use the wheel to zoom. Click a part or a cylindrical wall. Shift-click adds another part. Press F to frame your selection. In Measure, Shift snaps to a mesh vertex.
2. Open **Parts** and expand a part. On the mounting plate, choose Plate, Corner holes or Center hole to see the dimensions for just that operation. Change a value with Enter or ask “Widen this bore by 2 mm and add a separate pin with 0.2 mm radial clearance.” A failed edit keeps the saved revision. Use Ctrl+Z, Ctrl+Y or the version button.
3. In **Try it**, move the bushing in the mounting plate or open **Joint & fit** on the hinge. Check for overlap at the selected angle, then apply it to save the change. The animation doesn’t predict load capacity or real-world motion.
4. In **Build it**, pause, scrub or replay the fabrication preview. Use **Tools → Process** when more than one method applies. Switch to **Parts** for print-bed placement and export scope. Use **Share → Export** for a local download, including editable JSON. JSON includes the entire design. Nothing is published.

Use the **…** menu beside the project name to open recent builds, duplicate a project, import a file, browse version history or edit the JSON. With **Add shape**, you can create a body or cut, intersect or join a shape with the selected solid. The inspector accepts numeric expressions such as `width/2-8` in feature and transform fields. Shared parameters use numeric values.

## Workspace controls

The editor opens with part colors, an orientation cube and an orthographic scale. Click a cube face for an aligned view. **Views** controls the cube and saved cameras. **Display** contains the neutral Standard material, grid, units and camera settings.

Drag the left edge of **Parts** to resize it, or focus the edge and press Left or Right. Double-click the edge to reset it. On narrow screens, the inspector sits below the model. In numeric inspector fields, Up and Down adjust the draft by 1. Hold Shift for 10 or Alt for 0.1. Press Enter to apply or Escape to discard.

**Change** includes the current selection. In Desktop, attach the request and send a message in the Codex composer. The paperclip opens the attached request for editing or clearing. In the standalone editor, copy the instruction to Codex. Cancel local geometry work in the workspace and stop a chat turn in Codex.

## Furniture and additional views

For an entryway bench, **Try it** stages a furnished room with a person, shoes and a backpack. Use **Build it** to explore woodworking steps, export a board group or inspect the materials list. Use **+** beside the views to create your own load estimate, exploded view or in-use tab. The [furniture guide](docs/furniture.md) covers these features and their limits.

The bench is a visual example. It hasn’t been tested for use. To recreate it from source, run `npm run test:bench` after building, then import `.tmp/screens/shoe-bench.json`.

## File support

| Format | Open | Save |
| --- | --- | --- |
| Project JSON v1 | New editable project | Source, parameters, colors, build instructions |
| STEP | One imported part, possibly several solids | B-rep solids with analytic surfaces where applicable |
| STL | Closed ASCII or binary meshes, assumed mm | Binary mesh, coordinates in mm |
| 3MF | Core mesh objects and build transforms | Named, colored mesh objects, optional bed layout |
| OBJ | Triangulated closed geometry, assumed mm | — |
| SVG | — | Midplane contour of flat parts in the laser preview, in mm |
| PNG | — | Current camera view |

See [known limits](docs/known-limitations.md) before relying on manufacturing or simulation results. The [geometry report](docs/benchmark-results.md) gives actual measurements.

## Storage and privacy

Form keeps your projects, history and agent exports in `~/.codex-3d-builds/`. All local sessions share that library. To back it up, close the clients and copy the entire folder, including any SQLite side files. To move one design, export JSON. It includes any geometry you imported.

Your computer needs to be on because Form runs the modeling engine locally. Codex processes your prompts, workspace context, tool responses and requested previews under your account.

Opening a project in Desktop automatically attaches the project and part names, parameter names, active view ID and selection. A tool can also read project text and instructions. Review imported material before sharing it. The path Codex receives after an export may include your OS username.

## Develop

```powershell
npm ci --ignore-scripts
npm start
```

Open [the development page](http://127.0.0.1:4338/). It supports manual editing and import/export. Codex provides chat in the sidebar. For test isolation set `BUILDS_HOME` before startup. Set `BUILDS_PORT` to change the development port.

| Command | Purpose |
| --- | --- |
| `npm run build` | Bundle the app, MCP server, worker and notices |
| `npm test` | Run geometry, import, storage and concurrency tests after building |
| `npm run check` | Build, run tests, verify the embedded bridge and standalone UI in installed Chrome |
| `npm run benchmark -- --ocp` | Reopen geometry in an independent installation of native Open Cascade. See the [prerequisite](docs/benchmark-results.md) |
| `npm run thumbnails` | Regenerate gallery images from the original examples after a kernel build |

Tests ran on Windows x64 with Node 22.23.4, Chrome and a WebGL2 GPU. Codex Desktop on macOS, Linux and mobile hosts remain unverified. See the [architecture](docs/architecture.md), [model format](docs/kernel.md), [contributor guide](CONTRIBUTING.md) and [third-party notices](THIRD_PARTY.md). This independent project has no affiliation with Anthropic or OpenAI.

# Architecture and evidence

## Why this design

| Candidate | Decision and evidence |
| --- | --- |
| Node + Replicad + Open Cascade WASM | Form uses this stack. The prototype produced a plate, shell and separate lid. The plate STEP round trip preserved the analytic volume. A separate WASM asset keeps the iframe small and avoids requiring Python on end-user machines. |
| Native OCCT via Python, CadQuery or build123d | Good alternative for a larger modeling surface. Native OCP provided a separate STEP reader in tests. Installing and supervising another runtime would complicate the cached plugin. |
| OpenSCAD, JSCAD or Manifold | Useful for mesh designs. The tested workflow needs editable analytic holes and direct B-rep STEP output. A mesh-only pipeline would need another representation for those cases. No head-to-head speed benchmark was run. |
| Three.js and React | Direct Three.js manages picking, camera and render scheduling. React renders controls and owns document state. No additional scene framework was necessary. |
| User-written general-purpose scripts | Excluded from project execution. The bounded expression language and constructive operations allow user edits and model turns to share the same validation path. |

## Flow

1. [Plugin registration](integration.md) starts a local stdio MCP process from the installed plugin cache. The application resource contains bundled HTML, styles, UI libraries and original example previews. The optional development server binds IPv4 loopback.
2. The host composer receives part IDs, feature location, current revision, workspace ID and any picked surface descriptor. A heartbeat records the active selection for 30 seconds. An optional session hint is hashed. A matching workspace or unambiguous active project is required to infer a target. The UI polls for changed revisions and also reacts to host notifications.
3. `builds_read` exposes project listings, source, geometry statistics, interference, history and PNG previews. `builds_change` creates, edits, undoes, redoes, restores and exports. Model reads omit imported base64 payloads. `builds_ui` returns full geometry in app-only tool metadata. All three share the store.
4. A proposed edit checks the revision, constructs a document copy and validates it in a separate Node process. The kernel compiles an expression tree into solids, checks topology, integrates surface area and volume, and triangulates. Cylindrical surface descriptors are indexed against surviving triangles. Import-only meshes follow a separate checked path. No user JavaScript, shell command, URL or arbitrary path is evaluated.
5. A short SQLite write transaction checks the revision again and publishes the new document, compressed display cache, sizes and snapshot atomically. Two concurrent changes based on one revision cannot both win. Revisions only increase, including after undo and restore. The previous good revision remains available on error. A legacy display cache without face descriptors is rebuilt on open.
6. The viewport uses Z-up millimeters, adaptive grids, clipped stencil caps, per-part visibility and local camera state. The hinge slider rotates a mesh around a declared axis. Checking a preview rebuilds the prospective solids for intersection tests. Only applying the pose commits the change.
7. STEP and STL rebuild from the chosen revision. 3MF uses the current display mesh with vertex welding, oriented-edge checks, named colors and optional shelf packing. JSON retains editable source. The model-facing PNG renderer uses a software depth buffer independent of the browser.

## Boundaries

Each geometry job runs in a separate process so a worker crash doesn’t take down the server. Each server runs up to three jobs at once under the current OS account. Workers have a reduced environment, a 45-second timer, a 512 MiB JS heap flag and limits on input and output. These limits don’t sandbox the OS or cap native or WASM memory. Take care with large files and files from unfamiliar sources. The worker runs with Node permissions that allow reads of the kernel and its WASM asset. The app can cancel its workspace job. If the host forwards MCP cancellation, the server stops the corresponding worker. Synchronous work and already committed changes cannot be interrupted.

See [the kernel guide](kernel.md) and [known limits](known-limitations.md). Form runs without a proprietary reference service.

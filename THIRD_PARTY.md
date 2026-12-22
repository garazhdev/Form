# Dependencies

Original Form code is covered by the [Form Source-Available License](LICENSE). The lockfile fixes the versions used by npm. The build collects the notices of bundled npm modules into `plugin/dist/LICENSES.txt`. esbuild also retains legal comments. The source repository omits generated bundles. No proprietary reference code, downloads, fonts, images or icons are required.

| Dependency | Purpose |
| --- | --- |
| [Replicad](https://github.com/sgenoud/replicad) 1.2.2 | MIT modeling API for OCCT |
| [replicad-opencascadejs](https://www.npmjs.com/package/replicad-opencascadejs) 1.2.1 | LGPL-2.1-only per package metadata. Custom OCCT distribution, separate replaceable WASM asset |
| [Open Cascade Technology](https://dev.opencascade.org/resources/licensing) | Underlying geometric modeling library. See upstream for license and exception |
| React, React DOM and Three.js | UI, 3D rendering and vector math |
| Lucide React | Icons with upstream ISC and applicable icon notices |
| MCP SDK, MCP Apps, OpenAI MCP Extensions, Zod | Stdio, iframe, host capabilities and schemas |
| fflate and saxes | ZIP and XML handling for print archives |
| esbuild, Playwright, Prettier | Local tooling for building, testing and formatting |
| cadquery-ocp-novtk | Optional independent native STEP reader for benchmarks. No Python runtime is bundled |

Two npm packages omitted upstream license files in their published archives. Build logic includes the [cfworker MIT notice](https://github.com/cfworker/cfworker/blob/master/LICENSE) and the applicable copyright and ISC notices from [saxes](https://github.com/lddubeau/saxes/blob/master/LICENSE).

Form ships as source. The local build copies the WASM file unchanged and bundles its JavaScript loader from the same package. You can replace the loader by rebuilding. Before redistributing compiled artifacts, review the corresponding source, relinking, license and notice obligations for the exact upstream build. The Form license for original files does not relicense those dependencies.

# Form in Codex Desktop

## Install and verify

Use a current Windows Codex Desktop build with local marketplace support, Node.js 22.23 or later, and npm. Inspect the local package and dependencies before installing. In a terminal at the checkout root, use the same Codex CLI for each step.

```sh
npm ci --ignore-scripts
npm run build
codex plugin marketplace add .
codex plugin add 3d-builds@local-builds
```

The dot tells Codex to register the current folder. When you install Form, Codex copies the plugin into its cache. A direct Git marketplace install from this source branch would lack `plugin/dist/server.mjs` and its companion files. Build locally before registering the marketplace.

Run `npm run desktop` for an optional health check. It compares the cached HTML with the local build and pings the app transport without listing projects. Server startup can initialize the local database. The check neither starts a model turn nor verifies the sidebar pixels. If Codex Design is installed, run `npm run desktop -- --with-design` to verify both plugins in an ephemeral app-server thread.

Open **Form** in the sidebar or use the [workspace link](codex://plugins/3d-builds@local-builds/app/workspace_global). Codex controls where the workspace opens, keyboard focus and the composer. Select a part and use a prompt such as “Increase the thickness of this part by 1 mm. Keep all hole centers fixed.” Codex processes requests and attached project details under your existing account. You don’t need a separate inference endpoint or API key.

Keep the checkout at its registered location. To update, rebuild and repeat the plugin add step. Bump the manifest and server versions for releases. When discovery works but the running UI is stale, refresh the plugin through Plugins or reopen Desktop when any active work is safe. Do not patch the application files. Check for another CLI first if a terminal and Desktop report different inventories.

## Removal

```sh
codex plugin remove 3d-builds@local-builds
codex plugin marketplace remove local-builds
```

These commands retain local projects, exports and this checkout. Use the same Codex home and executable that performed installation. The optional PowerShell helper in `scripts/install.ps1` is for users who prefer to automate these steps.

## Host boundary

The workspace reads the host theme, MCP Apps style variables, safe area and composer overlap through `src/bridge.js`. The optional color, font, radius and shadow variables feed `src/tokens.css`. The standalone page follows the system color scheme. Host fonts must be available locally. The editor samples its computed background for the WebGL clear color. Fabrication scenes retain their own lighting and stage colors.

The host owns messages, tool activity, streaming and turn cancellation. An MCP cancellation signal stops the associated geometry worker. The paperclip means Codex received the attached context. You still need to send your message to start generation. Reopen the request to retry a failed attachment. A new revision appears after the workspace receives the updated model.

| Boundary | Implementation |
| --- | --- |
| Local registration | `.agents/plugins/marketplace.json` exposes `plugin/`. The [Codex compatibility manifest](https://developers.openai.com/plugins/build/plugins) names `.mcp.json`, skills and the icon. The cache launches `node ./dist/server.mjs` in the packaged plugin directory. |
| Sidebar and thread | In `src/server.mjs`, app-only `workspace_global` and `workspace_thread` declare [OpenAI entrypoints](https://developers.openai.com/plugins/build/extensions). Both resolve `ui://builds-3d/workspace.html` as `text/html;profile=mcp-app` with fullscreen display metadata. No development server is needed. |
| App data | The iframe calls `builds_ui` for the interactive document, including display meshes. Results travel in tool metadata. Model tools return compact text. Tool permissions and input schemas differ across these paths. Store input validation still applies. |
| Model context | `src/bridge.js` coalesces context replacements, attaches the current project, revision, workspace and selection, and avoids reattaching unchanged context on every poll. The server hashes any optional host session hint. Active selection lookup matches the same hint, including its absence. All sessions still share the local project library. A workspace ID checks the edit target and grants no additional permissions. See the [MCP extensions specification](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md). |
| Model changes | `builds_read` resolves projects and retrieves editable source, measurements, previews or history. `builds_change` creates, edits, restores and exports. Explicit revisions protect against concurrent writes. The host handles natural-language generation and user approvals. |
| Display | Host theme overrides system preference. Safe-area and floating composer bounds are exposed through CSS variables. The host decides whether it supports native file downloads. Without that capability, the app can request a browser download, which a sandbox may block. |
| Development | `npm start` serves only `http://127.0.0.1:4338/`. Set `BUILDS_PORT` to change the port and `BUILDS_HOME` to isolate project data. The local server accepts same-origin JSON only. Other local processes can access it. Do not forward the port. Standalone does not supply a Codex composer. |

## Sidebar icons

Codex uses [MCP app label metadata](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#mcp-app-label) for the local server icon. The server advertises the plugin's blue cube as a 64 × 64 PNG data URI in the initialization handshake. The manifest also retains its SVG logo. The Desktop check verifies the image bytes and reports the icon type and dimensions for each tested server. A cached installation may need a plugin refresh. During development, rebuild before changing the plugin manifest version so automatic discovery sees the complete bundle.

## Visual inspection

`builds_read` with `action: "preview"` and a project ID returns a 640 × 480 PNG in MCP image content. Pass a list of part IDs in `selection` to isolate just those solids. The optional `view` accepts `iso`, `top`, `bottom`, `front` and `right`. A software depth buffer in `src/preview.mjs` projects saved assembly meshes, interpolates lighting from vertex normals, evaluates edge visibility and resolves four samples per pixel. The preview uses a fixed camera. Temporary viewport transforms, cut planes and visibility overrides stay in the interactive app. Use solid measurements and interference checks for dimensional decisions.

## Testing

After building, run `node scripts/bridge-check.mjs` with Google Chrome installed. It simulates the parent frame in headless Chromium, sends app calls to the built stdio server and uses a disposable project home under `.tmp`. It exercises the SDK handshake, theme, composer insets, app-only metadata, selection context, editing, revision conflicts, preview PNG, history, restore and file transfer.

The test then mounts the bundled HTML returned by MCP, selects the mounting plate, verifies an unchanged revision avoids a mesh reload, changes the width through the model-visible tool and checks the resulting input value. It simulates a floating composer, expands and hides it, then checks the full-height canvas, upper view controls and the floating lower tool strip in wide and compact layouts. Inspect `.tmp/bridge-workspace.png` and `.tmp/bridge-compact.png`. The standalone toolbar stays at the bottom. This test does not use a language model. Use the Desktop check above to validate installed plugin routing separately.

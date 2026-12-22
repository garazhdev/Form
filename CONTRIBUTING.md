# Contributing

Run `npm ci --ignore-scripts` followed by `npm run check` on Node 22.23 or newer with Chrome installed. The development server starts with `npm start`. Use a disposable BUILDS_HOME for manual experiments. Keep changes to a single behavior when practical.

If you change the geometry, add a test for dimensions or topology. Reopen an export and compare it with the original. For an interface change, check both themes, a narrow window, keyboard access and a bad input. Include the smallest reproducible project and the command used to test it. Use only original or redistributable examples and screenshots. Do not commit private host content or local configuration.

Explain what you saw, what you couldn’t test and whether the change affects older projects. Include applicable dependency notices and preserve the root license for original contributions.

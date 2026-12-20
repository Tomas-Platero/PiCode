# schemas

The JSON schemas pi publishes for its files (`mcp.json`, `models.json`, `settings.json`), copied as they are from the pi package pinned in `build/distribution/runtime.json`. The connector registers them in `package.json` (`jsonValidation`) so the editor validates and completes those files in the profile and in projects, without a network connection.

When pi is upgraded, they are copied again from `node_modules/@earendil-works/pi-coding-agent/schemas/`; `test/pi-schemas.test.ts` warns if they fall behind.

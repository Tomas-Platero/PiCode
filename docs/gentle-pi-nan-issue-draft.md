# NaN requests fail when jiti resolves the pi-ai subpath alias

## Environment

- gentle-pi 5.2.0 or 5.2.1
- pi 1.8.0, loading gentle-pi with jiti and pi's extension aliases

## Steps to reproduce

1. Load gentle-pi as a pi extension with the aliases from pi's extension loader.
2. Send a request using a NaN model.

## Actual result

The first request fails while loading the completions API:

```text
Cannot find module '<PiCode>/resources/pi-runtime/node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/pi-ai-extension-view.js/api/openai-completions.lazy'
Require stack: <PiCode>/data/pi-agent/npm/node_modules/gentle-pi/lib/nan-provider.ts
```

jiti applies the `@earendil-works/pi-ai` alias to the subpath and reports `MODULE_NOT_FOUND`. The fallback in `loadCompletionsApi()` handles `ERR_MODULE_NOT_FOUND` and `ERR_PACKAGE_PATH_NOT_EXPORTED`, but does not handle this CommonJS error code.

## Expected result

The request should load the compatibility API and proceed. Accepting `MODULE_NOT_FOUND` in the same catch condition allows the existing fallback to `@earendil-works/pi-ai/compat` to run. The issue was reproduced with jiti and the same aliases; adding this condition made the fallback work.

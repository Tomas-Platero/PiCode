# schemas

Los esquemas JSON que pi publica para sus ficheros (`mcp.json`, `models.json`, `settings.json`), copiados tal cual del paquete de pi fijado en `build/distribution/runtime.json`. El conector los registra en `package.json` (`jsonValidation`) para que el editor valide y complete esos ficheros del perfil y de los proyectos, sin red.

Al subir pi, se vuelven a copiar desde `node_modules/@earendil-works/pi-coding-agent/schemas/`; `test/pi-schemas.test.ts` avisa si se quedan atrás.

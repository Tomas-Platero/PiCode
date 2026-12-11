# ☁️ Copias a salvo y memoria en todas partes (Pro)

Las dos apagadas de serie (*Settings › Chat and agent*) y sin cambios en el servidor: usan recursos nuevos de la API de sync (`picodeSafeCopies`, `picodeMemory`), que ya exige Pro y cifra lo que guarda.

## Copias a salvo

- Tras cada respuesta que cambia archivos, se envían tal como quedaron.
- No viajan los archivos con claves o contraseñas por su nombre (`.env*`, `*.pem`, `*.key`, `auth.json`…) ni lo que ignora `.gitignore`.
- Hasta unos 3 MB por respuesta; el servidor conserva las 20 más recientes.
- *PiCode: Recover Files from the Cloud* las baja a una carpeta nueva; nunca sobrescribe.

## Memoria en todas partes

- Al abrir y cada 30 minutos: importa lo último de la nube y envía la memoria entera si cambió. La fusión la hace el propio engram (`export` / `import`); importar dos veces no duplica (comprobado el 2026-12-11 con un almacén de prueba).
- *PiCode: Sync Memory Now* lo hace al momento.
- Límite actual: 3 MB comprimidos.

## Sin probar

Contra la nube real: hace falta una cuenta Pro.

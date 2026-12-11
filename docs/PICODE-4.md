# PiCode 4.0

Rama: `feat/4.0` (desde `master`, tras la 3.2.1). Todo sale junto; nada se publica sin que el dueño lo diga.

> Lo que pasa en tu ordenador es **FREE**. Lo que usa nuestra nube es **PRO**. Nada de lo que hoy es gratis pasa a ser de pago.

## Qué trae

- **S1 · Ver todo dentro** (free): en *Artifacts*, PDF, vídeo, audio, CSV, Excel y Word se ven dentro de PiCode. PowerPoint sigue fuera.
- **S2 · Máquina del tiempo** (free): mejora el *Deshacer* de hoy. Recupera también lo que la IA borra con un comando, sigue ahí tras cerrar PiCode y deja volver a cualquier encargo anterior.
- **S3 · Código sin leer** (free): marca lo que la IA cambió y aún no se ha mirado, como el correo sin leer, y lo explica si se pide.
- **S4 · Comprobado** (free): al terminar, punto por punto lo pedido y la prueba de que está hecho.
- **S5 · Pulso** (free): qué IA va mejor, según cuánto se deshace o se repite.
- **S6 · Ahorro** (free): cuánto se lleva ahorrado con la caché y un aviso antes de cambiar de IA a media conversación.
- **S7 · Copias a salvo** (Pro): la máquina del tiempo también en la nube y cifrada.
- **S8 · Tu memoria en todas partes** (Pro): la memoria de los proyectos viaja a cada ordenador.
- **S9 · Comentarios de tu cliente** (Pro): quien abre un enlace compartido escribe un comentario debajo del archivo; llega a PiCode, el dueño decide si la IA lo arregla y el mismo enlace enseña la versión nueva.

Para después: PiCode en el móvil y el pulso de la comunidad.

## Tareas

| Tarea | Specs | Estado |
| --- | --- | --- |
| T1 Ver todo dentro | S1 | Hecho (`4ac5a362`) |
| T2 Máquina del tiempo | S2 | Hecho (`62aab6e4`) |
| T3 Código sin leer | S3 | Hecho (`462b54a4`) |
| T4 Comprobado | S4 | Hecho (`98933c0f`) |
| T5 Pulso y ahorro | S5, S6 | Hecho (`656dccaa`) |
| T6 Copias a salvo | S7 | Hecho (`132f834d`), sin probar contra la nube real |
| T7 Memoria y comentarios | S8, S9 | Hecho (`132f834d`, `34a846cb`; web `8f9db2a`), sin publicar |
| T8 Repaso, What's New, build | todas | Hecho; probado en la build lo que no necesita un modelo ni una cuenta |

## Para publicar (lo decide el dueño)

Hecho el 2026-12-11: servidor (#467), web con los comentarios (PiCode-Website #21 y #22) y política de privacidad.

Queda:

1. Subir `feat/4.0`, fusionarla en `master` y etiquetar `v4.0.0`.
2. Cambiar el «What changed» por el de [`RELEASE-4.0.0.md`](RELEASE-4.0.0.md).
3. Publicar las novedades en la web (PiCode-Website, rama `feat/whats-new-4`) y actualizar la wiki.
4. Limpiar las ramas temporales.

## Registro

- L1 · 2026-12-11 · El dueño: «pues ponte a ello en una rama nueva desde master», «la rama es sobre la 4.0 todo esteo va a al 4.0», «y haz también lo que había en el plan».

## Probado en la build (2026-12-11)

- Con un modelo real: cambios y *Deshacer*, volver atrás (recuperó un archivo borrado con un comando), código sin leer, *Comprobado*, ahorro y un CSV en *Artifacts*.
- Con la cuenta Pro: copias a salvo (subir y recuperar), memoria en la nube (sin duplicados al repetir) y un comentario de la web a PiCode.
- Sin probar: el aviso al cambiar de modelo (necesita una conversación muy larga) y la memoria llegando a un segundo ordenador.

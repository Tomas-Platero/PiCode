# Recuperación de actualizaciones

Rama: codex/fix-update-recovery. Comprobaciones: pruebas del conector y TypeScript.

## Specs

- S1: «La copia se borra antes de la primera respuesta».
- S2: «La actualización continúa si falla la copia».
- S3: «Pi y el motor de memoria quedan fuera de la recuperación».

## Tasks

- [x] T1 S1-S2: conservar y comprobar la copia; ruta directa; pruebas focalizadas superadas.
- [x] T2 S3: recuperación de pi y memoria; ruta directa; pruebas focalizadas superadas.
- [ ] T3 S1-S3: comprobación independiente y documentación; ruta directa; pendiente prueba en ventana y commit.

## Log

- L1: «hazlo», referido a los tres hallazgos de la revisión anterior.
- L2: La copia de Engram está pendiente por las restricciones de memoria del entorno.
- L3: La revisión independiente detectó que las restauraciones interrumpidas de pi y del motor no se reanudan, y que un fallo de instalación del motor puede bloquear otro intento. Pendiente corregir y probar esos casos antes de entregar.
- L4: Pasan 12 pruebas focalizadas y TypeScript. No se ha comprobado el flujo completo en la aplicación. La recuperación de errores al crear la sesión se añadió después de la revisión y está pendiente de comprobación.
- L5: Se añadieron pruebas de recuperación tras mover el runtime o el ejecutable y de una instalación del motor fallida con los archivos anteriores restaurados. Pasan 15 pruebas focalizadas, TypeScript y la suite del conector. La revisión independiente detectó que aún no se reanuda automáticamente al arrancar, que una terminación durante la instalación del motor deja un estado sin sellar, y que faltan garantías para restauraciones concurrentes. No se ha probado la aplicación instalada. No entregar estos cambios hasta resolver y verificar esos casos.
- L6: Se añadió una prueba de copia de preparación interrumpida: las 16 pruebas focalizadas pasan. El mecanismo de bloqueo encontrado en node_modules es una dependencia transitiva y no está declarado para el conector; no se ha integrado ni se ha probado su inclusión en el producto. Las tres tareas de L5 siguen pendientes.
- L7: La recuperación al arrancar cubre instalaciones y restauraciones interrumpidas; un mutex nativo ya distribuido en PiCode coordina los perfiles y el motor compartido. Se comprobó su carga con el bootstrap del portable y su exclusión entre procesos; no se ha probado una ventana interactiva con esta versión. Pasan 24 pruebas focalizadas, TypeScript y la suite del conector. La revisión independiente comprobó la espera del SDK y los reintentos. Los cambios permanecen sin commit ni publicación.

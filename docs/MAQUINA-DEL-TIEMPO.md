# ⏪ Máquina del tiempo

PiCode guarda cómo estaba el proyecto antes de cada encargo, para poder volver atrás.

## Qué ve el dueño

- **Deshacer estos cambios**, bajo la tarjeta de cada respuesta: ahora incluye lo que un comando creó, cambió o borró, y sigue funcionando después de cerrar PiCode.
- **La tarjeta de cambios** también lista los archivos que tocó un comando.
- ***PiCode: Go Back in Time*** (paleta): lista de encargos; al elegir uno, el proyecto vuelve a como estaba antes de él (ese y los posteriores).
- Nunca pisa trabajo del dueño: un archivo cambiado después se queda como está.

## Qué cubre y qué no

Cubre los archivos de la carpeta del chat. Fuera: lo que ignora `.gitignore`, `node_modules`, `.git`, archivos de más de 2 MB y proyectos de más de 40.000 archivos (en ese caso queda el *Deshacer* de antes, solo para lo que escriben las herramientas). Se guardan los últimos 100 encargos o 14 días.

## Cómo funciona

`turn-snapshots.ts` (sin `vscode`) guarda cada contenido una sola vez, comprimido, en el almacenamiento de la extensión (`time-machine/`), nunca en el proyecto ni en su `.git`, y no viaja con la sincronización. `time-machine-live.ts` lo conecta al editor.

Medido el 2026-12-11 en este repositorio (14.500 archivos): primera copia 6,8 s y 114 MB; las siguientes 0,8 s.

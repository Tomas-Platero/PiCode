# 💚 Bienestar: descansos, silencio y un repaso

Objetivo: una página **Wellbeing** en *Settings*, como la de la app de escritorio de Claude, con tres
bloques: recordatorios de descanso, horas de silencio y un informe de cómo se usa pi. Rama:
`feat/wellbeing`. Decisión: ADR-051 en [`DECISIONS.md`](DECISIONS.md).

> *"Me gustaría algo de esto"* — 2026-12-01, sobre la página *Configuración › Bienestar* de Claude
> (recordatorios de descanso, horas de silencio y *Tu informe*).

## Qué ve la persona

En **Settings › Preferences › Wellbeing** (icono de corazón, tras *Keyboard*):

| Bloque | Qué hace |
| --- | --- |
| ☕ **Break reminders** | *Remind me after* (Off, 30 min, 45 min, 1 h, 90 min, 2 h) y *Then remind me every* (10–60 min). Tras ese rato seguido con pi sale un aviso amable con **Snooze 15 min** y **Change reminders**. De serie está apagado. |
| 🔕 **Quiet hours** | Siete botones redondos con los días (en el idioma del editor) y *From → To* cada media hora. La fila dice *Off*, *On* o *Quiet now*. Si se escribe a pi en esas horas, un aviso lo recuerda **una vez por tramo**, con **Change quiet hours**. Nunca bloquea. |
| 📈 **Your report** | *View* abre el informe debajo, sin salir de la página: últimos 7 o 30 días, cuatro cifras (conversaciones, tiempo juntos, mensajes enviados, días con pi), una barra por día, una franja de 24 horas con la hora más activa y el porcentaje de madrugada, y tres listas: proyectos, modelos y conversaciones que más tiempo llevaron. Si más del 20 % del tiempo fue entre las 22:00 y las 06:00, sugiere poner horas de silencio. |

Todo funciona igual en *Agent* y en *Editor*: la ventana *Settings* es la misma en los dos diseños, y
los avisos son los del editor.

## Cómo funciona

- **Tiempo con pi** (`picodeWellbeingData.ts`): cuenta como actividad enviar un mensaje y cada minuto
  en que pi trabaja (respuesta, mensajes en cola o trabajos en segundo plano, lo mismo que la pastilla
  de estado). Diez minutos sin actividad son un descanso: la siguiente actividad empieza un tramo
  nuevo. El aviso espera a que la ventana tenga el foco y, con dos ventanas abiertas, solo lo da una
  (marca compartida en el almacenamiento de la aplicación).
- **Horas de silencio**: un tramo que pasa de medianoche pertenece al día en que empieza (viernes
  22:00–08:00 cubre la madrugada del sábado aunque el sábado no tenga horas propias).
- **Informe** (`extensions/picode/src/wellbeing-report.ts`, orden `picode.wellbeing.report`): lee los
  transcritos de pi en el perfil de PiCode (`<perfil>/sessions/*/*.jsonl`) que cambiaron en el periodo.
  El tiempo activo es la suma de huecos entre entradas de hasta 5 minutos; los huecos más largos son
  pausas. Se cuentan solo conversaciones con algún mensaje de la persona y se dejan fuera las
  delegaciones a otros agentes (cabecera con `parentSession`). Los temas son los títulos que pi da a
  sus conversaciones. Al editor solo llegan cifras, nombres de carpeta, de modelo y títulos: nunca el
  texto de las conversaciones, y nada sale del equipo.

## Ajustes

| Clave | Valor de serie |
| --- | --- |
| `picode.wellbeing.breakReminders.after` | `0` (apagado) |
| `picode.wellbeing.breakReminders.every` | `30` |
| `picode.wellbeing.quietHours.days` | `[]` (0 domingo … 6 sábado) |
| `picode.wellbeing.quietHours.start` | `"22:00"` |
| `picode.wellbeing.quietHours.end` | `"08:00"` |

## Pruebas

- `src/vs/workbench/contrib/picode/browser/test/picodeWellbeingData.test.ts`: cuándo toca el aviso,
  el descanso que reinicia el tramo, posponer, apagar, horas de silencio (de día, de noche, sin días) y
  las cifras del informe.
- `extensions/picode/test/wellbeing-report.test.ts` (entra en `npm run test:connector`): tiempo activo
  sin pausas largas, rankings, delegaciones y periodo, un día por día, y que solo se abren los
  transcritos del periodo.

## Límites conocidos

- El tiempo con pi se cuenta por ventana; la marca compartida solo evita el aviso doble.
- El informe no distingue el tiempo leyendo una respuesta del tiempo esperando: cuenta lo que hay
  entre entradas de la conversación.
- La web (*What's New* en `PiCode-Website`) no tiene todavía la página de esta novedad.

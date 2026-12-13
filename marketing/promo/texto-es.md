# 🤖 PiCode, un editor de código gratis con IA para Windows

Llevo un tiempo haciendo PiCode, un editor de código para Windows con la IA dentro. Describes un cambio en el chat, la IA lo hace en tus archivos y tú puedes revisarlo o deshacerlo.

Está construido sobre **VSCodium**, **Pi**, **Gentle AI** y **Engram**, cuatro proyectos de código abierto sin los que no existiría. Más abajo explico qué aporta cada uno.

Como el editor viene de VS Code, si lo has usado ya sabes manejarlo. Es gratis y también de código abierto.

![PiCode con un encargo terminado y los archivos que ha cambiado](https://raw.githubusercontent.com/Tomas-Platero/PiCode/master/resources/picode/screenshots/layout-agent.png)

## 👀 Revisar los cambios de la IA

Cuando la IA cambia varios archivos de golpe, cuesta acordarse de cuáles has mirado ya. En PiCode:

- 📬 **Archivos sin revisar.** Cada archivo que cambia la IA queda marcado hasta que lo abres, como un correo sin leer.
- ✅ **Comprobación de cada encargo.** Al terminar, ves la lista de lo que pediste y el comando con el que ha comprobado cada punto.
- ⏪ **Volver atrás.** Puedes deshacer cualquier encargo, aunque hayan pasado días. También recupera archivos que la IA haya borrado con un comando.

## 👥 Varios agentes a la vez

Cuando el encargo es grande, PiCode puede repartirlo entre varios agentes. En el chat ves qué está haciendo cada uno, y puedes seguir escribiendo mientras trabajan.

Los comandos normales los ejecuta sin preguntar. Antes de algo delicado, como borrar un archivo, te pide permiso, y puedes aceptar, rechazarlo o responder con otra indicación.

![Tres agentes revisando código y PiCode pidiendo permiso para borrar](https://raw.githubusercontent.com/Tomas-Platero/PiCode/master/resources/picode/screenshots/chat.png)

También puede:

- 📋 **Preparar un plan antes de empezar.** No cambia nada hasta que lo apruebas.
- 🌐 **Probar las páginas web que cambia.** Las abre en el navegador integrado y corrige lo que ve mal.
- 🧠 **Recordar las decisiones del proyecto,** para que no tengas que explicarlas otra vez en cada chat.

## 🪟 Dos diseños: Agent y Editor

En **Agent**, el chat ocupa el centro y los cambios se ven al lado. Es cómodo cuando la IA hace la mayor parte del trabajo. En **Editor**, el centro es tu código y el chat queda a un lado, como en VS Code.

Puedes cambiar de uno a otro con un clic, sin reiniciar. Aquí se ven los dos:

![Una barra pasa del diseño Agent al diseño Editor y vuelve](https://raw.githubusercontent.com/Tomas-Platero/PiCode/master/marketing/promo/agent-editor.gif)

## 🔌 Modelos y cuentas de IA

Puedes entrar con tu plan de ChatGPT, Claude o Copilot, o usar una clave de API. Cada agente puede tener su propio modelo, por ejemplo uno más barato para las tareas sencillas.

![Las cuentas y los proveedores de IA que se pueden conectar](https://raw.githubusercontent.com/Tomas-Platero/PiCode/master/resources/picode/screenshots/chat-settings.png)

## ❤️ Los proyectos en los que se basa PiCode

Yo los he unido en un solo editor y he añadido lo que faltaba entre ellos. Buena parte del mérito es de quienes los hacen:

- 🧩 **[VSCodium](https://vscodium.com)**, de su comunidad: es la base del editor. Publica VS Code sin la marca ni la telemetría de Microsoft. El código original es del equipo de [VS Code](https://github.com/microsoft/vscode).
- 🤖 **[Pi](https://pi.dev)**, de Mario Zechner y su comunidad: es el agente que lee tu código, lo cambia y ejecuta los comandos.
- 🎩 **[Gentle AI](https://github.com/Gentleman-Programming/gentle-ai)**, de Gentleman Programming: aporta los agentes especialistas, el reparto del trabajo y la revisión de código.
- 🧠 **[Engram](https://github.com/Gentleman-Programming/engram)**, también de Gentleman Programming: es la memoria, donde se guardan las decisiones de cada proyecto.

También puedes usarlos por separado, sin PiCode. Si te resultan útiles, una estrella en sus repositorios les ayuda.

## 💶 Precio

**Todo lo que PiCode hace en tu ordenador es gratis**, sin cuenta y sin periodo de prueba. El modelo de IA lo pagas aparte, a tu proveedor.

El plan **Pro cuesta 10 € al mes** e incluye lo que necesita la nube:

- ☁️ Tu configuración, tu memoria y los chats de la última semana, en todos tus ordenadores.
- 🐙 Tus incidencias de GitHub y Jira, dentro del editor.
- 🔗 Enlaces para compartir los archivos que crea la IA y recibir comentarios.
- 🛟 Copias en la nube de los archivos que cambia la IA.

## 📌 Antes de descargarlo

- 🪟 De momento es **solo para Windows**.
- 🛡️ El instalador todavía no está firmado, así que Windows puede avisarte la primera vez que lo abras.
- 🌍 Está en español y en otros 13 idiomas. En las capturas lo ves en inglés.

## 🙌 Descarga y comentarios

Si lo pruebas y algo falla o echas en falta alguna función, cuéntamelo aquí o en GitHub. Me ayuda mucho a decidir qué arreglar primero.

⬇️ **Descarga:** https://www.getpicode.app  
⭐ **Código:** https://github.com/Tomas-Platero/PiCode

*PiCode es un proyecto independiente: ninguno de estos equipos lo patrocina. Gracias a todos por hacer su trabajo en abierto.*

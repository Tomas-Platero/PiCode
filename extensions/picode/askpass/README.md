# askpass

El ayudante al que `git`, `ssh` y `sudo -A` piden la contraseña cuando un comando de pi la necesita: se la pregunta a la ventana de PiCode, que la pide en un cuadro enmascarado, y se la entrega solo a ese programa (`src/askpass.ts`). `picode-askpass.cmd` y `picode-askpass.sh` lo arrancan con el propio binario del editor haciendo de Node.

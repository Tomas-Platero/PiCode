# askpass

The helper `git`, `ssh` and `sudo -A` ask for a password when a pi command needs one: it asks the PiCode window, which prompts for it in a masked box, and gives it only to that program (`src/askpass.ts`). `picode-askpass.cmd` and `picode-askpass.sh` start it using the editor's own binary as Node.

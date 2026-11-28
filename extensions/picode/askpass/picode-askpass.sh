#!/bin/sh
# Runs the askpass helper with the editor's binary acting as Node.
ELECTRON_RUN_AS_NODE=1 exec "$PICODE_ASKPASS_NODE" "$(dirname "$0")/picode-askpass.js" "$@"

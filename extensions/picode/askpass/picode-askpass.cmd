@echo off
set ELECTRON_RUN_AS_NODE=1
"%PICODE_ASKPASS_NODE%" "%~dp0picode-askpass.js" %*

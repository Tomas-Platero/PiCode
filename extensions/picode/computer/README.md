The Windows helper PiCode uses to look at and drive a window ([`docs/CONTROL-DEL-PC.md`](../../../docs/CONTROL-DEL-PC.md)).

* `helper.ps1` compiles and starts it with what Windows already ships.
* `helper.cs` captures the window, reads its elements, acts in the background (UI Automation and messages) or, with separate permission, with the real mouse and keyboard, and shows the frame, banner and stop button.

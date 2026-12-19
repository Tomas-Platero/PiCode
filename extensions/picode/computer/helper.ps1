param([string]$StopText = 'Stop')
# Compiles helper.cs with the compiler Windows ships and runs it. Nothing is installed or downloaded.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes, WindowsBase, System.Web.Extensions
$references = @('System.Windows.Forms', 'System.Drawing', 'UIAutomationClient', 'UIAutomationTypes', 'WindowsBase', 'System.Web.Extensions') |
	ForEach-Object { $name = $_; ([AppDomain]::CurrentDomain.GetAssemblies() | Where-Object { $_.GetName().Name -eq $name } | Select-Object -First 1).Location }
Add-Type -Path (Join-Path $PSScriptRoot 'helper.cs') -ReferencedAssemblies $references
[PiCodeComputer]::Run($StopText)

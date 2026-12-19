// A window of our own for testing "control the PC" end to end (test/computer-control-live.test.ts).
// Compiled by the test with the C# compiler Windows ships (C# 5); nothing here touches another program.
//
//   computer-testwindow.exe <state file> <x> <y> <width> <height> <kind>
//
// kinds: form  - a form with a text box, a button, a check box, a password box and a panel that counts clicks
//        cover - an opaque form that lies over whatever is under it, without taking the keyboard
//        own   - a bare window whose class is one that draws itself (UWP-like): UI Automation sees nothing in it
// The form writes what it holds to the state file after every change, so a test can read it back.
using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

public static class TestWindow
{
	private delegate IntPtr WndProc(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam);

	[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
	private struct WNDCLASS { public uint style; public WndProc proc; public int clsExtra, wndExtra; public IntPtr instance, icon, cursor, background; public string menu, name; }

	[DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern ushort RegisterClass(ref WNDCLASS cls);
	[DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr CreateWindowEx(uint ex, string cls, string title, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr param);
	[DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr DefWindowProc(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam);
	[DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hwnd, int command);
	[DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();

	/** Kept in a field: the window class holds only a pointer to it, and a collected delegate crashes the window. */
	private static WndProc proc;

	private sealed class Cover : Form
	{
		protected override bool ShowWithoutActivation { get { return true; } }
		protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x08000000 | 0x00000080; return p; } }
	}

	private sealed class Panelled : Form
	{
		public readonly TextBox Notes = new TextBox(), Who = new TextBox(), Secret = new TextBox();
		public readonly Button Save = new Button();
		public readonly CheckBox Agree = new CheckBox();
		public readonly Panel Pad = new Panel();
		public int Clicks, Pads, Activations;
		private readonly string state;

		protected override bool ShowWithoutActivation { get { return true; } }
		protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x08000000; return p; } }

		public Panelled(string state)
		{
			this.state = state;
			Text = "PiCode test window";
			Notes.Multiline = true; Notes.AccessibleName = "Notes"; Notes.SetBounds(10, 10, 300, 100);
			Who.AccessibleName = "Name"; Who.SetBounds(10, 120, 300, 24);
			Secret.AccessibleName = "Secret"; Secret.UseSystemPasswordChar = true; Secret.SetBounds(10, 150, 300, 24);
			Save.Text = "Save"; Save.SetBounds(10, 180, 90, 28);
			Agree.Text = "I agree"; Agree.SetBounds(120, 182, 120, 24);
			Pad.BackColor = Color.LightSteelBlue; Pad.SetBounds(10, 220, 300, 60); Pad.AccessibleName = "Pad";
			Save.Click += delegate { Clicks++; Write(); };
			Agree.CheckedChanged += delegate { Write(); };
			Notes.TextChanged += delegate { Write(); };
			Who.TextChanged += delegate { Write(); };
			Pad.MouseDown += delegate { Pads++; Write(); };
			Controls.AddRange(new Control[] { Notes, Who, Secret, Save, Agree, Pad });
			Activated += delegate { Activations++; Write(); };
			Shown += delegate { Write(); };
		}

		public void Write()
		{
			var text = new StringBuilder();
			text.Append("clicks=" + Clicks + "\n");
			text.Append("pads=" + Pads + "\n");
			text.Append("agree=" + (Agree.Checked ? 1 : 0) + "\n");
			text.Append("name=" + Who.Text.Replace("\r", "\\r").Replace("\n", "\\n") + "\n");
			text.Append("secret=" + Secret.Text + "\n");
			text.Append("notes=" + Notes.Text.Replace("\r", "\\r").Replace("\n", "\\n") + "\n");
			text.Append("activations=" + Activations + "\n");
			text.Append("foreground=" + (GetForegroundWindow() == Handle ? 1 : 0) + "\n");
			File.WriteAllText(state, text.ToString());
		}
	}

	[STAThread]
	public static void Main(string[] args)
	{
		var state = args[0];
		int x = int.Parse(args[1]), y = int.Parse(args[2]), w = int.Parse(args[3]), h = int.Parse(args[4]);
		var kind = args[5];
		if (kind == "own")
		{
			var cls = new WNDCLASS();
			proc = delegate (IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam) { return DefWindowProc(hwnd, message, wParam, lParam); };
			cls.proc = proc;
			cls.name = "Windows.UI.Core.CoreWindow";
			RegisterClass(ref cls);
			var window = CreateWindowEx(0x08000000, cls.name, "PiCode own-drawn test window", 0x10CF0000, x, y, w, h, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
			ShowWindow(window, 4);
			File.WriteAllText(state, "ready=1\n");
			Application.Run();
			return;
		}
		Form form = kind == "cover" ? (Form)new Cover() : new Panelled(state);
		if (kind == "cover") { form.Text = "PiCode cover"; form.BackColor = Color.DarkOrange; }
		form.StartPosition = FormStartPosition.Manual;
		form.Bounds = new Rectangle(x, y, w, h);
		if (kind == "cover") { form.TopMost = true; File.WriteAllText(state, "ready=1\n"); }
		Application.Run(form);
	}
}

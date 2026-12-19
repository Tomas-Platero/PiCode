// PiCode's Windows helper for "control the PC" (docs/CONTROL-DEL-PC.md).
// One JSON request per line on stdin, one JSON answer per line on stdout. It only looks at and acts on
// the one window a request names; which windows may be named is decided by the editor, not here.
// Compiled at start by helper.ps1 with the C# compiler Windows ships (C# 5).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Forms;

public static class PiCodeComputer
{
	private delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);

	[StructLayout(LayoutKind.Sequential)] private struct RECT { public int Left, Top, Right, Bottom; }
	[StructLayout(LayoutKind.Sequential)] private struct POINT { public int X, Y; }
	[StructLayout(LayoutKind.Sequential)] private struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr extra; }
	[StructLayout(LayoutKind.Sequential)] private struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr extra; }
	[StructLayout(LayoutKind.Explicit)] private struct INPUTUNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
	[StructLayout(LayoutKind.Sequential)] private struct INPUT { public uint type; public INPUTUNION u; }

	[DllImport("user32.dll")] private static extern bool EnumWindows(EnumProc proc, IntPtr lParam);
	[DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr hwnd, EnumProc proc, IntPtr lParam);
	[DllImport("user32.dll")] private static extern bool IsWindow(IntPtr hwnd);
	[DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hwnd);
	[DllImport("user32.dll")] private static extern bool IsIconic(IntPtr hwnd);
	[DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hwnd, int command);
	[DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);
	[DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr hwnd, StringBuilder text, int max);
	[DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
	[DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
	[DllImport("user32.dll")] private static extern int GetWindowLong(IntPtr hwnd, int index);
	[DllImport("user32.dll")] private static extern bool PrintWindow(IntPtr hwnd, IntPtr hdc, uint flags);
	[DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
	[DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hwnd);
	[DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int width, int height, uint flags);
	[DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(POINT point);
	[DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
	[DllImport("user32.dll")] private static extern bool GetCursorPos(out POINT point);
	[DllImport("user32.dll")] private static extern bool SetCursorPos(int x, int y);
	[DllImport("user32.dll", SetLastError = true)] private static extern uint SendInput(uint count, INPUT[] inputs, int size);
	[DllImport("user32.dll")] private static extern short GetAsyncKeyState(int key);
	[DllImport("user32.dll")] private static extern bool SetProcessDpiAwarenessContext(IntPtr context);
	[DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out int value, int size);
	[DllImport("kernel32.dll")] private static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
	[DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
	[DllImport("advapi32.dll")] private static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
	[DllImport("advapi32.dll")] private static extern bool GetTokenInformation(IntPtr token, int infoClass, out int info, int length, out int returned);

	private const int MaxShot = 1280;
	private const int MaxElements = 150;

	private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
	/** When Stop was last pressed (ms since 1970). Each chat says when its last message was sent. */
	private static long stoppedAt;
	private static long since;
	private static Banner banner;

	/** What the last look at a window saw, so a later "element 7" means the same element. */
	private sealed class Seen
	{
		public double Scale = 1;
		public readonly Dictionary<string, AutomationElement> Elements = new Dictionary<string, AutomationElement>();
	}
	private static readonly Dictionary<long, Seen> Looks = new Dictionary<long, Seen>();

	private sealed class Refusal : Exception { public Refusal(string message) : base(message) { } }

	/** One strip of the frame around the screen in use. Clicks and the keyboard go straight through it. */
	private sealed class Edge : Form
	{
		public Edge(double opacity)
		{
			FormBorderStyle = FormBorderStyle.None;
			ShowInTaskbar = false;
			TopMost = true;
			StartPosition = FormStartPosition.Manual;
			BackColor = Color.FromArgb(47, 129, 247);
			Opacity = opacity;
		}

		protected override bool ShowWithoutActivation { get { return true; } }

		protected override CreateParams CreateParams
		{
			get
			{
				var p = base.CreateParams;
				p.ExStyle |= 0x08000000 | 0x00000080 | 0x00000020 | 0x00080000; // no activate, tool, click-through, layered
				return p;
			}
		}

		public void Place(Rectangle where)
		{
			if (!Visible) { Show(); }
			// After Show: a form smaller than a title bar is only that small once it exists.
			SetWindowPos(Handle, new IntPtr(-1), where.X, where.Y, where.Width, where.Height, 0x0010);
		}
	}

	/** The frame: a firm line at the very edge and a fainter one inside it, so it reads as a glow. */
	private static readonly Edge[] Frame = new Edge[8];

	private static void ShowFrame(Rectangle screen)
	{
		for (var i = 0; i < Frame.Length; i++)
		{
			if (Frame[i] == null) { Frame[i] = new Edge(i < 4 ? 0.95 : 0.35); }
			int thick = i < 4 ? 4 : 7, inset = i < 4 ? 0 : 4;
			var inner = Rectangle.Inflate(screen, -inset, -inset);
			var side = i % 4;
			Frame[i].Place(side == 0 ? new Rectangle(inner.X, inner.Y, inner.Width, thick)
				: side == 1 ? new Rectangle(inner.X, inner.Bottom - thick, inner.Width, thick)
				: side == 2 ? new Rectangle(inner.X, inner.Y + thick, thick, inner.Height - 2 * thick)
				: new Rectangle(inner.Right - thick, inner.Y + thick, thick, inner.Height - 2 * thick));
		}
	}

	private static void HideAll()
	{
		banner.Hide();
		foreach (var edge in Frame) { if (edge != null) { edge.Hide(); } }
	}

	/** The strip that says PiCode is at work, with its Stop button. It never takes the keyboard. */
	private sealed class Banner : Form
	{
		private readonly Label label = new Label();
		private readonly System.Windows.Forms.Timer hide = new System.Windows.Forms.Timer();

		public Banner(string stopText)
		{
			FormBorderStyle = FormBorderStyle.None;
			ShowInTaskbar = false;
			TopMost = true;
			StartPosition = FormStartPosition.Manual;
			BackColor = Color.FromArgb(24, 27, 36);
			Size = new Size(460, 40);
			label.SetBounds(14, 0, 336, 40);
			label.TextAlign = ContentAlignment.MiddleLeft;
			label.ForeColor = Color.White;
			label.Font = new Font("Segoe UI", 9.5f);
			label.AutoEllipsis = true;
			var button = new Button();
			button.Text = stopText;
			button.SetBounds(358, 6, 94, 28);
			button.FlatStyle = FlatStyle.Flat;
			button.FlatAppearance.BorderSize = 0;
			button.BackColor = Color.FromArgb(220, 62, 66);
			button.ForeColor = Color.White;
			button.Font = new Font("Segoe UI", 9f, FontStyle.Bold);
			button.Click += delegate { Halt(); };
			Controls.Add(label);
			Controls.Add(button);
			hide.Interval = 20000;
			hide.Tick += delegate { hide.Stop(); HideAll(); };
		}

		protected override bool ShowWithoutActivation { get { return true; } }

		protected override CreateParams CreateParams
		{
			get
			{
				var p = base.CreateParams;
				p.ExStyle |= 0x08000000 | 0x00000080; // no activate, tool window
				return p;
			}
		}

		public void Announce(string text, IntPtr window)
		{
			var screen = Screen.FromHandle(window);
			ShowFrame(screen.Bounds);
			Location = new Point(screen.WorkingArea.X + (screen.WorkingArea.Width - Width) / 2, screen.WorkingArea.Y + 16);
			label.Text = text;
			hide.Stop();
			hide.Start();
			if (!Visible) { Show(); }
		}

		public void Halt()
		{
			Interlocked.Exchange(ref stoppedAt, Now());
			HideAll();
		}
	}

	public static void Run(string stopText)
	{
		SetProcessDpiAwarenessContext(new IntPtr(-4));
		Console.InputEncoding = new UTF8Encoding(false);
		var output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
		output.AutoFlush = true;
		banner = new Banner(stopText);
		var handle = banner.Handle;
		// Ctrl+Alt+Shift+X stops, wherever the keyboard is. Read rather than registered: each editor
		// window has its own helper, and only one could register it.
		var keys = new System.Windows.Forms.Timer();
		keys.Interval = 60;
		keys.Tick += delegate { if (Down(0x11) && Down(0x12) && Down(0x10) && Down(0x58)) { banner.Halt(); } };
		keys.Start();
		var reader = new Thread(delegate ()
		{
			string line;
			while ((line = Console.In.ReadLine()) != null)
			{
				output.WriteLine(Answer(line));
			}
			Environment.Exit(0);
		});
		reader.IsBackground = true;
		reader.SetApartmentState(ApartmentState.MTA);
		reader.Start();
		Application.Run();
	}

	private static string Answer(string line)
	{
		object id = null;
		try
		{
			var request = Json.Deserialize<Dictionary<string, object>>(line);
			request.TryGetValue("id", out id);
			var result = Handle(request);
			result["id"] = id;
			result["ok"] = true;
			return Json.Serialize(result);
		}
		catch (Exception error)
		{
			var result = new Dictionary<string, object>();
			result["id"] = id;
			result["ok"] = false;
			result["error"] = error is Refusal ? error.Message : "Windows would not do it: " + error.Message;
			return Json.Serialize(result);
		}
	}

	private static string Text(Dictionary<string, object> r, string key)
	{
		object value;
		return r.TryGetValue(key, out value) && value != null ? Convert.ToString(value) : null;
	}

	private static int? Number(Dictionary<string, object> r, string key)
	{
		object value;
		return r.TryGetValue(key, out value) && value != null ? (int?)Convert.ToInt32(value) : null;
	}

	private static Dictionary<string, object> Handle(Dictionary<string, object> request)
	{
		var op = Text(request, "op");
		var result = new Dictionary<string, object>();
		if (op == "windows")
		{
			result["windows"] = Windows();
			return result;
		}
		if (op == "done")
		{
			banner.BeginInvoke(new Action(delegate { HideAll(); }));
			return result;
		}
		var window = new IntPtr(Convert.ToInt64(request["window"]));
		if (!IsWindow(window)) { throw new Refusal("That window is no longer open."); }
		if (op == "info")
		{
			return Describe(window);
		}
		object sent;
		since = request.TryGetValue("since", out sent) && sent != null ? Convert.ToInt64(sent) : 0;
		Stopped();
		var pid = Number(request, "pid");
		if (pid != null && (int)Process(window) != pid.Value) { throw new Refusal("That window now belongs to another program. List the windows again."); }
		var announce = Text(request, "banner");
		if (announce != null) { banner.BeginInvoke(new Action(delegate { banner.Announce(announce, window); })); }
		if (op == "look") { return Look(window, Number(request, "shot") != 0); }
		NotInUse();
		if (op == "click") { Click(window, request); }
		else if (op == "type") { Type(window, request); }
		else if (op == "key") { Key(window, Text(request, "keys")); }
		else if (op == "scroll") { Scroll(window, request); }
		else { throw new Refusal("Unknown request."); }
		return result;
	}

	private static long Now()
	{
		return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
	}

	private static bool Down(int key) { return (GetAsyncKeyState(key) & 0x8000) != 0; }

	// ---- windows -----------------------------------------------------------------------------

	private static uint Process(IntPtr window)
	{
		uint pid;
		GetWindowThreadProcessId(window, out pid);
		// Packaged apps sit inside a frame of another program: the one that matters is the child's.
		if (Name(pid) == "applicationframehost")
		{
			uint inner = 0;
			EnumChildWindows(window, delegate (IntPtr child, IntPtr l)
			{
				uint other;
				GetWindowThreadProcessId(child, out other);
				if (other != pid) { inner = other; return false; }
				return true;
			}, IntPtr.Zero);
			if (inner != 0) { return inner; }
		}
		return pid;
	}

	private static string Name(uint pid)
	{
		try { return System.Diagnostics.Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant(); }
		catch { return ""; }
	}

	private static bool Elevated(uint pid)
	{
		var process = OpenProcess(0x1000, false, pid);
		if (process == IntPtr.Zero) { return true; }
		IntPtr token;
		try
		{
			if (!OpenProcessToken(process, 0x0008, out token)) { return true; }
			int elevated, returned;
			var read = GetTokenInformation(token, 20, out elevated, 4, out returned);
			CloseHandle(token);
			return !read || elevated != 0;
		}
		finally { CloseHandle(process); }
	}

	private static Dictionary<string, object> Describe(IntPtr window)
	{
		var title = new StringBuilder(300);
		GetWindowText(window, title, title.Capacity);
		var kind = new StringBuilder(120);
		GetClassName(window, kind, kind.Capacity);
		var pid = Process(window);
		var result = new Dictionary<string, object>();
		result["window"] = window.ToInt64();
		result["pid"] = (int)pid;
		var app = Name(pid);
		result["app"] = app == "applicationframehost" ? "" : app;
		result["title"] = title.ToString();
		result["kind"] = kind.ToString();
		result["elevated"] = Elevated(pid);
		return result;
	}

	private static List<object> Windows()
	{
		var list = new List<object>();
		var own = (uint)System.Diagnostics.Process.GetCurrentProcess().Id;
		EnumWindows(delegate (IntPtr window, IntPtr l)
		{
			if (!IsWindowVisible(window) || (GetWindowLong(window, -20) & 0x80) != 0) { return true; }
			int cloaked;
			if (DwmGetWindowAttribute(window, 14, out cloaked, 4) == 0 && cloaked != 0) { return true; }
			var title = new StringBuilder(300);
			if (GetWindowText(window, title, title.Capacity) == 0) { return true; }
			uint pid;
			GetWindowThreadProcessId(window, out pid);
			if (pid != own) { list.Add(Describe(window)); }
			return list.Count < 60;
		}, IntPtr.Zero);
		return list;
	}

	// ---- looking -----------------------------------------------------------------------------

	private static RECT Bounds(IntPtr window)
	{
		if (IsIconic(window))
		{
			ShowWindow(window, 4); // shown again without taking the keyboard
			Thread.Sleep(350);
		}
		RECT rect;
		GetWindowRect(window, out rect);
		if (rect.Right - rect.Left < 2 || rect.Bottom - rect.Top < 2) { throw new Refusal("That window has nothing to show."); }
		return rect;
	}

	private static Dictionary<string, object> Look(IntPtr window, bool shot)
	{
		var rect = Bounds(window);
		int width = rect.Right - rect.Left, height = rect.Bottom - rect.Top;
		var saw = new Seen();
		saw.Scale = Math.Min(1.0, (double)MaxShot / Math.Max(width, height));
		Looks[window.ToInt64()] = saw;
		var shotScale = saw.Scale;
		var result = new Dictionary<string, object>();
		var w = Math.Max(1, (int)(width * shotScale));
		var h = Math.Max(1, (int)(height * shotScale));
		result["width"] = w;
		result["height"] = h;
		if (shot)
		{
			// The window draws itself: nothing lying over it, and nothing around it, is in the picture.
			using (var full = new Bitmap(width, height, PixelFormat.Format32bppArgb))
			{
				using (var g = Graphics.FromImage(full))
				{
					var hdc = g.GetHdc();
					var drawn = PrintWindow(window, hdc, 2);
					g.ReleaseHdc(hdc);
					if (!drawn) { throw new Refusal("That window could not be captured."); }
				}
				using (var small = new Bitmap(full, w, h))
				using (var bytes = new MemoryStream())
				{
					small.Save(bytes, ImageFormat.Png);
					result["image"] = Convert.ToBase64String(bytes.ToArray());
				}
			}
		}
		result["elements"] = ReadElements(window, rect, saw);
		return result;
	}

	private static List<object> ReadElements(IntPtr window, RECT rect, Seen saw)
	{
		var list = new List<object>();
		var walker = TreeWalker.ControlViewWalker;
		var queue = new Queue<AutomationElement>();
		queue.Enqueue(AutomationElement.FromHandle(window));
		var seen = 0;
		var clock = Stopwatch.StartNew();
		while (queue.Count > 0 && list.Count < MaxElements && seen < 1500 && clock.ElapsedMilliseconds < 4000)
		{
			var element = queue.Dequeue();
			seen++;
			try
			{
				for (var child = walker.GetFirstChild(element); child != null && queue.Count < 1500; child = walker.GetNextSibling(child))
				{
					queue.Enqueue(child);
				}
				var info = element.Current;
				var box = info.BoundingRectangle;
				if (info.IsOffscreen || box.IsEmpty || box.Width < 2 || box.Height < 2) { continue; }
				var role = info.ControlType.ProgrammaticName.Replace("ControlType.", "");
				var name = info.IsPassword ? "(password field)" : (info.Name ?? "");
				string value = null;
				object pattern;
				if (!info.IsPassword && element.TryGetCurrentPattern(ValuePattern.Pattern, out pattern)) { value = ((ValuePattern)pattern).Current.Value; }
				else if (!info.IsPassword && role == "Document" && element.TryGetCurrentPattern(TextPattern.Pattern, out pattern)) { value = ((TextPattern)pattern).DocumentRange.GetText(2000); }
				if (name.Length == 0 && string.IsNullOrEmpty(value) && role != "Edit" && role != "Document") { continue; }
				var id = (list.Count + 1).ToString();
				saw.Elements[id] = element;
				var item = new Dictionary<string, object>();
				item["element"] = list.Count + 1;
				item["role"] = role;
				item["name"] = name.Length > 120 ? name.Substring(0, 120) : name;
				if (!string.IsNullOrEmpty(value)) { item["value"] = value.Length > 2000 ? value.Substring(0, 2000) : value; }
				item["x"] = (int)((box.X - rect.Left + box.Width / 2) * saw.Scale);
				item["y"] = (int)((box.Y - rect.Top + box.Height / 2) * saw.Scale);
				list.Add(item);
			}
			catch (ElementNotAvailableException) { }
		}
		return list;
	}

	// ---- acting ------------------------------------------------------------------------------

	/** Someone moving the mouse is using the computer: nothing is pressed under their hand. */
	private static void NotInUse()
	{
		POINT before, after;
		GetCursorPos(out before);
		Thread.Sleep(250);
		GetCursorPos(out after);
		if (Math.Abs(before.X - after.X) + Math.Abs(before.Y - after.Y) > 3)
		{
			throw new Refusal("The person is using the mouse. Wait, and ask them before trying again.");
		}
		Stopped();
	}

	private static void Stopped()
	{
		if (Interlocked.Read(ref stoppedAt) > since) { throw new Refusal("The person pressed Stop. Do not use the computer again until they ask."); }
	}

	private static AutomationElement Element(IntPtr window, Dictionary<string, object> request)
	{
		var id = Text(request, "element");
		if (id == null) { return null; }
		AutomationElement element = null;
		Seen saw;
		if (!Looks.TryGetValue(window.ToInt64(), out saw) || !saw.Elements.TryGetValue(id, out element)) { throw new Refusal("Look at the window again: that element number is from another look."); }
		return element;
	}

	private static void Front(IntPtr window)
	{
		Bounds(window);
		for (var attempt = 0; attempt < 3; attempt++)
		{
			if (Belongs(GetForegroundWindow(), window)) { return; }
			// Windows only lets the program that last had a key give focus away.
			Send(Keyboard(0x12, 0, 0), Keyboard(0x12, 0, 2));
			SetForegroundWindow(window);
			Thread.Sleep(180);
		}
		if (!Belongs(GetForegroundWindow(), window)) { throw new Refusal("That window could not be brought to the front. Ask the person to click on it."); }
	}

	/** The window itself, or a menu, list or dialog the same program put up. Packaged apps share one
	 *  frame process, so the program is the real one behind the frame. */
	private static bool Belongs(IntPtr other, IntPtr window)
	{
		if (other == IntPtr.Zero) { return false; }
		var root = GetAncestor(other, 2);
		return root == window || Process(root) == Process(window);
	}

	private static POINT Target(IntPtr window, Dictionary<string, object> request)
	{
		var rect = Bounds(window);
		var element = Element(window, request);
		var point = new POINT();
		if (element != null)
		{
			var box = element.Current.BoundingRectangle;
			if (box.IsEmpty) { throw new Refusal("That element is no longer on screen. Look again."); }
			point.X = (int)(box.X + box.Width / 2);
			point.Y = (int)(box.Y + box.Height / 2);
		}
		else
		{
			var x = Number(request, "x");
			var y = Number(request, "y");
			if (x == null || y == null) { throw new Refusal("Say which element, or x and y in the last picture."); }
			Seen saw;
			if (!Looks.TryGetValue(window.ToInt64(), out saw)) { throw new Refusal("Look at the window first."); }
			point.X = rect.Left + (int)(x.Value / saw.Scale);
			point.Y = rect.Top + (int)(y.Value / saw.Scale);
		}
		if (point.X < rect.Left || point.X >= rect.Right || point.Y < rect.Top || point.Y >= rect.Bottom) { throw new Refusal("That point is outside the window."); }
		return point;
	}

	private static void Aim(IntPtr window, POINT point)
	{
		Front(window);
		// What is really under the point must be this program: never a window lying over it.
		if (!Belongs(WindowFromPoint(point), window)) { throw new Refusal("Another window is over that spot."); }
		SetCursorPos(point.X, point.Y);
		Thread.Sleep(40);
	}

	private static void Click(IntPtr window, Dictionary<string, object> request)
	{
		var right = Text(request, "button") == "right";
		var twice = Text(request, "double") == "True";
		Aim(window, Target(window, request));
		var down = right ? 0x0008u : 0x0002u;
		var up = right ? 0x0010u : 0x0004u;
		Stopped();
		Send(Mouse(down, 0), Mouse(up, 0));
		if (twice) { Thread.Sleep(60); Send(Mouse(down, 0), Mouse(up, 0)); }
		Thread.Sleep(250);
	}

	private static void Scroll(IntPtr window, Dictionary<string, object> request)
	{
		Aim(window, Target(window, request));
		var amount = Math.Max(-20, Math.Min(20, Number(request, "amount") ?? -3));
		Stopped();
		Send(Mouse(0x0800, unchecked((uint)(amount * 120))));
		Thread.Sleep(250);
	}

	private static void NoPassword(AutomationElement element)
	{
		var target = element ?? AutomationElement.FocusedElement;
		if (target != null && target.Current.IsPassword) { throw new Refusal("That is a password field. The person types it themselves."); }
	}

	private static void Type(IntPtr window, Dictionary<string, object> request)
	{
		var text = Text(request, "text") ?? "";
		if (text.Length > 2000) { throw new Refusal("Too much text at once."); }
		var element = Element(window, request);
		Front(window);
		if (element != null)
		{
			NoPassword(element);
			element.SetFocus();
			Thread.Sleep(80);
		}
		NoPassword(null);
		POINT start, now;
		GetCursorPos(out start);
		var moved = false; // Tab and Enter can land in another field: it is checked again after them.
		foreach (var c in text.Replace("\r\n", "\n"))
		{
			Stopped();
			GetCursorPos(out now);
			if (Math.Abs(now.X - start.X) + Math.Abs(now.Y - start.Y) > 12) { throw new Refusal("The person moved the mouse; typing stopped half way."); }
			if (moved) { Thread.Sleep(60); NoPassword(null); }
			moved = c == '\n' || c == '\t';
			if (!Belongs(GetForegroundWindow(), window)) { throw new Refusal("The window lost the keyboard; typing stopped half way."); }
			if (c == '\n') { Send(Keyboard(0x0D, 0, 0), Keyboard(0x0D, 0, 2)); }
			else if (c == '\t') { Send(Keyboard(0x09, 0, 0), Keyboard(0x09, 0, 2)); }
			else { Send(Keyboard(0, c, 4), Keyboard(0, c, 6)); }
			Thread.Sleep(4);
		}
		Thread.Sleep(150);
	}

	private static ushort VirtualKey(string name)
	{
		switch (name)
		{
			case "ctrl": return 0x11;
			case "shift": return 0x10;
			case "alt": return 0x12;
			case "enter": return 0x0D;
			case "tab": return 0x09;
			case "escape": case "esc": return 0x1B;
			case "backspace": return 0x08;
			case "delete": return 0x2E;
			case "home": return 0x24;
			case "end": return 0x23;
			case "pageup": return 0x21;
			case "pagedown": return 0x22;
			case "left": return 0x25;
			case "up": return 0x26;
			case "right": return 0x27;
			case "down": return 0x28;
			case "space": return 0x20;
		}
		if (name.Length == 1 && char.IsLetterOrDigit(name[0]) && name[0] < 128) { return (ushort)char.ToUpperInvariant(name[0]); }
		int n;
		if (name.Length > 1 && name[0] == 'f' && int.TryParse(name.Substring(1), out n) && n >= 1 && n <= 12) { return (ushort)(0x6F + n); }
		throw new Refusal("Unknown key: " + name);
	}

	private static void Key(IntPtr window, string keys)
	{
		var parts = (keys ?? "").ToLowerInvariant().Split(new[] { '+' }, StringSplitOptions.RemoveEmptyEntries);
		if (parts.Length == 0) { throw new Refusal("Say which keys."); }
		var codes = new List<ushort>();
		foreach (var part in parts) { codes.Add(VirtualKey(part.Trim())); }
		// Shortcuts that leave the window or reach Windows itself are not PiCode's to press.
		var alt = codes.Contains(0x12);
		var ctrl = codes.Contains(0x11);
		if ((alt && (codes.Contains(0x09) || codes.Contains(0x1B) || codes.Contains(0x20))) || (ctrl && codes.Contains(0x1B)) || (ctrl && alt)) { throw new Refusal("That shortcut belongs to Windows."); }
		Front(window);
		// Anything that could put text in a password field is checked: pasting is typing too.
		var harmless = codes.Count == 1 ? codes[0] == 0x0D || codes[0] == 0x09 || codes[0] == 0x1B : codes.Count == 2 && ctrl && codes[1] == 0x53;
		if (!harmless) { NoPassword(null); }
		Stopped();
		foreach (var code in codes) { Send(Keyboard(code, 0, 0)); }
		for (var i = codes.Count - 1; i >= 0; i--) { Send(Keyboard(codes[i], 0, 2)); }
		Thread.Sleep(200);
	}

	private static INPUT Mouse(uint flags, uint data)
	{
		var input = new INPUT();
		input.type = 0;
		input.u.mi.dwFlags = flags;
		input.u.mi.mouseData = data;
		return input;
	}

	private static INPUT Keyboard(ushort key, ushort scan, uint flags)
	{
		var input = new INPUT();
		input.type = 1;
		input.u.ki.wVk = key;
		input.u.ki.wScan = scan;
		input.u.ki.dwFlags = flags;
		return input;
	}

	private static void Send(params INPUT[] inputs)
	{
		if (SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT))) != inputs.Length)
		{
			throw new Refusal("Windows did not accept the input. The screen may be locked.");
		}
	}
}

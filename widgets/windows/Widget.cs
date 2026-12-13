using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Microsoft.Win32;
using Screen = System.Windows.Forms.Screen;

[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8")]

namespace Bloomverse.Widget
{
    public sealed class Words
    {
        public string ru { get; set; }
        public string en { get; set; }
        internal string For(string language) { return language == "ru" ? ru : en; }
    }

    public sealed class Character
    {
        public string id { get; set; }
        public Words name { get; set; }
        public Words species { get; set; }
        public Words[] lines { get; set; }
    }

    public sealed class Catalog
    {
        internal static readonly string[] CharacterIds = { "fred", "bella", "spike", "monti",
            "sana", "ivy", "zizi", "lily", "arlo", "curly", "gera" };

        public int version { get; set; }
        public Character[] characters { get; set; }

        internal static Catalog Load(string directory)
        {
            var data = new JavaScriptSerializer().Deserialize<Catalog>(
                File.ReadAllText(Path.Combine(directory, "catalog.json")));
            if (data == null || data.version != 1 || data.characters == null ||
                !data.characters.Select(c => c.id).SequenceEqual(CharacterIds) ||
                data.characters.Any(c => !Valid(c.name) || !Valid(c.species) || c.lines == null ||
                    c.lines.Length == 0 || c.lines.Any(line => !Valid(line))))
                throw new InvalidDataException("Invalid offline character catalog.");
            return data;
        }

        private static bool Valid(Words words)
        {
            return words != null && !String.IsNullOrWhiteSpace(words.en) && !String.IsNullOrWhiteSpace(words.ru);
        }
    }

    public sealed class Preferences
    {
        public string CharacterId { get; set; }
        public string Language { get; set; }
        public bool Phrases { get; set; }
        public bool Topmost { get; set; }
        public long AnchorTicks { get; set; }
        public long LastPeriod { get; set; }
        public int Scale { get; set; }
        public int? ScreenX { get; set; }
        public int? ScreenY { get; set; }

        internal static Preferences Create(DateTime utc)
        {
            return new Preferences
            {
                CharacterId = "fred", Language = System.Globalization.CultureInfo.CurrentUICulture
                    .TwoLetterISOLanguageName == "ru" ? "ru" : "en",
                Phrases = true, AnchorTicks = utc.Ticks, Scale = 100
            };
        }

        internal void ResetSchedule(DateTime utc)
        {
            AnchorTicks = utc.Ticks;
            LastPeriod = 0;
        }

        internal long Advance(DateTime utc)
        {
            if (Phrases)
                LastPeriod = Math.Max(LastPeriod, Math.Max(0, utc.Ticks - AnchorTicks) / TimeSpan.TicksPerHour);
            return LastPeriod;
        }

        internal string Phrase(Character character)
        {
            return Phrases ? character.lines[LastPeriod % character.lines.Length].For(Language) : String.Empty;
        }

        internal TimeSpan UntilNextCheck(DateTime utc)
        {
            long elapsed = Math.Max(0, utc.Ticks - AnchorTicks);
            long untilBoundary = TimeSpan.TicksPerHour - elapsed % TimeSpan.TicksPerHour;
            return TimeSpan.FromTicks(Math.Max(TimeSpan.TicksPerSecond, Math.Min(untilBoundary, TimeSpan.TicksPerMinute)));
        }

        internal static Preferences Load(string file, DateTime utc)
        {
            try
            {
                var data = new JavaScriptSerializer().Deserialize<Preferences>(File.ReadAllText(file));
                if (data != null && data.AnchorTicks > 0 && data.AnchorTicks <= DateTime.MaxValue.Ticks &&
                    data.LastPeriod >= 0 && data.LastPeriod <= DateTime.MaxValue.Ticks / TimeSpan.TicksPerHour &&
                    (data.Scale == 100 || data.Scale == 150 || data.Scale == 200) &&
                    (data.Language == "en" || data.Language == "ru"))
                    return data;
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            catch (ArgumentException) { }
            catch (InvalidOperationException) { }
            return Create(utc);
        }

        internal void Save(string file)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(file));
            string pending = file + ".tmp";
            File.WriteAllText(pending, new JavaScriptSerializer().Serialize(this));
            if (File.Exists(file))
                File.Replace(pending, file, null);
            else
                File.Move(pending, file);
        }
    }

    internal sealed partial class WidgetWindow : Window
    {
        private readonly Catalog catalog;
        private readonly Preferences settings;
        private readonly string directory;
        private readonly string settingsFile;
        private readonly Uri garden;
        private readonly DispatcherTimer timer = new DispatcherTimer(DispatcherPriority.Background);
        private readonly StackPanel panel;
        private readonly ComboBox character = new ComboBox();
        private readonly ComboBox scale = new ComboBox();
        private readonly Button language = new Button();
        private readonly Button menuButton = new Button();
        private readonly MenuItem phrases = new MenuItem();
        private readonly MenuItem topmost = new MenuItem();
        private readonly MenuItem openGarden = new MenuItem();
        private readonly MenuItem exit = new MenuItem();
        private readonly Border scene = new Border();
        private readonly Image portrait = new Image();
        private readonly Border bubble = new Border();
        private readonly TextBlock phrase = new TextBlock();
        private readonly TextBlock status = new TextBlock();
        private bool updating;
        private bool closed;
        private IntPtr hwnd;

        internal WidgetWindow(Catalog catalog, Preferences settings, string directory, string settingsFile, Uri garden)
        {
            this.catalog = catalog;
            this.settings = settings;
            this.directory = directory;
            this.settingsFile = settingsFile;
            this.garden = garden;
            linkStore = new LinkStore(Path.Combine(Path.GetDirectoryName(settingsFile), "link.bin"));
            link = linkStore.Load();
            if (!catalog.characters.Any(item => item.id == settings.CharacterId))
                settings.CharacterId = catalog.characters[0].id;

            Title = "Bloomverse";
            ResizeMode = ResizeMode.CanMinimize;
            SizeToContent = SizeToContent.WidthAndHeight;
            WindowStartupLocation = WindowStartupLocation.Manual;
            Background = ColorBrush("#F5F2E7");
            Foreground = ColorBrush("#24352B");
            FontFamily = new FontFamily("Segoe UI");
            UseLayoutRounding = true;
            SnapsToDevicePixels = true;

            panel = new StackPanel { Width = 284, Margin = new Thickness(12) };
            Content = panel;

            scene.Height = 152;
            scene.CornerRadius = new CornerRadius(12);
            scene.Child = portrait;
            portrait.Stretch = Stretch.Uniform;
            portrait.Margin = new Thickness(12, 9, 12, 0);
            portrait.HorizontalAlignment = HorizontalAlignment.Center;
            RenderOptions.SetBitmapScalingMode(portrait, BitmapScalingMode.HighQuality);
            panel.Children.Add(scene);

            bubble.Margin = new Thickness(0, 8, 0, 2);
            bubble.Padding = new Thickness(12, 8, 12, 8);
            bubble.Background = ColorBrush("#FFFDF5");
            bubble.CornerRadius = new CornerRadius(10);
            phrase.FontSize = 14;
            phrase.FontWeight = FontWeights.SemiBold;
            phrase.TextWrapping = TextWrapping.Wrap;
            phrase.TextAlignment = TextAlignment.Center;
            bubble.Child = phrase;
            panel.Children.Add(bubble);

            var controls = new DockPanel { Margin = new Thickness(0, 8, 0, 0), LastChildFill = true };
            panel.Children.Add(controls);
            ConfigureControl(character);
            ConfigureControl(scale);
            foreach (int item in new[] { 100, 150, 200 })
                scale.Items.Add(item + "%");
            ConfigureControl(language);
            ConfigureControl(menuButton);
            scale.MinWidth = 64;
            language.MinWidth = 36;
            menuButton.MinWidth = 34;
            var selectors = new StackPanel { Orientation = Orientation.Horizontal };
            DockPanel.SetDock(selectors, Dock.Right);
            controls.Children.Add(selectors);
            selectors.Children.Add(scale);
            selectors.Children.Add(language);
            selectors.Children.Add(menuButton);
            controls.Children.Add(character);

            menuButton.Content = "⋯";
            var menu = new ContextMenu { PlacementTarget = menuButton, Placement = System.Windows.Controls.Primitives.PlacementMode.Bottom };
            menu.Items.Add(phrases);
            menu.Items.Add(topmost);
            menu.Items.Add(openGarden);
            menu.Items.Add(new Separator());
            menu.Items.Add(exit);
            AddLinkMenu(menu);
            menuButton.ContextMenu = menu;
            menuButton.Click += delegate { menu.IsOpen = true; };
            phrases.IsCheckable = true;
            topmost.IsCheckable = true;
            phrases.Click += delegate
            {
                settings.Phrases = phrases.IsChecked;
                settings.ResetSchedule(DateTime.UtcNow);
                RenderPhrase();
                Save();
            };
            topmost.Click += delegate { settings.Topmost = Topmost = topmost.IsChecked; Save(); };
            openGarden.Click += delegate { OpenDestination(); };
            exit.Click += delegate { Close(); };
            status.Visibility = Visibility.Collapsed;
            status.TextWrapping = TextWrapping.Wrap;
            status.Margin = new Thickness(0, 7, 0, 0);
            panel.Children.Add(status);

            character.SelectionChanged += delegate
            {
                if (updating || character.SelectedIndex < 0) return;
                settings.CharacterId = catalog.characters[character.SelectedIndex].id;
                settings.ResetSchedule(DateTime.UtcNow);
                RefreshCharacter();
                RenderPhrase();
                Save();
            };
            scale.SelectedIndex = settings.Scale / 50 - 2;
            scale.SelectionChanged += delegate
            {
                if (scale.SelectedIndex < 0) return;
                settings.Scale = 100 + scale.SelectedIndex * 50;
                RefreshScale();
                Save();
            };
            language.Click += delegate
            {
                settings.Language = settings.Language == "ru" ? "en" : "ru";
                RefreshLabels();
                RenderPhrase();
                Save();
            };
            timer.Tick += delegate { Advance(); };
            Topmost = settings.Topmost;
            RefreshLabels();
            RefreshScale();
            RefreshCharacter();
            Advance();
            SourceInitialized += delegate
            {
                hwnd = new WindowInteropHelper(this).Handle;
                if (settings.ScreenX.HasValue && settings.ScreenY.HasValue)
                    Place(settings.ScreenX.Value, settings.ScreenY.Value);
                else
                {
                    var area = Screen.PrimaryScreen.WorkingArea;
                    Place(area.Left + 24, area.Top + 24);
                }
            };
            Loaded += delegate { RecheckDisplay(); };
            SizeChanged += delegate { RecheckDisplay(); };
            LocationChanged += delegate { CapturePosition(); };
            SystemEvents.DisplaySettingsChanged += DisplaySettingsChanged;
            SystemEvents.PowerModeChanged += PowerModeChanged;
            Closed += delegate
            {
                closed = true;
                timer.Stop();
                linkTimer.Stop();
                linkCancellation.Cancel();
                linkCancellation.Dispose();
                SystemEvents.DisplaySettingsChanged -= DisplaySettingsChanged;
                SystemEvents.PowerModeChanged -= PowerModeChanged;
                CapturePosition();
                Save();
            };
        }

        private string Local(string ru, string en) { return settings.Language == "ru" ? ru : en; }
        private Character Selected
        {
            get
            {
                string id = HasCurrentLink ? link.Projection.avatar : link == null ? settings.CharacterId : null;
                return catalog.characters.FirstOrDefault(item => item.id == id);
            }
        }

        private void RefreshLabels()
        {
            updating = true;
            character.Items.Clear();
            if (link == null)
            {
                foreach (Character item in catalog.characters)
                    character.Items.Add(item.name.For(settings.Language) + " · " + item.species.For(settings.Language));
                character.SelectedIndex = Array.FindIndex(catalog.characters, item => item.id == settings.CharacterId);
            }
            else
            {
                Character item = Selected;
                character.Items.Add(item == null ? Local("Растение", "Plant") : item.name.For(settings.Language));
                character.SelectedIndex = 0;
            }
            updating = false;
            language.Content = Local("EN", "RU");
            AutomationProperties.SetName(language, Local("Переключить на английский", "Switch to Russian"));
            AutomationProperties.SetName(character, link == null ? Local("Демо-растение", "Demo plant") : Local("Привязанное растение", "Linked plant"));
            AutomationProperties.SetName(scale, Local("Масштаб окна", "Window scale"));
            AutomationProperties.SetName(menuButton, Local("Настройки", "Settings"));
            if (Selected != null) AutomationProperties.SetName(portrait, Selected.name.For(settings.Language));
            phrases.Header = Local("Фразы каждый час", "Hourly phrases");
            phrases.IsChecked = settings.Phrases;
            topmost.Header = Local("Поверх окон", "Always on top");
            topmost.IsChecked = settings.Topmost;
            RefreshLinkLabels();
            ToolTipService.SetShowOnDisabled(openGarden, true);
            exit.Header = Local("Выйти", "Quit");
            status.Visibility = Visibility.Collapsed;
        }

        private static void ConfigureControl(Control control)
        {
            control.MinHeight = 28;
            control.Margin = new Thickness(2, 0, 0, 0);
            control.Padding = new Thickness(6, 2, 6, 2);
            control.VerticalContentAlignment = VerticalAlignment.Center;
        }

        private void RefreshCharacter()
        {
            Character item = Selected;
            if (item == null)
            {
                portrait.Source = null;
                scene.Background = ColorBrush("#E9E9DD");
                scene.Child = neutral;
                return;
            }
            string id = item.id;
            scene.Child = portrait;
            portrait.Source = LoadBitmap(id + ".png");
            scene.Background = new ImageBrush(LoadBitmap("room_" + id + ".jpg")) { Stretch = Stretch.UniformToFill };
            if (Selected != null) AutomationProperties.SetName(portrait, Selected.name.For(settings.Language));
        }

        private BitmapImage LoadBitmap(string name)
        {
            var bitmap = new BitmapImage();
            bitmap.BeginInit();
            bitmap.UriSource = new Uri(Path.Combine(directory, "art", name));
            bitmap.CacheOption = BitmapCacheOption.OnLoad;
            bitmap.EndInit();
            bitmap.Freeze();
            return bitmap;
        }

        private void RefreshScale()
        {
            panel.LayoutTransform = new ScaleTransform(settings.Scale / 100.0, settings.Scale / 100.0);
        }

        private void Advance()
        {
            long last = settings.LastPeriod;
            settings.Advance(DateTime.UtcNow);
            RenderPhrase();
            if (last != settings.LastPeriod) Save();
        }

        private void RenderPhrase()
        {
            Character item = Selected;
            bool showPhrase = settings.Phrases && item != null;
            phrase.Text = showPhrase ? settings.Phrase(item) : String.Empty;
            bubble.Visibility = showPhrase ? Visibility.Visible : Visibility.Collapsed;
            scene.Height = showPhrase ? 152 : 193;
            timer.Stop();
            if (showPhrase)
            {
                timer.Interval = settings.UntilNextCheck(DateTime.UtcNow);
                timer.Start();
            }
        }

        private void ShowStatus(string message)
        {
            status.Text = message;
            status.Visibility = Visibility.Visible;
        }

        private void Save()
        {
            try { settings.Save(settingsFile); }
            catch (IOException) { ShowStatus(Local("Настройки не сохранены.", "Settings could not be saved.")); }
            catch (UnauthorizedAccessException) { ShowStatus(Local("Настройки не сохранены.", "Settings could not be saved.")); }
        }

        private void DisplaySettingsChanged(object sender, EventArgs args)
        {
            Dispatcher.BeginInvoke(new Action(RecheckDisplay));
        }

        private void PowerModeChanged(object sender, PowerModeChangedEventArgs args)
        {
            if (args.Mode == PowerModes.Resume)
                Dispatcher.BeginInvoke(new Action(async delegate
                {
                    if (closed) return;
                    Advance();
                    await LinkTick();
                }));
        }

        private void CapturePosition()
        {
            NativeRect rect;
            if (hwnd != IntPtr.Zero && WindowState == WindowState.Normal && GetWindowRect(hwnd, out rect))
            {
                settings.ScreenX = rect.Left;
                settings.ScreenY = rect.Top;
            }
        }

        private void RecheckDisplay()
        {
            if (closed || hwnd == IntPtr.Zero || WindowState != WindowState.Normal) return;
            NativeRect rect;
            if (GetWindowRect(hwnd, out rect))
                Place(rect.Left, rect.Top);
        }

        private void Place(int x, int y)
        {
            NativeRect rect;
            if (!GetWindowRect(hwnd, out rect)) return;
            var area = Screen.FromPoint(new System.Drawing.Point(x, y)).WorkingArea;
            int fitX = Fit(x, rect.Right - rect.Left, area.Left, area.Right);
            int fitY = Fit(y, rect.Bottom - rect.Top, area.Top, area.Bottom);
            if (fitX != rect.Left || fitY != rect.Top)
                SetWindowPos(hwnd, IntPtr.Zero, fitX, fitY, 0, 0, 0x0001 | 0x0004 | 0x0010);
        }

        internal static int Fit(int position, int size, int start, int end)
        {
            return Math.Min(Math.Max(start, position), Math.Max(start, end - size));
        }

        private static Brush ColorBrush(string value)
        {
            return new SolidColorBrush((Color)ColorConverter.ConvertFromString(value));
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct NativeRect { internal int Left, Top, Right, Bottom; }

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr handle, out NativeRect rect);

        [DllImport("user32.dll")]
        private static extern bool SetWindowPos(IntPtr handle, IntPtr insertAfter, int x, int y, int cx, int cy, uint flags);
    }

    internal static class Program
    {
        [STAThread]
        private static int Main(string[] args)
        {
            try
            {
                bool test = args.Length > 0 && args[0] == "--self-test";
                string shared = Path.GetFullPath(test && args.Length > 1 ? args[1] :
                    Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", "..", "shared"));
                var catalog = Catalog.Load(shared);
                if (test)
                {
                    SelfTest.Run(shared, catalog);
                    return 0;
                }

                Uri garden = null;
                if (args.Length == 2 && args[0] == "--garden-url")
                {
                    if (!Uri.TryCreate(args[1], UriKind.Absolute, out garden) ||
                        garden.Scheme != Uri.UriSchemeHttps || !String.IsNullOrEmpty(garden.UserInfo))
                        throw new ArgumentException("Use an HTTPS garden URL.");
                }
                else if (args.Length > 0) throw new ArgumentException("Expected --garden-url <HTTPS URL>.");

                string file = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "Bloomverse", "WindowsWidget", "settings.json");
                using (var instance = new System.Threading.Mutex(false, @"Local\Bloomverse.WindowsWidget"))
                {
                    bool acquired;
                    try { acquired = instance.WaitOne(0); }
                    catch (System.Threading.AbandonedMutexException) { acquired = true; }
                    if (!acquired) return 0;
                    try
                    {
                        var settings = Preferences.Load(file, DateTime.UtcNow);
                        settings.Save(file);
                        var application = new Application();
                        return application.Run(new WidgetWindow(catalog, settings, shared, file, garden));
                    }
                    finally { instance.ReleaseMutex(); }
                }
            }
            catch (Exception error)
            {
                if (args.Length > 0 && args[0] == "--self-test") Console.Error.WriteLine(error);
                else MessageBox.Show(error.Message, "Bloomverse", MessageBoxButton.OK, MessageBoxImage.Error);
                return 1;
            }
        }
    }
}

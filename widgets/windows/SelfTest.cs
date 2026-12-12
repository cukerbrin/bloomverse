using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

namespace Bloomverse.Widget
{
    internal static class SelfTest
    {
        internal static void Run(string shared, Catalog catalog)
        {
            var anchor = new DateTime(2026, 12, 12, 9, 15, 0, DateTimeKind.Utc);
            var settings = Preferences.Create(anchor);
            settings.Language = "en";
            Check(!settings.Topmost && settings.Phrases && settings.Scale == 100, "defaults");
            var fred = catalog.characters[0];
            Check(settings.Phrase(fred) == fred.lines[0].en, "first phrase");
            Check(settings.Advance(anchor.AddMinutes(59)) == 0, "same period");
            Check(settings.Advance(anchor.AddHours(1)) == 1, "hour boundary");
            Check(settings.Advance(anchor.AddHours(4).AddMinutes(33)) == 4, "catch-up after sleep");
            Check(settings.Advance(anchor.AddHours(1)) == 4, "clock rollback");
            Check(settings.Phrase(fred) == fred.lines[4].en, "only current phrase");
            settings.Phrases = false;
            Check(settings.Phrase(fred) == "" && settings.Advance(anchor.AddDays(1)) == 4, "quiet mode");
            settings.ResetSchedule(anchor.AddDays(1));
            settings.Phrases = true;
            Check(settings.Phrase(fred) == fred.lines[0].en, "fresh schedule after enabling");
            settings.Language = "ru";
            Check(settings.Phrase(fred) == fred.lines[0].ru, "language change keeps period");
            Check(WidgetWindow.Fit(-1000, 300, 0, 1920) == 0, "disconnected monitor clamp");
            Check(WidgetWindow.Fit(1900, 300, 0, 1920) == 1620, "right edge clamp");
            Check(WidgetWindow.Fit(-1000, 300, -1920, 0) == -1000, "negative display coordinates");

            string sandbox = Path.Combine(Path.GetTempPath(), "BloomverseWidgetTest-" + Guid.NewGuid().ToString("N"));
            string file = Path.Combine(sandbox, "settings.json");
            try
            {
                settings.CharacterId = "monti";
                settings.Phrases = false;
                settings.Scale = 150;
                settings.ScreenX = -1000;
                settings.ScreenY = 50;
                settings.Save(file);
                settings.LastPeriod = 3;
                settings.Save(file);
                var saved = Preferences.Load(file, anchor);
                Check(!saved.Phrases && saved.CharacterId == "monti" && saved.Scale == 150 &&
                    saved.ScreenX == -1000 && saved.ScreenY == 50 && saved.LastPeriod == 3, "preference round trip");

                var application = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
                var window = new WidgetWindow(catalog, saved, shared, file, null) {
                    ShowInTaskbar = false, ShowActivated = false
                };
                window.Show();
                window.UpdateLayout();
                var content = (StackPanel)window.Content;
                var portrait = (Image)((Border)content.Children[0]).Child;
                var bubble = (Border)content.Children[1];
                var phrase = (TextBlock)bubble.Child;
                var dock = (DockPanel)content.Children[2];
                var picker = dock.Children.OfType<ComboBox>().Single();
                var buttons = (StackPanel)dock.Children[0];
                var scale = (ComboBox)buttons.Children[0];
                var language = (Button)buttons.Children[1];
                var menu = ((Button)buttons.Children[2]).ContextMenu;
                Check(window.IsVisible && !window.Topmost, "window non-topmost");
                Check(bubble.Visibility == Visibility.Collapsed && phrase.Text == "", "quiet after opening");
                var hourly = (MenuItem)menu.Items[0];
                hourly.IsChecked = true;
                hourly.RaiseEvent(new RoutedEventArgs(MenuItem.ClickEvent));
                Check(bubble.Visibility == Visibility.Visible && phrase.Text == catalog.characters[3].lines[0].ru,
                    "enable from settings");
                for (int index = 0; index < catalog.characters.Length; index++)
                {
                    picker.SelectedIndex = index;
                    var item = catalog.characters[index];
                    var bitmap = (BitmapImage)portrait.Source;
                    Check(Path.GetFileName(bitmap.UriSource.LocalPath) == item.id + ".png" && bitmap.PixelWidth > 0, "portrait " + item.id);
                    Check(phrase.Text == item.lines[0].ru, "phrase " + item.id);
                }
                language.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                Check(phrase.Text == catalog.characters[3].lines[0].en, "live locale switch");
                var above = (MenuItem)menu.Items[1];
                above.IsChecked = true;
                above.RaiseEvent(new RoutedEventArgs(MenuItem.ClickEvent));
                Check(window.Topmost, "topmost opt-in");
                above.IsChecked = false;
                above.RaiseEvent(new RoutedEventArgs(MenuItem.ClickEvent));
                Check(!window.Topmost, "topmost opt-out");
                double lastWidth = 0;
                for (int index = 0; index < 3; index++)
                {
                    scale.SelectedIndex = index;
                    window.UpdateLayout();
                    Check(window.ActualWidth > lastWidth, "window scale " + scale.SelectedItem);
                    lastWidth = window.ActualWidth;
                }

                scale.SelectedIndex = 0;
                picker.SelectedIndex = 0;
                window.UpdateLayout();
                string preview = Environment.GetEnvironmentVariable("BLOOMVERSE_WIDGET_TEST_PREVIEW");
                if (!String.IsNullOrEmpty(preview))
                    Render(content, preview);

                var process = Process.GetCurrentProcess();
                var cpu = process.TotalProcessorTime;
                var interval = Stopwatch.StartNew();
                var frame = new DispatcherFrame();
                var tick = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };
                tick.Tick += delegate { tick.Stop(); frame.Continue = false; };
                tick.Start();
                Dispatcher.PushFrame(frame);
                process.Refresh();
                Console.WriteLine("UI idle sample: {0:F0} ms CPU / {1:F0} ms elapsed, {2:F1} MiB working set",
                    (process.TotalProcessorTime - cpu).TotalMilliseconds, interval.Elapsed.TotalMilliseconds,
                    process.WorkingSet64 / 1048576.0);

                ((MenuItem)menu.Items[4]).RaiseEvent(new RoutedEventArgs(MenuItem.ClickEvent));
                Check(!window.IsVisible && !application.Windows.OfType<WidgetWindow>().Any(), "Quit closes window");
                application.Shutdown();
                Console.WriteLine("Bloomverse Windows widget self-test passed.");
            }
            finally
            {
                if (File.Exists(file + ".tmp")) File.Delete(file + ".tmp");
                if (File.Exists(file)) File.Delete(file);
                if (Directory.Exists(sandbox)) Directory.Delete(sandbox);
            }
        }

        private static void Render(FrameworkElement content, string path)
        {
            var bitmap = new RenderTargetBitmap((int)Math.Ceiling(content.ActualWidth + content.Margin.Left + content.Margin.Right),
                (int)Math.Ceiling(content.ActualHeight + content.Margin.Top + content.Margin.Bottom), 96, 96, PixelFormats.Pbgra32);
            bitmap.Render(content);
            var encoder = new PngBitmapEncoder();
            encoder.Frames.Add(BitmapFrame.Create(bitmap));
            using (var stream = File.Create(path)) encoder.Save(stream);
        }

        private static void Check(bool outcome, string expectation)
        {
            if (!outcome) throw new InvalidOperationException("Failed: " + expectation);
        }
    }
}

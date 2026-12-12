using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;

namespace Bloomverse.Widget
{
    internal sealed partial class WidgetWindow
    {
        private readonly MenuItem connect = new MenuItem();
        private readonly MenuItem refresh = new MenuItem();
        private readonly MenuItem forget = new MenuItem();
        private readonly MenuItem demo = new MenuItem();
        private readonly LinkStore linkStore;
        private readonly CancellationTokenSource linkCancellation = new CancellationTokenSource();
        private readonly DispatcherTimer linkTimer = new DispatcherTimer(DispatcherPriority.Background);
        private readonly TextBlock neutral = new TextBlock
        {
            HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center,
            FontSize = 15,
            TextWrapping = TextWrapping.Wrap,
            TextAlignment = TextAlignment.Center,
            Margin = new Thickness(18)
        };
        private LinkState link;
        private bool linkBusy;
        private DateTime nextRefreshUtc;

        private void AddLinkMenu(ContextMenu menu)
        {
            menu.Items.Add(new Separator());
            menu.Items.Add(connect);
            menu.Items.Add(refresh);
            menu.Items.Add(forget);
            menu.Items.Add(demo);
            connect.Click += async delegate { await ConnectLink(); };
            refresh.Click += async delegate { await RefreshLink(true); };
            forget.Click += async delegate { await ForgetLink(); };
            demo.Click += delegate
            {
                if (!SaveLink(null)) return;
                link = null;
                SetLinkDisplay();
            };
            scene.MouseLeftButtonUp += delegate
            {
                if (HasCurrentLink) OpenDestination();
            };

            linkTimer.Tick += async delegate { await LinkTick(); };
            Loaded += async delegate { await LinkTick(); };
        }

        private bool HasCurrentLink { get { return link != null && link.IsCurrent(DateTime.UtcNow); } }

        private void SetLinkDisplay()
        {
            RefreshLabels();
            RefreshCharacter();
            Advance();
            ScheduleLinkTimer();
        }

        private void RefreshLinkLabels()
        {
            bool linked = link != null && link.IsLinked;
            connect.Header = Local("Подключить растение…", "Connect a plant…");
            refresh.Header = Local("Проверить привязку", "Refresh link");
            forget.Header = Local("Забыть привязку…", "Forget link…");
            demo.Header = Local("Вернуться к демо", "Return to demo");
            connect.Visibility = linked ? Visibility.Collapsed : Visibility.Visible;
            refresh.Visibility = linked ? Visibility.Visible : Visibility.Collapsed;
            forget.Visibility = linked ? Visibility.Visible : Visibility.Collapsed;
            demo.Visibility = link != null && !linked ? Visibility.Visible : Visibility.Collapsed;
            connect.IsEnabled = refresh.IsEnabled = forget.IsEnabled = demo.IsEnabled = !linkBusy;
            character.IsEnabled = link == null;
            openGarden.Header = HasCurrentLink ? Local("Открыть профиль", "Open plant profile") :
                Local("Открыть сад", "Open garden");
            openGarden.IsEnabled = HasCurrentLink || (link == null && garden != null);
            openGarden.ToolTip = openGarden.IsEnabled ? null :
                Local("Нет доступной ссылки на сад", "No garden link is available");
            Title = link == null ? Local("Bloomverse · Демо", "Bloomverse · Demo") : "Bloomverse";
            neutral.Text = linked ? Local("Проверьте привязку растения", "Refresh your plant link") :
                Local("Подключите растение", "Connect a plant");
            scene.Cursor = HasCurrentLink ? Cursors.Hand : Cursors.Arrow;
        }

        private void OpenDestination()
        {
            Uri destination = HasCurrentLink ? link.Profile() : link == null ? garden : null;
            if (destination == null) return;
            try { Process.Start(new ProcessStartInfo(destination.AbsoluteUri) { UseShellExecute = true }); }
            catch (Win32Exception) { ShowStatus(Local("Не удалось открыть сад.", "Could not open the garden.")); }
        }

        private void ScheduleLinkTimer()
        {
            linkTimer.Stop();
            if (closed || link == null || !link.IsLinked) return;
            DateTime now = DateTime.UtcNow;
            long untilExpiry = link.VerifiedTicks + TimeSpan.FromDays(7).Ticks - now.Ticks;
            long delay = !link.Expired ? Math.Min(TimeSpan.TicksPerMinute, untilExpiry) : TimeSpan.TicksPerMinute;
            linkTimer.Interval = TimeSpan.FromTicks(Math.Max(TimeSpan.TicksPerSecond, delay));
            linkTimer.Start();
        }

        private async Task LinkTick()
        {
            linkTimer.Stop();
            if (closed || link == null || !link.IsLinked) return;
            DateTime now = DateTime.UtcNow;
            try
            {
                if (!link.Expired && now.Ticks >= link.VerifiedTicks + TimeSpan.FromDays(7).Ticks)
                {
                    link.Expired = true;
                    SetLinkDisplay();
                    SaveLink(link);
                }
                else if (!link.IsCurrent(now) && scene.Child != neutral)
                    SetLinkDisplay();
                if (now >= nextRefreshUtc) await RefreshLink(false);
            }
            finally { ScheduleLinkTimer(); }
        }

        private async Task ConnectLink()
        {
            LinkInvitation invitation = ReadInvitation();
            if (invitation == null || closed || linkBusy) return;
            SetLinkBusy(true);
            try
            {
                var result = await LinkClient.Send(invitation.Origin, "claim", invitation.Code, null, linkCancellation.Token);
                if (closed) return;
                if (result.Outcome == LinkOutcome.Success)
                {
                    var created = new LinkState
                    {
                        Origin = invitation.Origin.GetLeftPart(UriPartial.Authority),
                        Token = result.Projection.accessToken,
                        Projection = result.Projection,
                        VerifiedTicks = DateTime.UtcNow.Ticks
                    };
                    created.Projection.accessToken = null;
                    if (!SaveLink(created))
                    {
                        await LinkClient.Send(invitation.Origin, "unlink", null, created.Token, linkCancellation.Token);
                        return;
                    }
                    link = created;
                    nextRefreshUtc = DateTime.UtcNow.AddHours(1);
                    settings.ResetSchedule(DateTime.UtcNow);
                    Save();
                    SetLinkDisplay();
                }
                else if (result.Outcome == LinkOutcome.Invalid)
                    ShowStatus(Local("Ссылка недействительна. Создайте новую ссылку в саду.",
                        "This link is invalid. Create a new one in the garden."));
                else
                    ShowStatus(Local("Не удалось связаться с садом. Попробуйте позже.",
                        "Could not connect to the garden. Try again later."));
            }
            finally { SetLinkBusy(false); }
        }

        private async Task RefreshLink(bool showResult)
        {
            if (closed || linkBusy || link == null || !link.IsLinked) return;
            SetLinkBusy(true);
            nextRefreshUtc = DateTime.UtcNow.AddHours(1);
            try
            {
                var result = await LinkClient.Send(new Uri(link.Origin), "refresh", null, link.Token, linkCancellation.Token);
                if (closed) return;
                if (result.Outcome == LinkOutcome.Invalid ||
                    (result.Outcome == LinkOutcome.Success && !SamePlant(result.Projection, link.Projection)))
                {
                    ClearLink();
                    ShowStatus(Local("Привязка больше недоступна.", "The plant link is no longer available."));
                }
                else if (result.Outcome == LinkOutcome.Success)
                {
                    bool updateArt = !HasCurrentLink || link.Projection.avatar != result.Projection.avatar;
                    link.Projection = result.Projection;
                    link.VerifiedTicks = DateTime.UtcNow.Ticks;
                    link.Expired = false;
                    if (updateArt) SetLinkDisplay();
                    if (SaveLink(link) && showResult)
                        ShowStatus(Local("Привязка проверена.", "Plant link verified."));
                }
                else if (showResult)
                    ShowStatus(Local("Сад сейчас недоступен.", "The garden is temporarily unavailable."));
            }
            finally { SetLinkBusy(false); }
        }

        private static bool SamePlant(LinkProjection first, LinkProjection second)
        {
            return Guid.Parse(first.plantId) == Guid.Parse(second.plantId);
        }

        private async Task ForgetLink()
        {
            if (linkBusy || link == null || !link.IsLinked) return;
            if (MessageBox.Show(this,
                Local("Отключить растение от этого Windows-окна?", "Disconnect the plant from this Windows widget?"),
                Local("Забыть привязку", "Forget plant link"), MessageBoxButton.YesNo, MessageBoxImage.Question,
                MessageBoxResult.No) != MessageBoxResult.Yes) return;

            var previous = link;
            ClearLink();
            SetLinkBusy(true);
            try
            {
                var result = await LinkClient.Send(new Uri(previous.Origin), "unlink", null, previous.Token, linkCancellation.Token);
                if (!closed && result.Outcome == LinkOutcome.Unavailable)
                    ShowStatus(Local("Локальная привязка очищена. Отзыв на сервере не подтверждён. Проверьте привязки в саду.",
                        "Local link cleared. Server revocation could not be confirmed. Check your links in the garden."));
            }
            finally { SetLinkBusy(false); }
        }

        private void ClearLink()
        {
            link = new LinkState();
            SetLinkDisplay();
            if (!SaveLink(link)) SaveLink(null);
        }

        private void SetLinkBusy(bool value)
        {
            linkBusy = value;
            if (!closed) RefreshLinkLabels();
        }

        private bool SaveLink(LinkState value)
        {
            try { linkStore.Save(value); return true; }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            catch (CryptographicException) { }
            if (!closed)
                ShowStatus(Local("Не удалось сохранить состояние привязки.", "Could not save local link state."));
            return false;
        }

        private LinkInvitation ReadInvitation()
        {
            var prompt = new Window
            {
                Title = Local("Подключить растение", "Connect a plant"),
                Owner = this,
                WindowStartupLocation = WindowStartupLocation.CenterOwner,
                SizeToContent = SizeToContent.WidthAndHeight,
                ResizeMode = ResizeMode.NoResize,
                ShowInTaskbar = false
            };
            var form = new StackPanel { Width = 360, Margin = new Thickness(18) };
            var instructions = new TextBlock
            {
                Text = Local("Вставьте ссылку подключения из сада.", "Paste the connection link from the garden."),
                TextWrapping = TextWrapping.Wrap
            };
            var input = new PasswordBox { Margin = new Thickness(0, 8, 0, 8), MaxLength = 512 };
            AutomationProperties.SetName(input, Local("Ссылка подключения", "Connection link"));
            var host = new TextBlock { TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 0, 8) };
            var confirm = new Button { Content = Local("Подключить", "Connect"), IsEnabled = false, IsDefault = true };
            var cancel = new Button { Content = Local("Отмена", "Cancel"), IsCancel = true };
            var actions = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right };
            confirm.Padding = cancel.Padding = new Thickness(12, 5, 12, 5);
            cancel.Margin = new Thickness(8, 0, 0, 0);
            form.Children.Add(instructions);
            form.Children.Add(input);
            form.Children.Add(host);
            actions.Children.Add(confirm);
            actions.Children.Add(cancel);
            form.Children.Add(actions);
            prompt.Content = form;

            LinkInvitation confirmed = null;
            input.PasswordChanged += delegate
            {
                var candidate = LinkInvitation.Parse(input.Password);
                confirm.IsEnabled = candidate != null;
                host.Text = candidate == null ?
                    Local("Ожидается ссылка HTTPS на страницу сада.", "Enter an HTTPS garden connection link.") :
                    Local("Сервер: ", "Server: ") + candidate.Origin.Authority;
            };
            host.Text = Local("Ожидается ссылка HTTPS на страницу сада.", "Enter an HTTPS garden connection link.");
            confirm.Click += delegate
            {
                confirmed = LinkInvitation.Parse(input.Password);
                if (confirmed != null) prompt.DialogResult = true;
            };
            prompt.Loaded += delegate { input.Focus(); };
            bool accepted = prompt.ShowDialog() == true;
            input.Clear();
            return accepted ? confirmed : null;
        }
    }
}

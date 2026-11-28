export function registerShell(): void {
  const path = window.location.pathname;
  if (path === '/online' || path.startsWith('/online/')) {
    const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (manifest) manifest.href = '/online.webmanifest';
    else {
      const link = document.createElement('link');
      link.rel = 'manifest';
      link.href = '/online.webmanifest';
      document.head.append(link);
    }
    if (!document.querySelector('link[rel="apple-touch-icon"]')) {
      const icon = document.createElement('link');
      icon.rel = 'apple-touch-icon';
      icon.href = '/online-icon-192.png';
      document.head.append(icon);
    }
    return;
  }
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // Online demo remains usable when install is unsupported or storage is denied.
    });
  }
}

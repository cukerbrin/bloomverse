export function registerShell(): void {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // Online demo remains usable when install is unsupported or storage is denied.
    });
  }
}

export function announceServiceWorkerUpdate(onUpdate: () => void) {
  window.addEventListener('vite-plugin-pwa:need-refresh', onUpdate as EventListener);
}

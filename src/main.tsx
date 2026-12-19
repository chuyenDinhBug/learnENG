import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';

// A production service worker can remain registered on localhost and serve a stale bundle.
// Development must always render the current Vite module graph.
if (import.meta.env.DEV && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then(registrations => Promise.all(registrations.map(registration => registration.unregister())));
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

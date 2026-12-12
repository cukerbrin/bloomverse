import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/cyrillic-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/cyrillic-600.css';
import './i18n';
import './styles/main.css';
import { App } from './app/App';
import { registerShell } from './lib/registerShell';

// A pairing link pasted into a browser must never become application state.
if (location.pathname === '/online/garden' && location.hash.startsWith('#widget=')) {
  history.replaceState(history.state, '', location.pathname + location.search);
}

const root = document.getElementById('root');
if (!root) throw new Error('Application root is missing.');

createRoot(root).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>);
registerShell();

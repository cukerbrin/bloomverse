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

const root = document.getElementById('root');
if (!root) throw new Error('Application root is missing.');

createRoot(root).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>);
registerShell();

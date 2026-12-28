import '@fontsource-variable/inter';
import '@/styles/app.css';
import './phone.css';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import { refresh } from './store';

// Remove the one-time code before any navigation, even if the PC goes offline.
const code = location.hash.slice(1);
if (location.hash) history.replaceState(null, '', location.pathname);
createRoot(document.getElementById('root')!).render(<App />);
void refresh(code);

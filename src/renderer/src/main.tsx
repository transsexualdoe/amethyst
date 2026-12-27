import '@fontsource-variable/inter';
import './styles/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppWindow } from './app/app';
import { createStores } from './app/create-stores';
import { AppContext, createApp } from './app/stores';

const bridge = window.amethyst;
const boot = await bridge.bootstrap();
const app = createApp(createStores(boot, bridge));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppContext value={app}>
      <AppWindow />
    </AppContext>
  </StrictMode>,
);

void app.session.getState().connect(boot.developerToken);

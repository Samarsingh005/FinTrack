import '@fontsource-variable/bricolage-grotesque/index.css';
import '@fontsource-variable/inter/wght.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';
import { installDiagnostics } from './pages/settings/diagnostics';

installDiagnostics();

// Ask the browser not to evict the local database when storage runs low (best effort, harmless if refused).
try {
  void navigator.storage?.persist?.();
} catch {
  /* not supported */
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

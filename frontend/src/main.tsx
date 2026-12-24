import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';

// Global styles are imported once, in cascade order: tokens first, then the
// reset and base styles, then the layout shells, then shared form controls.
import './styles/tokens.css';
import './styles/global.css';
import './styles/layout.css';
import './styles/forms.css';
import './styles/theme.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root was not found in index.html.');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

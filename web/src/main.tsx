import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/base.css';
import { App } from './App';
import { audio } from './lib/audio';


// iOS Safari requires a user gesture. Unlock game effects on the first gesture.
window.addEventListener('pointerdown', () => {
  audio.unlock();
}, { once: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

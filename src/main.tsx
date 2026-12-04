import './i18n';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// Spotify hyväksyy uudelleenohjauksen vain osoitteeseen 127.0.0.1, ei localhostiin.
if (window.location.hostname === 'localhost') {
  window.location.replace(window.location.href.replace('//localhost', '//127.0.0.1'));
} else {
  createRoot(document.getElementById('root')!).render(<App />);
}

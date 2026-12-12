import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { registerSW } from './pwa/register';

// No StrictMode: Fabric binds to the <canvas> element imperatively and cannot be double-initialised.
createRoot(document.getElementById('root')!).render(<App />);

registerSW();

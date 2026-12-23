import { lang, tr } from './core/lang';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { setShellLang } from './pwa/desktop';
import { registerSW } from './pwa/register';

document.documentElement.lang = lang;
document.title = tr(document.title, 'SnapPrompt - Mark up screenshots with numbered instructions for AI');
setShellLang(lang);

// No StrictMode: Fabric binds to the <canvas> element imperatively and cannot be double-initialised.
createRoot(document.getElementById('root')!).render(<App />);

registerSW();

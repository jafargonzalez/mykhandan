import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { applyEitaaThemeToCss, initEitaaApp } from './eitaa/eitaaSdk';

createRoot(document.getElementById('root')!).render(<App />);

// آماده‌سازی برنامک در محیط ایتا (خارج از ایتا بی‌عمل است)
applyEitaaThemeToCss();
initEitaaApp();

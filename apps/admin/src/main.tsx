import '@fontsource-variable/big-shoulders/index.css';
import '@fontsource-variable/sofia-sans-semi-condensed/index.css';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { App } from './app.tsx';
import { startLive } from './live.ts';

startLive();
createRoot(document.getElementById('root')!).render(<App />);

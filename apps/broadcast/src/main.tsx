import '@fontsource-variable/big-shoulders/index.css';
import '@fontsource-variable/sofia-sans-semi-condensed/index.css';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { App } from './ui/app.tsx';

// Tekstur nomor punggung dan papan iklan digambar dari huruf ini, jadi tunggu sampai siap.
await Promise.race([
  Promise.all([document.fonts.load('900 40px "Big Shoulders Variable"'), document.fonts.load('800 40px "Sofia Sans Semi Condensed Variable"')]),
  new Promise((r) => setTimeout(r, 2500)),
]);
createRoot(document.getElementById('root')!).render(<App />);

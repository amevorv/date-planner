import '@fontsource-variable/bricolage-grotesque';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { loadDatabase } from './data/load';
import './styles.css';

const element = document.getElementById('root');
if (element) {
  const root = createRoot(element);
  loadDatabase().then(
    (db) => root.render(<StrictMode><App db={db} /></StrictMode>),
    (error: unknown) => {
      console.error(error);
      root.render(<p className="fatal">The places list didn’t load. Refresh the page to try again.</p>);
    },
  );
}

// The built app keeps a copy of itself so it opens without internet after the first visit.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((error: unknown) => console.error(error));
}

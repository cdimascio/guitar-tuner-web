import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(<React.StrictMode><App path={location.pathname} /></React.StrictMode>);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/tuner/sw.js', { scope: '/tuner/', updateViaCache: 'none' })
    .catch(error => console.warn('Stringline offline setup failed', error));
}

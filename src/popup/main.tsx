import React from 'react';
import ReactDOM from 'react-dom/client';
import '../ui/styles/tokens.css';
import '../ui/styles/global.css';
import { PopupApp } from './PopupApp';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PopupApp />
  </React.StrictMode>
);

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';

createRoot(document.getElementById('root')!, {
  onCaughtError: (error, errorInfo) => {
    console.error('[GravityHub caught]', error, errorInfo.componentStack);
  },
  onUncaughtError: (error, errorInfo) => {
    console.error('[GravityHub uncaught]', error, errorInfo.componentStack);
  },
}).render(
  <StrictMode>
    <ErrorBoundary label="ứng dụng">
      <App />
    </ErrorBoundary>
  </StrictMode>
);

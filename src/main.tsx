import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initAndroidBridge } from './lib/androidBridge';

initAndroidBridge();

createRoot(document.getElementById('root')!).render(<App />);

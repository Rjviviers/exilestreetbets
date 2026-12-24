import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Overlay } from './Overlay';
import './styles.css';

// The same bundle serves the main window and the in-game overlay window (loaded with #overlay).
const isOverlay = window.location.hash === '#overlay';
createRoot(document.getElementById('root')!).render(isOverlay ? <Overlay /> : <App />);

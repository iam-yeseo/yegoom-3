import { createRoot } from 'react-dom/client';
import { installPressFeedback, installTouchEffect } from '../motion';
import '../styles.css';
import '../pages.css';
import EscapeGame from './EscapeGame';

// Separate entry: no arcade router, bootstrap, user data, service worker or login.
installPressFeedback();
installTouchEffect();
createRoot(document.getElementById('root')!).render(<EscapeGame />);

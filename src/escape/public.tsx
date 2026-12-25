import { createRoot } from 'react-dom/client';
import { listenForTouch } from '../audio/context';
import { installPressFeedback, installTouchEffect } from '../motion';
import '../styles.css';
import '../pages.css';
import EscapeGame from './EscapeGame';

// Separate entry: no arcade router, bootstrap, user data, service worker or login.
installPressFeedback();
installTouchEffect();
listenForTouch();
createRoot(document.getElementById('root')!).render(<EscapeGame />);

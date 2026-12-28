import '@fontsource/huninn/400.css';
import { render } from 'preact';
import { App } from './ui/app.tsx';
import { ignoreSecondPresses } from './ui/second_press.ts';
import { returnToSeat, tryIfAsked } from './ui/store.ts';
import './ui/style.css';
import { keepFromZooming } from './ui/zoom.ts';
import { translateDocument, words } from './words/index.ts';

// A link to another room only changes the end of the address, and browsers stay on the page for that. The page itself never
// causes this event.
addEventListener('hashchange', () => location.reload());

translateDocument(words.game);
keepFromZooming();
ignoreSecondPresses();
tryIfAsked();
void returnToSeat();
render(<App />, document.getElementById('app')!);

// Lets browser tests look at the running match; left out of the published page.
if (import.meta.env.DEV) void import('./ui/store.ts').then((store) => Object.assign(window, { furnicrazy: store }));

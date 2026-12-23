import '@fontsource/huninn/400.css';
import { render } from 'preact';
import { App } from './ui/app.tsx';
import { returnToSeat, tryIfAsked } from './ui/store.ts';
import './ui/style.css';

tryIfAsked();
void returnToSeat();
render(<App />, document.getElementById('app')!);

// Lets browser tests look at the running match; left out of the published page.
if (import.meta.env.DEV) void import('./ui/store.ts').then((store) => Object.assign(window, { furnicrazy: store }));

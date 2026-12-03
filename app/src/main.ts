import { mount } from 'svelte';
import App from './App.svelte';
import { trustedScriptUrl } from './audio/trusted-url.ts';
import './ui/fonts.css';
import './ui/tokens.css';
import './ui/controls.css';

const target = document.getElementById('app');
if (!target) throw new Error('index.html is missing the #app root element');

mount(App, { target });

// The Settings and Range headings use the 600 weight, which the first screen
// does not. Fetch it now, so that opening those views never starts a request
// while the microphone is live (the app makes none after the first load).
void document.fonts.load('600 1em "IBM Plex Sans"');

// Offline support. Registered once the page has loaded, so it never competes
// with the first paint, and only in a production build (dev has no sw.js).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(trustedScriptUrl('/sw.js')).catch(() => undefined);
  });
}

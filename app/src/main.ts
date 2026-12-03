import { mount } from 'svelte';
import App from './App.svelte';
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

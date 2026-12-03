import { mount } from 'svelte';
import App from './App.svelte';
import './ui/tokens.css';
import './ui/controls.css';

const target = document.getElementById('app');
if (!target) throw new Error('index.html is missing the #app root element');

mount(App, { target });

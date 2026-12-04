import { startApp } from './app';
import './style.css';

const app = startApp(document.querySelector<HTMLElement>('#app')!);
(window as unknown as { __workshop: unknown }).__workshop = app;

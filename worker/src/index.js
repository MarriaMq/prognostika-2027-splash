// Точка входу воркера. Тексти імпортуються з private/ лише під час збирання (wrangler вшиває їх у код).
import content from '../../private/content.json';
import { createApp } from './app.js';

export default createApp(content);

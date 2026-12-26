/**
 * Entry point: boot the game into #app.
 */
import './base.css';
import './ui/ui.css';
import './ui/menu.css';
import { Game } from './game/game';

const container = document.getElementById('app');
if (!container) throw new Error('#app mount point missing');

const game = new Game(container);
game.start();

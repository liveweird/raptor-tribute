/**
 * Keep native button activation from also reaching the game's global input
 * manager. The button still receives its normal click; only the keyboard
 * event's bubbling is stopped.
 */
export function keepButtonKeysFromGame(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null;
  if (target?.tagName === 'BUTTON' && (event.key === 'Enter' || event.key === ' ')) {
    event.stopPropagation();
  }
}

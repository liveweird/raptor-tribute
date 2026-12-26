import { keepButtonKeysFromGame } from './keyboard';

/** Room-code lobby for the self-hosted two-player relay. */
export interface OnlineLobbyCallbacks {
  onHost(): void;
  onJoin(code: string): void;
  onBack(): void;
}

export class OnlineLobby {
  private root: HTMLElement;
  private status: HTMLElement;
  private codeInput: HTMLInputElement;

  constructor(parent: HTMLElement, callbacks: OnlineLobbyCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'screen online hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'online-title');
    this.root.setAttribute('tabindex', '-1');
    this.root.innerHTML = `
      <h2 id="online-title">ONLINE CO-OP</h2>
      <p class="tag">two seats · one deterministic mission</p>
      <p class="online-status" role="status" aria-live="polite">HOST A ROOM OR ENTER A FRIEND'S CODE</p>
      <div class="online-controls">
        <button class="online-host" type="button">HOST ROOM</button>
        <input class="online-code" type="text" maxlength="5" autocomplete="off"
          spellcheck="false" placeholder="ROOM CODE" aria-label="Room code" />
        <button class="online-join" type="button">JOIN ROOM</button>
      </div>
      <p class="online-help">HOST: A HOSTS · ENTER / START LAUNCHES WHEN YOUR FRIEND JOINS<br/>
        GUEST: CONTROLS ARE ARROWS + , / . / ;</p>
      <button class="online-back" type="button">BACK <kbd>B</kbd></button>`;
    parent.appendChild(this.root);
    this.root.addEventListener('keydown', keepButtonKeysFromGame);
    this.root.addEventListener('keydown', (event) => {
      this.trapFocus(event);
    });
    this.status = this.root.querySelector('.online-status')!;
    this.codeInput = this.root.querySelector('.online-code')!;

    this.root.querySelector('.online-host')!.addEventListener('click', () => {
      callbacks.onHost();
    });
    this.root.querySelector('.online-join')!.addEventListener('click', () => {
      callbacks.onJoin(this.codeInput.value);
    });
    this.root.querySelector('.online-back')!.addEventListener('click', () => {
      callbacks.onBack();
    });
    this.codeInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        callbacks.onJoin(this.codeInput.value);
      }
    });
  }

  show(): void {
    this.root.classList.remove('hidden');
    this.setStatus("HOST A ROOM OR ENTER A FRIEND'S CODE");
    // Host is the first action and remains the launch control after connecting.
    this.root.querySelector<HTMLButtonElement>('.online-host')?.focus();
  }

  hide(): void {
    const active = document.activeElement;
    this.root.classList.add('hidden');
    if (active instanceof HTMLElement && this.root.contains(active)) active.blur();
  }

  setStatus(text: string): void {
    this.status.textContent = text;
  }

  /** Keep Tab navigation inside the modal lobby. */
  private trapFocus(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const controls = Array.from(
      this.root.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])'),
    );
    if (controls.length === 0) {
      event.preventDefault();
      this.root.focus();
      return;
    }
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !this.root.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !this.root.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }

  focusCode(): void {
    this.codeInput.focus();
  }
}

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
    this.root.innerHTML = `
      <h2>ONLINE CO-OP</h2>
      <p class="tag">two seats · one deterministic mission</p>
      <p class="online-status">HOST A ROOM OR ENTER A FRIEND'S CODE</p>
      <div class="online-controls">
        <button class="online-host" type="button">HOST ROOM</button>
        <input class="online-code" type="text" maxlength="5" autocomplete="off"
          spellcheck="false" placeholder="ROOM CODE" aria-label="Room code" />
        <button class="online-join" type="button">JOIN ROOM</button>
      </div>
      <p class="online-help">HOST: ENTER LAUNCHES WHEN YOUR FRIEND JOINS<br/>
        GUEST: CONTROLS ARE ARROWS + , / . / ;</p>
      <button class="online-back" type="button">BACK</button>`;
    parent.appendChild(this.root);
    this.status = this.root.querySelector('.online-status')!;
    this.codeInput = this.root.querySelector('.online-code')!;

    this.root.querySelector('.online-host')!.addEventListener('click', callbacks.onHost);
    this.root.querySelector('.online-join')!.addEventListener('click', () => {
      callbacks.onJoin(this.codeInput.value);
    });
    this.root.querySelector('.online-back')!.addEventListener('click', callbacks.onBack);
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
  }

  hide(): void {
    this.root.classList.add('hidden');
  }

  setStatus(text: string): void {
    this.status.textContent = text;
  }

  focusCode(): void {
    this.codeInput.focus();
  }
}

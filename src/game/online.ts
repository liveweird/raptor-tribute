export type OnlineRole = 'host' | 'guest';

export interface OnlineConfig {
  seed: number;
  difficultyId: string;
  challengeId: string;
  shipId: string;
  loadoutId: string;
}

export type OnlineAction =
  | { type: 'draft'; id: string }
  | { type: 'buy'; index: number }
  | { type: 'continue' }
  | { type: 'pause'; paused: boolean }
  | { type: 'retry' }
  | { type: 'shop' }
  | { type: 'gameover' };

export type OnlineEvent =
  | {
      type: 'status';
      status: 'connecting' | 'waiting' | 'closed';
      code?: string;
      role?: OnlineRole;
    }
  | { type: 'peer-joined' }
  | { type: 'peer-left' }
  | { type: 'start'; config: OnlineConfig }
  | { type: 'input'; step: number; seat: 'p1' | 'p2'; code: number }
  | { type: 'action'; action: OnlineAction }
  | { type: 'hash'; step: number; hash: string }
  | { type: 'error'; message: string };

interface SocketLike {
  readyState: number;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  send(data: string): void;
  close(): void;
}

export type WebSocketFactory = (url: string) => SocketLike;

const OPEN = 1;
const ROOM_CODE = /^[A-HJ-NP-Z2-9]{5}$/;
/** Online ticks are run-global; replay traces retain their own per-mission cap. */
const MAX_STEP = 1_000_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseConfig(value: unknown): OnlineConfig | null {
  if (!isRecord(value)) return null;
  const { seed, difficultyId, challengeId, shipId, loadoutId } = value;
  if (!Number.isSafeInteger(seed) || (seed as number) < 0 || (seed as number) > 0x7fffffff) {
    return null;
  }
  const ids = [difficultyId, challengeId, shipId, loadoutId];
  if (ids.some((id) => typeof id !== 'string' || id.length === 0 || id.length > 64)) return null;
  return {
    seed: seed as number,
    difficultyId: difficultyId as string,
    challengeId: challengeId as string,
    shipId: shipId as string,
    loadoutId: loadoutId as string,
  };
}

function parseAction(value: unknown): OnlineAction | null {
  if (!isRecord(value) || typeof value.type !== 'string') return null;
  if (value.type === 'draft' && typeof value.id === 'string' && value.id.length <= 64) {
    return { type: 'draft', id: value.id };
  }
  if (value.type === 'buy' && Number.isSafeInteger(value.index) && (value.index as number) >= 0) {
    return { type: 'buy', index: value.index as number };
  }
  if (value.type === 'continue') return { type: 'continue' };
  if (value.type === 'pause' && typeof value.paused === 'boolean') {
    return { type: 'pause', paused: value.paused };
  }
  if (value.type === 'retry') return { type: 'retry' };
  if (value.type === 'shop') return { type: 'shop' };
  if (value.type === 'gameover') return { type: 'gameover' };
  return null;
}

export function defaultRelayUrl(): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const configured = env?.VITE_RELAY_URL;
  if (configured) return configured;
  const location = (globalThis as { location?: Location }).location;
  if (!location?.host) return 'ws://localhost:8080/ws';
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${location.host}/ws`;
}

export class OnlineSession {
  private socket: SocketLike | null = null;
  private role: OnlineRole | null = null;
  private code: string | null = null;
  private pending: 'host' | 'join' | null = null;
  private joinCode = '';
  private manualClose = false;

  constructor(
    private url: string,
    private emit: (event: OnlineEvent) => void,
    private factory: WebSocketFactory = (url) => new WebSocket(url),
  ) {}

  getRole(): OnlineRole | null {
    return this.role;
  }

  getCode(): string | null {
    return this.code;
  }

  host(): void {
    this.open('host');
  }

  join(code: string): void {
    const normalized = code.trim().toUpperCase();
    if (!ROOM_CODE.test(normalized)) {
      this.emit({ type: 'error', message: 'INVALID_ROOM_CODE' });
      return;
    }
    this.open('join', normalized);
  }

  close(): void {
    this.manualClose = true;
    this.pending = null;
    const socket = this.socket;
    this.socket = null;
    this.role = null;
    this.code = null;
    if (socket) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      socket.close();
    }
  }

  sendStart(config: OnlineConfig): void {
    if (this.role === 'host') this.sendPayload({ type: 'start', config });
  }

  sendInput(step: number, code: number): void {
    if (this.role) this.sendPayload({ type: 'input', step, code });
  }

  sendAction(action: OnlineAction): void {
    if (this.role) this.sendPayload({ type: 'action', action });
  }

  sendHash(step: number, hash: string): void {
    if (this.role) this.sendPayload({ type: 'hash', step, hash });
  }

  private open(mode: 'host' | 'join', code = ''): void {
    this.close();
    this.manualClose = false;
    this.pending = mode;
    this.joinCode = code;
    this.emit({ type: 'status', status: 'connecting' });
    try {
      const socket = this.factory(this.url);
      this.socket = socket;
      socket.onopen = () => {
        if (this.socket !== socket) return;
        this.sendPayload(mode === 'host' ? { type: 'create' } : { type: 'join', code }, false);
      };
      socket.onmessage = (event) => {
        if (this.socket === socket) this.handleServerMessage(String(event.data));
      };
      socket.onerror = () => {
        if (this.socket === socket) this.emit({ type: 'error', message: 'CONNECTION_FAILED' });
      };
      socket.onclose = () => {
        if (this.socket !== socket || this.manualClose) return;
        this.socket = null;
        this.role = null;
        this.code = null;
        this.emit({ type: 'status', status: 'closed' });
      };
    } catch {
      this.socket = null;
      this.emit({ type: 'error', message: 'CONNECTION_FAILED' });
    }
  }

  private sendPayload(payload: unknown, relay = true): void {
    if (!this.socket || this.socket.readyState !== OPEN) return;
    try {
      const message = relay ? { type: 'relay', payload } : payload;
      this.socket.send(JSON.stringify(message));
    } catch {
      this.emit({ type: 'error', message: 'MESSAGE_FAILED' });
    }
  }

  private handleServerMessage(text: string): void {
    let message: unknown;
    try {
      message = JSON.parse(text);
    } catch {
      this.emit({ type: 'error', message: 'INVALID_SERVER_MESSAGE' });
      return;
    }
    if (!isRecord(message) || typeof message.type !== 'string') {
      this.emit({ type: 'error', message: 'INVALID_SERVER_MESSAGE' });
      return;
    }

    if (message.type === 'created' || message.type === 'joined') {
      const expectedPending = message.type === 'created' ? 'host' : 'join';
      const expectedRole = message.type === 'created' ? 'host' : 'guest';
      if (
        this.pending !== expectedPending ||
        message.role !== expectedRole ||
        typeof message.code !== 'string' ||
        !ROOM_CODE.test(message.code) ||
        (message.type === 'joined' && message.code !== this.joinCode)
      ) {
        this.emit({ type: 'error', message: 'INVALID_SERVER_MESSAGE' });
        return;
      }
      this.pending = null;
      this.role = expectedRole;
      this.code = message.code;
      this.emit({ type: 'status', status: 'waiting', code: this.code, role: this.role });
      return;
    }
    if (message.type === 'peer-joined') {
      this.emit({ type: 'peer-joined' });
      return;
    }
    if (message.type === 'peer-left') {
      this.emit({ type: 'peer-left' });
      return;
    }
    if (message.type === 'error') {
      this.emit({
        type: 'error',
        message: typeof message.message === 'string' ? message.message : 'RELAY_ERROR',
      });
      return;
    }
    if (message.type === 'relay') this.handleRelay(message);
  }

  private handleRelay(message: Record<string, unknown>): void {
    const expectedSender = this.role === 'host' ? 'guest' : 'host';
    if (!this.role || message.from !== expectedSender || !isRecord(message.payload)) return;
    const payload = message.payload;

    if (payload.type === 'input') {
      if (
        !Number.isSafeInteger(payload.step) ||
        (payload.step as number) < 0 ||
        (payload.step as number) > MAX_STEP ||
        !Number.isInteger(payload.code) ||
        (payload.code as number) < 0 ||
        (payload.code as number) > 127
      ) {
        return;
      }
      this.emit({
        type: 'input',
        step: payload.step as number,
        seat: expectedSender === 'host' ? 'p1' : 'p2',
        code: payload.code as number,
      });
      return;
    }

    if (payload.type === 'action') {
      const action = parseAction(payload.action);
      if (action) this.emit({ type: 'action', action });
      return;
    }
    if (payload.type === 'hash') {
      if (
        Number.isSafeInteger(payload.step) &&
        (payload.step as number) >= 0 &&
        (payload.step as number) <= MAX_STEP &&
        typeof payload.hash === 'string' &&
        /^[0-9a-f]{8}$/.test(payload.hash)
      ) {
        this.emit({ type: 'hash', step: payload.step as number, hash: payload.hash });
      }
      return;
    }
    if (this.role !== 'guest') return;
    if (payload.type === 'start') {
      const config = parseConfig(payload.config);
      if (config) this.emit({ type: 'start', config });
    }
  }
}

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { content } from '../src/content/registry';
import { spawnBoss, startMission } from '../src/sim/director';
import { xpNeeded } from '../src/sim/drafts';
import { addPlayer, createWorld, ALT_COOLDOWN, ALT_DURATION, type World } from '../src/sim/world';
import { AudioEngine } from '../src/audio/audio';
import { Hud } from '../src/ui/hud';
import { keepButtonKeysFromGame } from '../src/ui/keyboard';
import { OnlineLobby } from '../src/ui/online';
import { Screens } from '../src/ui/screens';
import { ShopView } from '../src/ui/shop';

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

function freshWorld(): World {
  const world = createWorld(1234);
  addPlayer(world, 'p1', 'allrounder');
  startMission(world);
  return world;
}

function mount<T>(create: (parent: HTMLElement) => T): T {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  return create(parent);
}

describe('Hud', () => {
  it('renders hull fraction, low-hull state, and score formatting', () => {
    const world = freshWorld();
    const hud = mount((p) => new Hud(p));
    const root = document.querySelector('.hud')!;
    const p = world.players[0]!;

    p.hull = p.maxHull / 2;
    world.run.score = 12345;
    hud.update(world, 0.016);
    expect(root.querySelector('.hull-bar .fill')!.textContent).toBe('');
    expect((root.querySelector('.hull-bar .fill') as HTMLElement).style.width).toBe('50%');
    expect(root.querySelector('.hud-score')!.textContent).toBe('12,345');
    expect(root.querySelector('.hull-bar')!.classList.contains('low')).toBe(false);

    p.hull = p.maxHull * 0.2;
    hud.update(world, 0.016);
    expect(root.querySelector('.hull-bar')!.classList.contains('low')).toBe(true);
    expect(root.querySelector('.hud-vignette')!.classList.contains('on')).toBe(true);
  });

  it('shows the combo only while a chain of 2+ is burning', () => {
    const world = freshWorld();
    const hud = mount((p) => new Hud(p));
    const combo = document.querySelector('.hud-combo')!;

    world.run.comboCount = 3;
    world.run.comboT = 1;
    hud.update(world, 0.016);
    expect(combo.classList.contains('show')).toBe(true);
    expect(combo.textContent).toContain('3 CHAIN');

    world.run.comboCount = 1;
    hud.update(world, 0.016);
    expect(combo.classList.contains('show')).toBe(false);
  });

  it('shows the boss bar with phase while a boss is alive', () => {
    const world = freshWorld();
    spawnBoss(world);
    const hud = mount((p) => new Hud(p));
    hud.update(world, 0.016);
    const wrap = document.querySelector('.hud-boss')!;
    expect(wrap.classList.contains('show')).toBe(true);
    expect(document.querySelector('.hud-boss-name')!.textContent).toContain('PHASE 1');
    world.boss!.dead = true;
    hud.update(world, 0.016);
    expect(wrap.classList.contains('show')).toBe(false);
  });

  it('reveals seat two only in co-op', () => {
    const world = freshWorld();
    const hud = mount((p) => new Hud(p));
    hud.update(world, 0.016);
    expect(document.querySelector('.hud-seat2')!.classList.contains('hidden')).toBe(true);
    addPlayer(world, 'p2', 'allrounder');
    hud.update(world, 0.016);
    expect(document.querySelector('.hud-seat2')!.classList.contains('hidden')).toBe(false);
  });

  it('shows the local seat weapon charge and timed effects on the main HUD', () => {
    const world = freshWorld();
    const hud = mount((p) => new Hud(p));
    const host = world.players[0]!;
    const guest = addPlayer(world, 'p2', 'engineering');
    host.credits = 60;
    host.abilityCd = 11;
    guest.credits = 120;
    guest.weapons.push('scatter');
    guest.beamCooldowns.mining_laser = 1.2;
    guest.hyperT = 3.2;

    hud.update(world, 0.016, 1);
    expect(document.querySelector('.hud-tl .hud-label')!.textContent).toBe('P2 HULL');
    expect(document.querySelector('.hud-weapons')!.textContent).toBe('Mining Laser · Scatter Shot');
    expect(document.querySelector('.hud-weapon-charge')!.textContent).toContain('recharging 2s');
    expect(document.querySelector('.hud-effects')!.textContent).toContain('Hyper-Core 4s');
    expect(document.querySelector('.hud-ability-label')!.textContent).toBe('PASSIVE');
    expect(document.querySelector('.hud-wing-status')!.textContent).toContain('COOLING 11s');
    expect(document.querySelector('.hud-credits')!.textContent).toContain('180');

    hud.update(world, 0.016);
    expect(document.querySelector('.hud-weapons')!.textContent).toBe('Vulcan Cannon');
    expect(document.querySelector('.hud-wing-weapons')!.textContent).toBe(
      'Mining Laser · Scatter Shot',
    );
    expect(document.querySelector('.hud-wing-charge')!.textContent).toContain('recharging 2s');
  });

  it('expires transient messages after their TTL', () => {
    const world = freshWorld();
    const hud = mount((p) => new Hud(p));
    hud.showMessage('HELLO', 1);
    const message = document.querySelector('.hud-message')!;
    expect(message.textContent).toBe('HELLO');
    expect(message.classList.contains('show')).toBe(true);
    hud.update(world, 1.1);
    expect(message.classList.contains('show')).toBe(false);
  });

  it('renders alt charge vs cooldown and xp progress', () => {
    const world = freshWorld();
    const hud = mount((p) => new Hud(p));
    const p = world.players[0]!;
    p.altCd = ALT_COOLDOWN / 2;
    world.run.xpLevel = 2;
    world.run.xp = xpNeeded(2) / 2;
    hud.update(world, 0.016);
    expect(document.querySelector('.alt-bar')!.classList.contains('cooling')).toBe(true);
    expect((document.querySelector('.alt-bar .fill') as HTMLElement).style.width).toBe('50%');
    expect(document.querySelector('.hud-xp-level')!.textContent).toBe('LV 2');
    expect((document.querySelector('.xp-bar .fill') as HTMLElement).style.width).toBe('50%');

    p.altCd = 0;
    p.altCharge = ALT_DURATION / 2;
    hud.update(world, 0.016);
    expect(document.querySelector('.alt-bar')!.classList.contains('cooling')).toBe(false);
    expect((document.querySelector('.alt-bar .fill') as HTMLElement).style.width).toBe('50%');
  });
});

describe('ShopView', () => {
  it('renders one card per upgrade and reports credits', () => {
    const world = freshWorld();
    world.players[0]!.credits = 1234;
    const shop = mount(
      (p) => new ShopView(p, { onBuy: () => undefined, onContinue: () => undefined }),
    );
    shop.open(world);
    expect(document.querySelectorAll('.shop-card')).toHaveLength(content.allUpgrades.length);
    expect(document.querySelector('.shop-credits span')!.textContent).toBe('1,234');
  });

  it('uses the wing total for credits and affordability', () => {
    const world = freshWorld();
    world.players[0]!.credits = 60;
    addPlayer(world, 'p2', 'engineering').credits = 100;
    const shop = mount(
      (p) => new ShopView(p, { onBuy: () => undefined, onContinue: () => undefined }),
    );
    shop.open(world);
    const armor = content.allUpgrades.findIndex((u) => u.id === 'armor');
    expect(document.querySelector('.shop-credits span')!.textContent).toBe('160');
    expect(
      document.querySelector(`.shop-card[data-index="${armor}"]`)?.classList.contains('afford'),
    ).toBe(true);
  });

  it('marks maxed and unlocked cards and wires buy/continue clicks', () => {
    const world = freshWorld();
    const onBuy = vi.fn();
    const onContinue = vi.fn();
    const shop = mount((p) => new ShopView(p, { onBuy, onContinue }));
    const stat = content.allUpgrades.find((u) => u.kind !== 'weapon')!;
    const weapon = content.allUpgrades.find((u) => u.kind === 'weapon')!;
    world.run.upgradeLevels[stat.id] = stat.maxLevel;
    world.run.upgradeLevels[weapon.id] = 1;
    shop.open(world);

    const cards = Array.from(document.querySelectorAll<HTMLElement>('.shop-card'));
    const statCard = cards[content.allUpgrades.indexOf(stat)]!;
    expect(statCard.querySelector('.shop-cost')!.textContent).toBe('MAX');
    expect(statCard.classList.contains('maxed')).toBe(true);
    const weaponCard = cards[content.allUpgrades.indexOf(weapon)]!;
    expect(weaponCard.querySelector('.shop-cost')!.textContent).toBe('UNLOCKED');
    expect(weaponCard.classList.contains('owned')).toBe(true);

    cards[0]!.click();
    expect(onBuy).toHaveBeenCalledWith(0);
    document.querySelector('.shop-launch')!.dispatchEvent(new Event('click'));
    expect(onContinue).toHaveBeenCalled();
  });

  it('flags affordable cards when credits cover the cost', () => {
    const world = freshWorld();
    world.players[0]!.credits = 1_000_000;
    const shop = mount(
      (p) => new ShopView(p, { onBuy: () => undefined, onContinue: () => undefined }),
    );
    shop.open(world);
    const first = content.allUpgrades[0]!;
    const card = document.querySelectorAll<HTMLElement>('.shop-card')[0]!;
    expect(first.kind === 'weapon' || card.classList.contains('afford')).toBe(true);
  });
});

describe('Screens', () => {
  it('selects difficulty, hangar, challenge, and toggles on the title', () => {
    const screens = mount((p) => new Screens(p));
    expect(document.querySelectorAll('.diff-row .diff-chip.selected')).toHaveLength(1);
    screens.setDifficulty('ace');
    const chips = Array.from(document.querySelectorAll<HTMLElement>('.diff-row .diff-chip'));
    expect(chips.filter((c) => c.classList.contains('selected'))).toHaveLength(1);
    expect(chips.find((c) => c.classList.contains('selected'))!.textContent).toContain('Ace');
    chips[0]!.focus();
    screens.setDifficulty('pilot');
    expect(document.activeElement).toBe(chips[0]);

    screens.setHangar('allrounder');
    expect(document.querySelector('.hangar-row.ships .diff-chip.selected')!.textContent).toBe(
      'AR-1',
    );
    expect(document.querySelector('.ship-name')!.textContent).toContain('Allrounder');
    expect(document.querySelector('.ship-weapon')!.textContent).toBe('Vulcan Cannon');
    expect(document.querySelector('.hull-stat')!.textContent).toBe('100');
    const challenge = content.allChallenges[0]!;
    screens.setChallenge(challenge.id);
    expect(document.querySelector('.hangar-row.challenges .diff-chip.selected')).not.toBeNull();

    screens.setCoop(true);
    expect(document.querySelector('.coop-row b')!.textContent).toBe('Two pilots');
    expect(document.querySelector('.coop-row')!.getAttribute('aria-pressed')).toBe('true');
    screens.setCoop(false);
    expect(document.querySelector('.coop-row b')!.textContent).toBe('Solo');
    screens.setShake(false);
    expect(document.querySelector('.shake-row')!.classList.contains('on')).toBe(false);
    screens.setFlashReduced(true);
    expect(document.querySelector('.flash-row')!.classList.contains('on')).toBe(true);
  });

  it('reports clickable sortie setup and launch actions', () => {
    const onTitleAction = vi.fn();
    mount((p) => new Screens(p, undefined, undefined, onTitleAction));

    document.querySelector<HTMLButtonElement>('[data-title-id="ace"]')!.click();
    document.querySelector<HTMLButtonElement>('[data-title-id="interceptor"]')!.click();
    document.querySelector<HTMLButtonElement>('[data-title-id="bounty"]')!.click();
    document.querySelector<HTMLButtonElement>('[data-title-action="coop"]')!.click();
    document.querySelector<HTMLButtonElement>('[data-title-action="launch"]')!.click();

    expect(onTitleAction).toHaveBeenNthCalledWith(1, { kind: 'difficulty', id: 'ace' });
    expect(onTitleAction).toHaveBeenNthCalledWith(2, { kind: 'ship', id: 'interceptor' });
    expect(onTitleAction).toHaveBeenNthCalledWith(3, { kind: 'challenge', id: 'bounty' });
    expect(onTitleAction).toHaveBeenNthCalledWith(4, { kind: 'coop' });
    expect(onTitleAction).toHaveBeenNthCalledWith(5, { kind: 'launch' });
  });

  it('places launch and online buttons before the setup options in tab order', () => {
    mount((p) => new Screens(p));
    const buttons = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.sortie-console button'),
    );
    expect(buttons[0]!.classList.contains('launch-sortie')).toBe(true);
    expect(buttons[1]!.classList.contains('online-open')).toBe(true);
    expect(buttons[2]!.dataset.titleAction).toBe('difficulty');
  });

  it('updates the visible hull briefing from content', () => {
    const screens = mount((p) => new Screens(p));
    screens.setHangar('interceptor');

    expect(document.querySelector('.ship-name')!.textContent).toContain('Interceptor');
    expect(document.querySelector('.ship-weapon')!.textContent).toBe('Incinerating Rockets');
    expect(document.querySelector('.ship-ability')!.textContent).toBe('Signal cloak');
    expect(document.querySelector('.ship-alt-name')!.textContent).toBe('Flashover');
    expect(document.querySelector('.ship-alt-desc')!.textContent).toContain('nearby');
    expect(document.querySelector('.speed-stat')!.textContent).toBe('13.5');
    expect(document.querySelector<HTMLImageElement>('.ship-preview')!.src).toContain(
      '/art/ships/interceptor.webp',
    );
  });

  it('shows pause, game over, and hides everything', () => {
    const world = freshWorld();
    world.run.score = 9001;
    const screens = mount((p) => new Screens(p));
    screens.showPause(true);
    expect(document.querySelector('.screen.pause')!.classList.contains('hidden')).toBe(false);
    screens.showPause(false);
    screens.showGameOver(world);
    const over = document.querySelector('.screen.over')!;
    expect(over.classList.contains('hidden')).toBe(false);
    expect(over.textContent).toContain('9,001');
    screens.hideAll();
    for (const cls of ['title', 'pause', 'over', 'draft']) {
      expect(document.querySelector(`.screen.${cls}`)!.classList.contains('hidden')).toBe(true);
    }
  });

  it('renders draft cards and reports the pick', () => {
    const onDraft = vi.fn();
    const screens = mount((p) => new Screens(p, undefined, onDraft));
    const ids = Array.from(content.drafts.keys()).slice(0, 3);
    screens.showDraft(ids, {}, 1);
    const cards = Array.from(document.querySelectorAll<HTMLElement>('.draft-card'));
    expect(cards).toHaveLength(3);
    cards[1]!.click();
    expect(onDraft).toHaveBeenCalledWith(ids[1]!);
    screens.hideDraft();
    expect(document.querySelector('.screen.draft')!.classList.contains('hidden')).toBe(true);
  });

  it('wires the online button and auto-hides notices after 4s', () => {
    vi.useFakeTimers();
    const onOnline = vi.fn();
    const screens = mount((p) => new Screens(p, onOnline));
    document.querySelector('.online-open')!.dispatchEvent(new Event('click'));
    expect(onOnline).toHaveBeenCalled();
    screens.showNotice('REPLAY OK');
    const notice = document.querySelector('.notice')!;
    expect(notice.textContent).toBe('REPLAY OK');
    expect(notice.classList.contains('hidden')).toBe(false);
    vi.advanceTimersByTime(4000);
    expect(notice.classList.contains('hidden')).toBe(true);
  });
});

describe('OnlineLobby', () => {
  function lobby() {
    const callbacks = {
      onHost: vi.fn(),
      onJoin: vi.fn(),
      onBack: vi.fn(),
    };
    const view = mount((p) => new OnlineLobby(p, callbacks));
    return { view, callbacks };
  }

  it('joins with the entered code from the button or Enter', () => {
    const { callbacks } = lobby();
    const input = document.querySelector<HTMLInputElement>('.online-code')!;
    input.value = 'ABCDE';
    document.querySelector('.online-join')!.dispatchEvent(new Event('click'));
    expect(callbacks.onJoin).toHaveBeenCalledWith('ABCDE');
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(callbacks.onJoin).toHaveBeenCalledTimes(2);
  });

  it('shows, hides, sets status, and traps Tab inside the modal', () => {
    const { view, callbacks } = lobby();
    view.show();
    const root = document.querySelector('.screen.online')!;
    expect(root.classList.contains('hidden')).toBe(false);
    expect(document.activeElement).toBe(document.querySelector('.online-host'));
    view.setStatus('WAITING…');
    expect(document.querySelector('.online-status')!.textContent).toBe('WAITING…');

    const back = document.querySelector<HTMLElement>('.online-back')!;
    back.focus();
    back.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(document.querySelector('.online-host'));

    document.querySelector('.online-host')!.dispatchEvent(new Event('click'));
    expect(callbacks.onHost).toHaveBeenCalled();
    document.querySelector('.online-back')!.dispatchEvent(new Event('click'));
    expect(callbacks.onBack).toHaveBeenCalled();
    view.hide();
    expect(root.classList.contains('hidden')).toBe(true);
  });
});

describe('keepButtonKeysFromGame', () => {
  it('stops Enter/Space on buttons only', () => {
    const stop = vi.fn();
    keepButtonKeysFromGame({
      target: { tagName: 'BUTTON' },
      key: 'Enter',
      stopPropagation: stop,
    } as unknown as KeyboardEvent);
    expect(stop).toHaveBeenCalledTimes(1);
    stop.mockClear();
    keepButtonKeysFromGame({
      target: { tagName: 'BUTTON' },
      key: 'Tab',
      stopPropagation: stop,
    } as unknown as KeyboardEvent);
    expect(stop).not.toHaveBeenCalled();
    keepButtonKeysFromGame({
      target: { tagName: 'DIV' },
      key: 'Enter',
      stopPropagation: stop,
    } as unknown as KeyboardEvent);
    expect(stop).not.toHaveBeenCalled();
  });
});

describe('AudioEngine mute guard', () => {
  it('does not throw before unlock', () => {
    expect(() => new AudioEngine().toggleMute()).not.toThrow();
  });
});

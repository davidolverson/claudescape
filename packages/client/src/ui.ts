import {
  ITEMS, NODE_KINDS, SKILL_NAMES, xpToReach, levelForXp, MAX_LEVEL,
  type Command, type GameState, type ItemId, type SkillId,
} from '@claudescape/core';

const ITEM_COLORS: Record<ItemId, string> = {
  greenoak_timber: '#6fbf5f',
  silverpine_timber: '#a9cfc0',
  emberwillow_timber: '#e09a5c',
  rough_copperstone: '#c98a52',
  ironvein_chunk: '#9aa5b1',
  deepslate_core: '#6d7382',
  river_dace: '#7fb6d9',
  silver_perch: '#c9d4dc',
  duskfin_trout: '#8a7fb5',
};

function abbr(itemId: ItemId): string {
  return ITEMS[itemId].name
    .split(' ')
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

const SKILLS: SkillId[] = ['forestry', 'prospecting', 'angling'];

export interface UI {
  /** Call once per completed tick with the fresh state and the player's screen position. */
  render(state: GameState, playerScreen: { x: number; y: number }): void;
  toast(text: string): void;
}

export function initUI(enqueue: (cmd: Command) => void): UI {
  const skillsPanel = document.getElementById('skills-panel')!;
  const invPanel = document.getElementById('inv-panel')!;
  const log = document.getElementById('log')!;
  const bankModal = document.getElementById('bank-modal')!;
  const bankGrid = document.getElementById('bank-grid')!;
  const depositAll = document.getElementById('deposit-all')!;
  const toastEl = document.getElementById('toast')!;
  const floaters = document.getElementById('floaters')!;

  depositAll.addEventListener('click', () => enqueue({ type: 'deposit', slot: 'all' }));

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  function toast(text: string): void {
    toastEl.textContent = text;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2600);
  }

  function renderSkills(state: GameState): void {
    skillsPanel.innerHTML = '';
    for (const skill of SKILLS) {
      const xp = state.player.xp[skill];
      const level = levelForXp(xp);
      const next = level >= MAX_LEVEL ? 'max' : `${xp} / ${xpToReach(level + 1)} xp`;
      const div = document.createElement('div');
      div.className = 'skill';
      div.title = `${SKILL_NAMES[skill]}: ${next}`;
      div.innerHTML = `<div class="lvl">${level}</div><div class="name">${SKILL_NAMES[skill]}</div>`;
      skillsPanel.appendChild(div);
    }
  }

  function renderInventory(state: GameState): void {
    const bankOpen = state.player.action?.type === 'bank' && state.player.action.open;
    invPanel.innerHTML = '';
    state.player.inventory.forEach((itemId, slot) => {
      const cell = document.createElement('div');
      cell.className = itemId ? 'inv-slot' : 'inv-slot empty';
      if (itemId) {
        cell.style.background = ITEM_COLORS[itemId];
        cell.textContent = abbr(itemId);
        cell.title = `${ITEMS[itemId].name} — click to ${bankOpen ? 'deposit' : 'drop'}`;
        cell.addEventListener('click', () =>
          enqueue(bankOpen ? { type: 'deposit', slot } : { type: 'drop', slot }),
        );
      }
      invPanel.appendChild(cell);
    });
  }

  function renderBank(state: GameState): void {
    const open = state.player.action?.type === 'bank' && state.player.action.open;
    bankModal.classList.toggle('hidden', !open);
    if (!open) return;
    bankGrid.innerHTML = '';
    const entries = Object.entries(state.player.bank) as [ItemId, number][];
    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'bank-empty';
      empty.textContent = 'The chest is empty.';
      bankGrid.appendChild(empty);
      return;
    }
    for (const [itemId, count] of entries) {
      const cell = document.createElement('div');
      cell.className = 'bank-item';
      cell.style.background = ITEM_COLORS[itemId];
      cell.innerHTML = `${ITEMS[itemId].name}<span class="count">×${count}</span>`;
      cell.addEventListener('click', (e) =>
        enqueue({ type: 'withdraw', itemId, count: e.shiftKey ? 5 : 1 }),
      );
      bankGrid.appendChild(cell);
    }
  }

  function pushLog(text: string): void {
    for (const line of log.querySelectorAll('.line.latest')) line.classList.remove('latest');
    const div = document.createElement('div');
    div.className = 'line latest';
    div.textContent = text;
    log.appendChild(div);
    while (log.children.length > 40) log.removeChild(log.firstChild!);
    log.scrollTop = log.scrollHeight;
  }

  function spawnFloater(text: string, screen: { x: number; y: number }, color?: string): void {
    const div = document.createElement('div');
    div.className = 'floater';
    div.textContent = text;
    if (color) div.style.color = color;
    div.style.left = `${screen.x}px`;
    div.style.top = `${screen.y}px`;
    floaters.appendChild(div);
    setTimeout(() => div.remove(), 1500);
  }

  pushLog('Welcome to ClaudeScape.');

  function render(state: GameState, playerScreen: { x: number; y: number }): void {
    renderSkills(state);
    renderInventory(state);
    renderBank(state);
    for (const event of state.events) {
      switch (event.type) {
        case 'message':
          pushLog(event.text);
          break;
        case 'xp':
          spawnFloater(`+${event.amount} ${SKILL_NAMES[event.skill]}`, playerScreen);
          break;
        case 'levelUp':
          toast(`${SKILL_NAMES[event.skill]} level ${event.level}!`);
          break;
        case 'item':
          break; // inventory panel already shows it
      }
    }
  }

  return { render, toast };
}

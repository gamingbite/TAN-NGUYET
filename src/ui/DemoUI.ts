import type {
  ActionResult, CharacterAppearance, ClassId, CompanionCommand, GameState, ItemId, QuestId, RecipeId,
} from '../game/model/types';
import { ITEMS, CLASS_NAMES, RACE_NAMES, BALANCE } from '../game/model/catalog';
import { maxHp, maxMp, xpToNext } from '../game/model/state';
import { getZone, ZONE_NAMES } from '../game/world/maps';
import { runtimeAvailabilityError } from '../game/runtime/contentAvailability';
import { V04_KILN_PREVIEW } from '../game/runtime/devFlags';
import { previewEnhancement } from '../game/model/enhancement';
import { BUFFS } from '../game/model/buffs';
import type { CoinId } from '../game/model/wallet';
import { EXCHANGES } from './templates/kiln';
import type { GameSettings } from '../game/model/settings';
import { parseSave } from '../game/model/storage';
import type { QuestGuidanceStatus } from '../game/scenes/DemoScene';
import { preloadB2Portraits } from '../game/world/B2Portrait';
import { BALANCE as RUNTIME_BALANCE } from '../game/runtime/balance';
import {
  COMPANION_COMMANDS, FIXED_SKILLS, NPC_NAMES, escape, isNight, portrait, quantity, skillIcon,
  type BagFilter, type NPCRole, type TemplateContext,
} from './templates/shared';
import { hudTracker, journeySteps, questTracker, trackedQuestIds } from './templates/hud';
import { journalPanel } from './templates/quests';
import { characterSheet, companionPanel, craftPanel, helpPanel, inventoryPanel, mapPanel, skillsPanel, stashPanel } from './templates/panels';
import { npcPanel } from './templates/dialogue';
import { chapterEnding, demoEndingBody, marshEnding, menuBody, pauseBody, pveEnding } from './templates/endings';
import { gameShell, titleScreen } from './templates/screens';

export interface DemoUIActions {
  create: (appearance: CharacterAppearance) => void;
  continue: () => void;
  pause: () => void;
  resume: () => void;
  save: () => ActionResult;
  returnToTitle: () => void;
  travel: () => ActionResult;
  usePotion: (id: ItemId) => ActionResult;
  switchClass: (id: ClassId) => ActionResult;
  craft: (id: RecipeId) => ActionResult;
  learnRecipe: (id: RecipeId) => ActionResult;
  equip: (id: ItemId, level?: number) => ActionResult;
  enhance: (slotIndex: number) => ActionResult;
  exchange: (from: CoinId, to: CoinId, amount: number) => ActionResult;
  kilnSamples: () => ActionResult;
  buy: (id: ItemId) => ActionResult;
  sell: (id: ItemId) => ActionResult;
  quest: (id: QuestId) => ActionResult;
  learnClass: (id: ClassId) => ActionResult;
  hireCompanion: () => ActionResult;
  stashDeposit: (bagIndex: number) => ActionResult;
  stashWithdraw: (stashIndex: number) => ActionResult;
  companionCommand: (command: CompanionCommand) => ActionResult;
  dismissCompanion: () => ActionResult;
  getSettings: () => GameSettings;
  getItemIcon: (id: ItemId) => string | undefined;
  getNpcPortrait?: (role: 'researcher') => string | undefined;
  getSkillIcon?: (id: string) => string | undefined;
  updateSettings: (patch: Partial<GameSettings>) => ActionResult;
  exportSave: () => ActionResult;
  importSave: (raw: string) => ActionResult;
  listSaveBackups: () => Array<{ key: string; raw: string }>;
  exportBackup: (key: string) => ActionResult;
  fullscreen: () => Promise<ActionResult>;
}

type PanelId = 'character' | 'skills' | 'inventory' | 'quests' | 'craft' | 'map' | 'help' | 'settings' | 'save-data' | 'companion';
export interface CombatStatus {
  attack: number;
  dodge: number;
  skills: [number, number];
  riftEncounter?: boolean;
  boss: { name: string; hp: number; maxHp: number; phase: number; warning: boolean; cue?: string; inArena?: boolean; singlePhase?: boolean } | null;
}
type Tone = 'info' | 'success' | 'danger';
const percent = (current: number, maximum: number): number => Math.max(0, Math.min(100, current / maximum * 100));
// Original AI-generated decoration, exported once to native pixels. Gameplay,
// text and fills stay in the DOM; an unavailable image leaves the CSS fallback.
const HUD_ART = [
  { property: '--tn-orb-rim', path: 'assets/ui/hud_moon/orb_rim.png', width: 64, height: 64 },
  { property: '--tn-slot-rim', path: 'assets/ui/hud_moon/slot_rim.png', width: 48, height: 48 },
  { property: '--tn-panel-rim', path: 'assets/ui/hud_moon/panel_rim.png', width: 96, height: 96 },
] as const;

export class DemoUI {
  private state: GameState | undefined;
  private inCombat = false;
  private panelKind: PanelId | NPCRole | 'menu' | 'pause' | 'ending' | 'pve-ending' | 'chapter-ending' | 'marsh-ending' | 'inn' | undefined;
  private companionConfirmation: 'hire' | 'dismiss' | undefined;
  private toastTimeout: number | undefined;
  private lastFocused: HTMLElement | null = null;
  private pendingSave: { raw: string; state: GameState } | undefined;
  private importSequence = 0;
  private hudPortraitKey = '';
  private skillArtSignature = '';
  private bagFilter: BagFilter = 'all';
  private selectedBagSlot = 0;
  private journalTab: 'active' | 'done' = 'active';
  private selectedQuest: QuestId | undefined;
  private trackedQuests: QuestId[] = [];
  private trackingChosen = false;
  private tradeConfirmation: { action: 'buy' | 'sell'; id: ItemId } | undefined;
  private kilnConfirmSlot: number | undefined;
  private kilnResult: string | undefined;
  private previousVitals: { hp: number; mp: number } | undefined;
  private combatStatus: CombatStatus = { attack: 0, dodge: 0, skills: [0, 0], boss: null };
  private readonly hud = new Map<string, HTMLElement>();

  constructor(private readonly root: HTMLElement, private readonly actions: DemoUIActions) {}

  get hasPanel(): boolean { return this.panelKind !== undefined; }

  mountTitle(hasSave: boolean, error?: string): void {
    this.importSequence += 1;
    this.pendingSave = undefined;
    this.panelKind = undefined;
    this.companionConfirmation = undefined;
    this.state = undefined;
    this.hud.clear();
    this.root.dataset.screen = 'title';
    this.root.dataset.bossArena = 'false';
    this.root.dataset.riftEncounter = 'false';
    const initial: CharacterAppearance = { name: 'Lữ khách', race: 'human', gender: 'female', hair: 'long', hairColor: '#493b36', skinColor: '#e7bd92' };
    this.root.innerHTML = titleScreen(hasSave, error, initial);
    const form = this.find<HTMLFormElement>('character-form');
    const read = (): CharacterAppearance => ({
      name: this.find<HTMLInputElement>('character-name').value.trim(),
      race: this.find<HTMLSelectElement>('race').value as CharacterAppearance['race'],
      gender: this.find<HTMLSelectElement>('gender').value as CharacterAppearance['gender'],
      hair: this.find<HTMLSelectElement>('hair').value as CharacterAppearance['hair'],
      hairColor: this.find<HTMLSelectElement>('hair-color').value,
      skinColor: this.find<HTMLSelectElement>('skin-color').value,
    });
    form.addEventListener('input', () => {
      const appearance = read();
      this.find('character-portrait').innerHTML = portrait(appearance);
      this.find('preview-name').textContent = appearance.name || 'Lữ khách';
      this.find('preview-detail').textContent = `${RACE_NAMES[appearance.race]} · Dân thường`;
    });
    void preloadB2Portraits().then(() => {
      if (form.isConnected && this.root.dataset.screen === 'title') form.dispatchEvent(new Event('input'));
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const appearance = read();
      if (!appearance.name) { this.find<HTMLInputElement>('character-name').focus(); return; }
      this.actions.create(appearance);
    });
    this.root.querySelector('#continue-button')?.addEventListener('click', () => this.actions.continue());
    this.root.querySelector('.title-story')?.insertAdjacentHTML('beforeend', '<div class="title-utilities"><button id="title-settings-button" class="demo-button small" type="button">Cài đặt</button><button id="title-save-data-button" class="demo-button small" type="button">Bản lưu & sao lưu</button></div>');
    this.root.insertAdjacentHTML('beforeend', '<div id="panel-overlay" class="panel-overlay" hidden></div>');
    this.find('title-settings-button').addEventListener('click', () => this.showSettings());
    this.find('title-save-data-button').addEventListener('click', () => this.showSaveData());
    this.bindOverlay();
  }

  mountGame(state: GameState): HTMLElement {
    this.importSequence += 1;
    this.pendingSave = undefined;
    this.state = state;
    this.panelKind = undefined;
    this.companionConfirmation = undefined;
    this.hud.clear();
    this.root.dataset.screen = 'game';
    this.root.dataset.hudTheme = 'moon';
    this.skillArtSignature = '';
    this.hudPortraitKey = '';
    this.combatStatus = { attack: 0, dodge: 0, skills: [0, 0], boss: null };
    this.bagFilter = 'all'; this.selectedBagSlot = 0;
    this.journalTab = 'active'; this.selectedQuest = undefined;
    this.trackedQuests = []; this.trackingChosen = false;
    this.tradeConfirmation = undefined; this.previousVitals = undefined;
    this.root.dataset.bossArena = 'false';
    this.root.dataset.riftEncounter = 'false';
    this.root.innerHTML = gameShell(state);
    this.root.querySelector('.player-hud')?.insertAdjacentHTML('beforeend', '<div id="hud-companion" class="companion-hud" hidden role="status" aria-label="Tình trạng đồng hành"><img src="assets/future/pve_v02/native/companion-portrait.png" alt="" width="32" height="32" aria-hidden="true"><div class="companion-hud-copy"><strong>Hộ vệ</strong><span id="hud-companion-command"></span></div><b id="hud-companion-hp"></b><div class="companion-hud-track" aria-hidden="true"><span id="hud-companion-hp-fill"></span></div></div>');
    const actions = this.root.querySelector<HTMLElement>('.action-bar')!;
    actions.classList.add('moon-action-bar');
    const vitals = this.root.querySelector<HTMLElement>('.hud-vitals')!;
    for (const [index, row] of Array.from(vitals.querySelectorAll<HTMLElement>('.vital-row')).entries()) {
      const id = index === 0 ? 'hp' : 'mp';
      row.classList.add('vital-orb'); row.id = `hud-${id}-orb`;
      row.setAttribute('role', 'meter'); row.setAttribute('aria-label', id.toUpperCase());
      row.setAttribute('aria-valuemin', '0');
      row.insertAdjacentHTML('beforeend', `<small id="hud-${id}-percent"></small>`);
      if (index === 0) actions.prepend(row); else actions.append(row);
    }
    const xpLine = vitals.querySelector<HTMLElement>('.xp-line')!;
    xpLine.insertAdjacentHTML('afterbegin', '<progress id="hud-xp-progress" aria-label="Kinh nghiệm đến cấp tiếp theo" value="0" max="1"></progress>');
    actions.append(xpLine); vitals.remove();
    actions.insertAdjacentHTML('afterend', '<details class="hud-tracker" open><summary>Nhiệm vụ đang theo dõi</summary><div id="hud-quest-tracker"></div><button id="hud-journal-button" class="demo-button small" type="button">Nhật ký <kbd>J</kbd></button></details>');
    const identity = this.root.querySelector<HTMLElement>('.player-hud')!;
    const tracker = this.root.querySelector<HTMLElement>('.hud-tracker')!;
    const leftColumn = document.createElement('div'); leftColumn.className = 'hud-left-column';
    this.root.querySelector('.game-stage')!.append(leftColumn);
    leftColumn.append(identity, tracker);
    // Keep the existing version/progress badge with identity, leaving the
    // northern landmark lane clear without hiding its real chapter status.
    identity.append(this.find('free-explore'));
    const zoneHeading = this.root.querySelector<HTMLElement>('.zone-heading')!;
    zoneHeading.id = 'hud-zone-heading';
    zoneHeading.insertAdjacentHTML('beforeend', '<button id="hud-map-button" class="demo-button small" type="button" aria-label="Mở bản đồ vùng hiện tại">Bản đồ <kbd>M</kbd></button>');
    for (const id of ['hud-journal-button', 'hud-map-button']) this.find(id).addEventListener('click', () => {
      if (this.state) this.showPanel(id === 'hud-map-button' ? 'map' : 'quests', this.state);
    });
    // One flow area lets narrow exploration feedback share the space above
    // the actions instead of independently covering the centre of the world.
    const notices = document.createElement('div');
    notices.id = 'world-notices'; notices.className = 'world-notices';
    const footer = document.createElement('div'); footer.className = 'world-footer';
    this.root.querySelector('.game-stage')!.append(footer);
    footer.append(notices, this.root.querySelector('.action-bar')!);
    for (const selector of ['.zone-heading', '#demo-toast', '#interaction-prompt', '#quest-guide']) {
      notices.append(this.root.querySelector(selector)!);
    }
    this.root.querySelector('.game-stage')?.insertAdjacentHTML('beforeend', '<div id="boss-hud" class="boss-hud" hidden role="status" aria-label="Tình trạng Boss"><div class="boss-hud-heading"><strong id="boss-name"></strong><span id="boss-phase"></span></div><div class="boss-hp-track"><span id="boss-hp-fill"></span></div><div class="boss-hud-detail"><span id="boss-hp-value"></span><strong id="boss-warning"></strong></div></div>');
    this.root.querySelectorAll<HTMLElement>('.skill-key').forEach((node, index) => {
      const id = ['attack', 'dodge', 'skill-one', 'skill-two'][index];
      node.dataset.skill = id;
      node.tabIndex = 0; node.setAttribute('role', 'group');
      node.insertAdjacentHTML('beforeend', '<span class="slot-cooldown-mask" aria-hidden="true"></span>');
      node.insertAdjacentHTML('afterbegin', `<span id="skill-art-${id}" class="skill-art" aria-hidden="true" hidden></span>`);
      node.insertAdjacentHTML('beforeend', `<small id="cooldown-${id}" class="skill-cooldown" aria-live="off">Sẵn sàng</small>`);
    });
    for (const id of ['hp', 'mp']) {
      this.find(`${id}-potion-button`).append(this.find(`${id}-potion-count`));
      this.find(`${id}-potion-button`).insertAdjacentHTML('beforeend', '<span class="slot-cooldown-mask" aria-hidden="true"></span>');
      this.find(`${id}-potion-button`).insertAdjacentHTML('afterbegin', `<span id="skill-art-${id}-potion" class="skill-art" aria-hidden="true" hidden></span>`);
    }
    this.root.querySelectorAll<HTMLElement>('[id^="hud-"], [id^="cooldown-"], [id^="skill-art-"], [id^="boss-"], [id^="quest-guide"], #quest-tracker, #journey-steps, #skill-one, #skill-two, #hp-potion-count, #mp-potion-count, #potion-cooldown, #buff-status, #free-explore').forEach((node) => this.hud.set(node.id, node));
    this.find('game-menu-button').addEventListener('click', () => { if (this.panelKind === 'menu') this.closePanel(); else this.open('menu'); });
    this.find('hp-potion-button').addEventListener('click', () => this.result(this.actions.usePotion('hp-potion')));
    this.find('mp-potion-button').addEventListener('click', () => this.result(this.actions.usePotion('mp-potion')));
    this.bindOverlay();
    this.loadHudArt();
    this.render(state, false);
    void preloadB2Portraits().then(() => {
      if (this.state === state && this.root.dataset.screen === 'game') {
        this.hudPortraitKey = ''; this.render(state, this.inCombat);
      }
    });
    this.setCombatStatus({ attack: 0, dodge: 0, skills: [0, 0], boss: null });
    return this.find('game');
  }

  private loadHudArt(): void {
    const game = this.root.querySelector('#game');
    delete this.root.dataset.orbArt;
    for (const art of HUD_ART) {
      this.root.style.removeProperty(art.property);
      // CSS custom-property URLs can otherwise resolve relative to Vite's
      // generated stylesheet under /assets instead of the document.
      const url = new URL(art.path, document.baseURI).href;
      const image = new Image();
      image.onload = () => {
        if (game !== this.root.querySelector('#game') || image.naturalWidth !== art.width || image.naturalHeight !== art.height) return;
        this.root.style.setProperty(art.property, `url("${url}")`);
        if (art.property === '--tn-orb-rim') this.root.dataset.orbArt = 'ready';
      };
      image.src = url;
    }
  }

  private bindOverlay(): void {
    this.find('panel-overlay').addEventListener('click', (event) => { if (event.target === event.currentTarget) this.closePanel(); });
    this.find('panel-overlay').addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      const focusable = this.find('panel-overlay').querySelectorAll<HTMLElement>('button:not(:disabled), a, input, select, [tabindex="0"]');
      const first = focusable[0]; const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    });
  }

  render(state: GameState, inCombat: boolean): void {
    this.state = state;
    this.inCombat = inCombat;
    if (this.root.dataset.screen !== 'game') return;
    const portraitKey = JSON.stringify([state.character, state.classId, state.equipped]);
    if (portraitKey !== this.hudPortraitKey) {
      const avatar = this.root.querySelector('#hud-avatar');
      if (avatar) avatar.innerHTML = portrait(state.character, 'hud-portrait', state);
      this.hudPortraitKey = portraitKey;
    }
    this.setText('hud-name', state.character.name);
    this.setText('hud-class', CLASS_NAMES[state.classId]);
    this.setText('hud-level', String(state.level));
    const maxLevel = state.level >= BALANCE.maxLevel;
    this.setText('hud-xp', maxLevel ? 'Cấp tối đa' : `${state.xp} / ${xpToNext(state.level)} XP`);
    const xpProgress = this.hud.get('hud-xp-progress') as HTMLProgressElement;
    if (xpProgress.max !== (maxLevel ? 1 : xpToNext(state.level))) xpProgress.max = maxLevel ? 1 : xpToNext(state.level);
    if (xpProgress.value !== (maxLevel ? 1 : state.xp)) xpProgress.value = maxLevel ? 1 : state.xp;
    for (const id of ['hp', 'mp'] as const) {
      const maximum = id === 'hp' ? maxHp(state) : maxMp(state);
      const orb = this.hud.get(`hud-${id}-orb`)!;
      this.setText(`hud-${id}-percent`, `${Math.ceil(percent(state[id], maximum))}%`);
      orb.setAttribute('aria-valuemax', String(maximum));
      orb.setAttribute('aria-valuenow', String(Math.ceil(state[id])));
      orb.setAttribute('aria-valuetext', `${Math.ceil(state[id])} / ${maximum} ${id.toUpperCase()}`);
      orb.dataset.empty = String(state[id] <= 0);
      orb.dataset.low = String(state[id] > 0 && percent(state[id], maximum) <= 25);
      const before = this.previousVitals?.[id];
      orb.dataset.change = before === undefined || before === state[id] ? '' : state[id] < before ? 'loss' : 'gain';
    }
    this.previousVitals = { hp: state.hp, mp: state.mp };
    this.setText('hud-hp', `${Math.ceil(state.hp)} / ${maxHp(state)}`);
    this.setText('hud-mp', `${Math.ceil(state.mp)} / ${maxMp(state)}`);
    this.setStyle('hud-hp-bar', 'height', `${Math.max(0, Math.min(100, state.hp / maxHp(state) * 100))}%`);
    this.setStyle('hud-mp-bar', 'height', `${Math.max(0, Math.min(100, state.mp / maxMp(state) * 100))}%`);
    this.setText('hud-copper', String(state.coins.copper)); this.setText('hud-silver', String(state.coins.silver)); this.setText('hud-gold', String(state.coins.gold));
    this.setText('hud-zone', getZone(state.world.zone).name);
    this.setText('hud-zone-subtitle', getZone(state.world.zone).subtitle);
    const night = this.isNight(state);
    this.setText('hud-clock', `${night ? '☾ Đêm' : '☀ Ngày'} · Ngày ${Math.floor(state.world.elapsedSeconds / BALANCE.daySeconds) + 1}`);
    this.setText('hud-combat', inCombat ? 'ĐANG GIAO TRANH' : state.world.zone === 'town' ? 'KHU VỰC AN TOÀN' : 'ĐANG KHÁM PHÁ');
    this.hud.get('hud-combat')!.dataset.combat = String(inCombat);
    this.setText('skill-one', state.classId === 'swordsman' ? 'Chém xoáy' : state.classId === 'mage' ? 'Tam nguyệt tiễn' : state.classId === 'archer' ? 'Xuyên nguyệt' : state.classId === 'cleric' ? 'Hồi quang' : 'Học Class');
    this.setText('skill-two', state.classId === 'swordsman' ? 'Trảm nguyệt' : state.classId === 'mage' ? 'Nguyệt bùng nổ' : state.classId === 'archer' ? 'Thoái tiễn' : state.classId === 'cleric' ? 'Nguyệt phán' : 'Học Class');
    const skillIds = state.classId === 'swordsman' ? ['sword-spin', 'sword-cleave']
      : state.classId === 'mage' ? ['mage-bolts', 'mage-nova']
        : state.classId === 'archer' ? ['archer-pierce', 'archer-retreat']
          : state.classId === 'cleric' ? ['cleric-heal', 'cleric-judgment'] : [];
    const skillArt = ([['attack', state.classId === 'civilian' ? undefined : 'attack'], ['dodge', 'dodge'], ['skill-one', skillIds[0]],
      ['skill-two', skillIds[1]], ['hp-potion', 'hp-potion'], ['mp-potion', 'mp-potion']] as const).map(([slot, id]) => [slot, id ? skillIcon(this.actions, id) : ''] as const);
    // The slot writes below depend only on these six strings; the nodes change
    // only in mountGame, which resets the signature.
    const skillArtSignature = skillArt.map(([, html]) => html).join('\u0000');
    if (skillArtSignature !== this.skillArtSignature) {
      for (const [slot, html] of skillArt) {
        this.setHTML(`skill-art-${slot}`, html);
        const node = this.hud.get(`skill-art-${slot}`)!;
        node.hidden = !html;
        node.parentElement!.classList.toggle('has-skill-art', Boolean(html));
      }
      this.skillArtSignature = skillArtSignature;
    }
    this.setText('hp-potion-count', `×${quantity(state, 'hp-potion')}`); this.setText('mp-potion-count', `×${quantity(state, 'mp-potion')}`);
    this.setText('potion-cooldown', state.potionCooldown > 0 ? `Thuốc hồi sau ${Math.ceil(state.potionCooldown)}s` : '');
    this.setText('buff-status', state.buff && state.buff.remaining > 0 ? `${BUFFS[state.buff.id].name} · ${BUFFS[state.buff.id].summary} · ${Math.ceil(state.buff.remaining)}s` : '');
    this.setHTML('quest-tracker', questTracker(state));
    this.setHTML('hud-quest-tracker', hudTracker(state, this.trackingChosen, this.trackedQuests));
    this.updateActionAvailability();
    this.setHTML('journey-steps', journeySteps(state));
    this.setText('free-explore', state.quests.leech === 'done' ? '✧ Đầm Nguyệt Lắng hoàn tất · v0.4'
      : state.quests.kiln !== 'locked' ? '✧ Đầm Nguyệt Lắng · v0.4'
      : state.quests.weaver === 'done' ? '✧ Dư âm Tàn Nguyệt hoàn tất · v0.3'
      : state.quests.weaver === 'ready' ? '✧ Kẻ Dệt Sương · chờ báo Trưởng làng'
      : state.quests.weaver === 'active' ? '✧ Tháp Vọng Nguyệt · v0.3'
      : state.quests.beacons === 'done' ? '✧ Tro Sương · chờ nhận Kẻ Dệt Sương'
      : state.quests.beacons !== 'locked' ? '✧ Khép những khe trăng · v0.3'
      : state.quests.marks !== 'locked' || state.quests.echoes === 'done' ? '✧ Khảo cứu Tro Sương · v0.3'
      : state.quests.echoes !== 'locked' ? '✧ Dư âm Tàn Nguyệt · mở đầu'
        : state.quests.eclipse === 'done' ? '✧ PvE v0.2 hoàn tất' : '✧ Tuyến v0.1 hoàn tất');
    this.hud.get('free-explore')!.hidden = !state.progress.demoCompleted;
    const ally = state.companion;
    this.hud.get('hud-companion')!.hidden = !ally;
    if (ally) {
      this.setText('hud-companion-command', COMPANION_COMMANDS.find(command => command.id === ally.command)?.name ?? '');
      this.setText('hud-companion-hp', `${Math.ceil(ally.hp)} / ${RUNTIME_BALANCE.companion.maxHp} HP`);
      this.setStyle('hud-companion-hp-fill', 'width', `${Math.max(0, Math.min(100, ally.hp / RUNTIME_BALANCE.companion.maxHp * 100))}%`);
    }
  }

  toast(message: string, tone: Tone = 'info'): void {
    const node = this.root.querySelector<HTMLElement>('#demo-toast');
    if (!node) return;
    if (this.toastTimeout !== undefined) window.clearTimeout(this.toastTimeout);
    node.textContent = message; node.dataset.tone = tone; node.hidden = false;
    const feedback = node.closest<HTMLElement>('.panel-feedback');
    if (feedback) feedback.hidden = false;
    this.toastTimeout = window.setTimeout(() => {
      node.hidden = true;
      const currentFeedback = node.closest<HTMLElement>('.panel-feedback');
      if (currentFeedback) currentFeedback.hidden = true;
    }, tone === 'danger' ? 6500 : 4000);
  }

  /** Keep the same live status node and its expiry across panel redraws. In a
   * dialog it occupies its own row, so feedback never covers an action or text. */
  private returnToastToRoot(): void {
    const toast = this.root.querySelector<HTMLElement>('#demo-toast');
    if (!toast?.closest('#panel-overlay')) return;
    const notices = this.root.querySelector('#world-notices');
    if (notices) notices.insertBefore(toast, notices.querySelector('#interaction-prompt'));
    else this.root.append(toast);
  }

  private dockToastInPanel(): void {
    const toast = this.root.querySelector<HTMLElement>('#demo-toast');
    const feedback = this.root.querySelector<HTMLElement>('.panel-feedback');
    if (!toast || !feedback) return;
    feedback.append(toast); feedback.hidden = toast.hidden;
  }

  setInteraction(text: string, progress?: number): void {
    const prompt = this.root.querySelector<HTMLElement>('#interaction-prompt');
    if (!prompt) return;
    prompt.hidden = !text;
    this.find('interaction-text').textContent = text;
    this.find('interaction-progress').hidden = progress === undefined;
    this.find('interaction-fill').style.width = `${Math.min(1, Math.max(0, progress ?? 0)) * 100}%`;
  }

  setCombatStatus(status: CombatStatus): void {
    if (this.root.dataset.screen !== 'game') return;
    this.combatStatus = status;
    this.updateActionAvailability();
    const boss = status.boss;
    this.root.dataset.bossArena = String(Boolean(boss && boss.hp > 0 && boss.inArena));
    this.root.dataset.riftEncounter = String(Boolean(status.riftEncounter));
    const node = this.hud.get('boss-hud');
    if (!node) return;
    node.hidden = !boss || boss.hp <= 0;
    if (!boss) return;
    node.dataset.warning = String(boss.warning);
    node.dataset.phase = String(boss.phase);
    this.setText('boss-name', boss.name);
    this.setText('boss-phase', boss.singlePhase ? 'Một giai đoạn' : `Giai đoạn ${boss.phase}`);
    this.setText('boss-hp-value', `${Math.ceil(Math.max(0, boss.hp))} / ${boss.maxHp} HP`);
    this.setText('boss-warning', boss.cue ?? (boss.warning ? 'NÉ VÙNG CẢNH BÁO!' : ''));
    this.setStyle('boss-hp-fill', 'width', `${Math.max(0, Math.min(100, boss.hp / boss.maxHp * 100))}%`);
  }

  setQuestGuidance(status: QuestGuidanceStatus | null): void {
    const node = this.hud.get('quest-guide');
    if (!node) return;
    node.hidden = !status;
    if (!status) return;
    node.dataset.target = status.id;
    node.dataset.near = String(status.near);
    this.setText('quest-guide-objective', status.objective);
    this.setText('quest-guide-label', status.label);
    this.setText('quest-guide-action', `${status.near ? '' : status.reachable ? 'Theo mũi tên vàng · ' : 'Chưa tìm được đường · '}${status.action}`);
  }

  openNPC(role: NPCRole, state: GameState): void {
    this.state = state;
    this.open(role);
  }

  showInn(state: GameState): void { this.state = state; this.companionConfirmation = undefined; this.open('inn'); }

  showPanel(panel: PanelId, state: GameState): void {
    this.state = state;
    this.open(panel);
  }

  showPause(state: GameState): void { this.state = state; this.open('pause'); }

  showEnding(state: GameState): void { this.state = state; this.open('ending'); }

  showPveEnding(state: GameState): void {
    if (state.quests.eclipse !== 'done') return;
    if (this.toastTimeout !== undefined) {
      window.clearTimeout(this.toastTimeout);
      this.toastTimeout = undefined;
    }
    const toast = this.root.querySelector<HTMLElement>('#demo-toast');
    if (toast) { toast.hidden = true; toast.textContent = ''; }
    this.state = state;
    this.open('pve-ending');
  }

  showChapterEnding(state: GameState): void {
    if (state.quests.weaver !== 'done') return;
    if (this.toastTimeout !== undefined) {
      window.clearTimeout(this.toastTimeout);
      this.toastTimeout = undefined;
    }
    const toast = this.root.querySelector<HTMLElement>('#demo-toast');
    if (toast) { toast.hidden = true; toast.textContent = ''; }
    this.state = state;
    this.open('chapter-ending');
  }

  showMarshEnding(state: GameState): void {
    if (state.quests.leech !== 'done') return;
    if (this.toastTimeout !== undefined) {
      window.clearTimeout(this.toastTimeout);
      this.toastTimeout = undefined;
    }
    const toast = this.root.querySelector<HTMLElement>('#demo-toast');
    if (toast) { toast.hidden = true; toast.textContent = ''; }
    this.state = state;
    this.open('marsh-ending');
  }

  showSettings(): void { this.open('settings'); }

  showSaveData(): void { this.pendingSave = undefined; this.open('save-data'); }

  closePanel(): void {
    this.returnToastToRoot();
    const overlay = this.root.querySelector<HTMLElement>('#panel-overlay');
    if (overlay) { overlay.hidden = true; overlay.replaceChildren(); }
    this.panelKind = undefined;
    this.companionConfirmation = undefined;
    this.tradeConfirmation = undefined;
    this.root.querySelector('#game-menu-button')?.setAttribute('aria-expanded', 'false');
    this.pendingSave = undefined;
    this.importSequence += 1;
    if (this.root.dataset.screen === 'game') this.actions.resume();
    if (this.lastFocused?.isConnected && this.lastFocused !== document.body) this.lastFocused.focus({ preventScroll: true });
    else this.root.querySelector<HTMLElement>('#game')?.focus({ preventScroll: true });
  }

  private open(panel: NonNullable<DemoUI['panelKind']>): void {
    if ((!this.state && panel !== 'settings' && panel !== 'save-data') || !this.root.querySelector('#panel-overlay')) return;
    if (panel === 'settings' || panel === 'save-data') {
      this.importSequence += 1;
      this.pendingSave = undefined;
    }
    if (!this.panelKind) this.lastFocused = document.activeElement as HTMLElement | null;
    if (panel !== this.panelKind) { this.companionConfirmation = undefined; this.tradeConfirmation = undefined; this.kilnConfirmSlot = undefined; this.kilnResult = undefined; }
    if (this.root.dataset.screen === 'game') this.actions.pause();
    this.panelKind = panel;
    this.root.querySelector('#game-menu-button')?.setAttribute('aria-expanded', String(panel === 'menu'));
    this.drawPanel();
    this.find('panel-overlay').hidden = false;
    this.find('panel-close').focus({ preventScroll: true });
  }

  private drawPanel(): void {
    const state = this.state;
    const kind = this.panelKind;
    if (!kind || (!state && kind !== 'settings' && kind !== 'save-data')) return;
    if (kind === 'settings' || kind === 'save-data') {
      this.drawUtilityPanel(kind);
      return;
    }
    if (!state) return;
    let title: string; let eyebrow = 'TÀN NGUYỆT · NHẬT KÝ'; let body: string;
    if (kind === 'menu') {
      title = 'Menu trò chơi'; eyebrow = 'TÀN NGUYỆT';
      body = menuBody(Boolean(document.fullscreenElement));
    }
    else if (kind === 'inn') { title = 'Quán trọ · Hộ vệ'; eyebrow = 'TRO TÀN · CHUẨN BỊ CHUYẾN ĐI'; body = companionPanel(this.templateContext(), state, this.companionConfirmation, true) + stashPanel(this.templateContext(), state); }
    else if (kind === 'companion') { title = 'Đồng hành'; eyebrow = 'HỘ VỆ · CÙNG BẠN LÊN ĐƯỜNG'; body = companionPanel(this.templateContext(), state, this.companionConfirmation); }
    else if (kind === 'character') { title = 'Nhân vật'; body = characterSheet(this.templateContext(), state); }
    else if (kind === 'skills') { title = 'Kỹ năng Class'; body = skillsPanel(this.templateContext(), state); }
    else if (kind === 'inventory') { title = 'Hành trang'; body = this.inventory(state); }
    else if (kind === 'quests') { title = 'Những lời hứa'; body = this.journal(state); }
    else if (kind === 'craft') { title = 'Nghề & chế tạo'; body = craftPanel(this.templateContext(), state); }
    else if (kind === 'map') { title = 'Những miền đã đến'; body = mapPanel(this.templateContext(), state); }
    else if (kind === 'help') { title = 'Cẩm nang người phiêu lưu'; body = helpPanel(this.state); }
    else if (kind === 'pause') { title = 'Một khoảng lặng'; eyebrow = 'THẾ GIỚI ĐÃ TẠM DỪNG'; body = pauseBody(state); }
    else if (kind === 'ending') { title = 'Ánh trăng lại trở về'; eyebrow = 'BẠN ĐÃ HOÀN THÀNH CHUỖI NHIỆM VỤ'; body = demoEndingBody(state); }
    else if (kind === 'pve-ending') { title = 'Di tích trở về yên lặng'; eyebrow = 'HOÀN THÀNH NHÁNH PvE v0.2'; body = pveEnding(); }
    else if (kind === 'chapter-ending') { title = 'Dư âm lắng xuống'; eyebrow = 'HOÀN THÀNH CHƯƠNG DƯ ÂM TÀN NGUYỆT · v0.3'; body = chapterEnding(); }
    else if (kind === 'marsh-ending') { title = 'Đầm lặng dưới trăng'; eyebrow = 'HOÀN THÀNH CHƯƠNG ĐẦM NGUYỆT LẮNG · v0.4'; body = marshEnding(); }
    else if (kind === 'kiln-smith' || kind === 'changer' || kind === 'fisher') { title = NPC_NAMES[kind]; eyebrow = 'BẾN LAU · ĐẦM NGUYỆT LẮNG';
      body = npcPanel(this.templateContext(), kind, state, this.tradeConfirmation, { confirmSlot: this.kilnConfirmSlot, lastResult: this.kilnResult }); }
    else { title = NPC_NAMES[kind]; eyebrow = kind === 'researcher'
      ? `${this.isNight(state) ? 'ĐÊM · ĐÈN TRẠI VẪN SÁNG' : 'NGÀY · TRẠI KHẢO CỨU'} · TRO SƯƠNG`
      : `${this.isNight(state) ? 'ĐÊM · GẶP TẠI CHỖ NGHỈ' : 'NGÀY · TẠI NƠI LÀM VIỆC'} · TRO TÀN`; body = npcPanel(this.templateContext(), kind, state, this.tradeConfirmation, { confirmSlot: this.kilnConfirmSlot, lastResult: this.kilnResult }); }
    const overlay = this.find('panel-overlay');
    const previousScroll = overlay.querySelector<HTMLElement>('.panel-content')?.scrollTop ?? 0;
    this.returnToastToRoot();
    overlay.innerHTML = `<section class="game-panel ${kind === 'pause' ? 'compact-panel' : kind === 'menu' ? 'menu-panel' : ''}" role="dialog" aria-modal="true" aria-labelledby="panel-title"><header class="panel-header"><div><p class="demo-eyebrow">${escape(eyebrow)}</p><h2 id="panel-title">${escape(title)}</h2></div><button class="panel-close" id="panel-close" type="button" aria-label="Đóng và tiếp tục chơi">×</button></header><div class="panel-content">${body}</div><footer class="panel-footer"><span>Thế giới tạm dừng khi bạn mở bảng.</span><span><kbd>Esc</kbd> Đóng</span></footer></section>`;
    overlay.querySelector('.panel-footer')!.insertAdjacentHTML('beforebegin', '<div class="panel-feedback" hidden></div>');
    this.dockToastInPanel();
    overlay.querySelector<HTMLElement>('.panel-content')!.scrollTop = previousScroll;
    this.find('panel-close').addEventListener('click', () => this.closePanel());
    this.bindPresentationControls(overlay);
    overlay.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((button) => button.addEventListener('click', () => this.panelAction(button)));
    if (kind === 'menu') {
      overlay.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach(button => button.addEventListener('click', () => { if (this.state) this.showPanel(button.dataset.panel as PanelId, this.state); }));
      this.find('save-button').addEventListener('click', () => { this.result(this.actions.save()); this.closePanel(); });
      this.find('pause-button').addEventListener('click', () => { if (this.state) this.showPause(this.state); });
      this.bindFullscreen('menu-fullscreen-button');
    }
    if (kind === 'map') this.drawMap(state);
    if (kind === 'pause') {
      overlay.querySelector('.pause-body .quiet-note')?.insertAdjacentHTML('beforebegin', '<button class="demo-button" id="pause-settings-button" type="button">Cài đặt</button><button class="demo-button" id="pause-save-data-button" type="button">Bản lưu & sao lưu</button>');
      this.find('pause-settings-button').addEventListener('click', () => this.showSettings());
      this.find('pause-save-data-button').addEventListener('click', () => this.showSaveData());
    }
  }

  private panelAction(button: HTMLButtonElement): void {
    if (button.disabled) return;
    const action = button.dataset.action;
    const id = button.dataset.id;
    if (action?.startsWith('companion-')) {
      if (this.panelKind !== 'inn' && this.panelKind !== 'companion') return;
      if (action === 'companion-confirm-hire' && (this.panelKind !== 'inn' || this.companionConfirmation !== 'hire')) return;
      if (action === 'companion-confirm-dismiss' && this.companionConfirmation !== 'dismiss') return;
      if (action === 'companion-command' && !COMPANION_COMMANDS.some(command => command.id === id)) {
        this.result({ ok: false, message: 'Lệnh đồng hành không hợp lệ.' });
        return;
      }
    }
    if (action === 'buy' || action === 'sell') {
      if (!id || !(id in ITEMS) || this.panelKind !== 'merchant') return;
      this.tradeConfirmation = { action, id: id as ItemId };
      this.drawPanel(); this.root.querySelector<HTMLElement>('[data-confirm-trade]')?.focus(); return;
    }
    // Kiln: a step that can lower the level needs a second, explicit click.
    if (action === 'enhance' || action === 'enhance-confirm' || action === 'enhance-cancel') {
      if ((this.panelKind !== 'forge' && this.panelKind !== 'kiln-smith') || !this.state) return;
      const slotIndex = Number(id);
      if (action === 'enhance-cancel') { this.kilnConfirmSlot = undefined; this.redrawPreservingFocus(`[data-action="enhance"][data-id="${id}"]`); return; }
      const preview = previewEnhancement(this.state, slotIndex, { kilnOverride: this.panelKind === 'forge' && V04_KILN_PREVIEW });
      if (action === 'enhance' && preview.ok && preview.risksDowngrade) {
        this.kilnConfirmSlot = slotIndex; this.redrawPreservingFocus(`[data-action="enhance-confirm"][data-id="${id}"]`); return;
      }
      if (action === 'enhance-confirm' && this.kilnConfirmSlot !== slotIndex) return;
      this.kilnConfirmSlot = undefined;
      const result = this.actions.enhance(slotIndex);
      this.kilnResult = result.message; this.result(result);
      if (this.state && this.root.dataset.screen === 'game') this.render(this.state, this.inCombat);
      this.redrawPreservingFocus(`[data-action="enhance"][data-id="${id}"]`); return;
    }
    if (action === 'kiln-samples') {
      if (this.panelKind !== 'forge') return;
      const result = this.actions.kilnSamples();
      this.kilnResult = result.message; this.result(result);
      if (this.state && this.root.dataset.screen === 'game') this.render(this.state, this.inCombat);
      this.redrawPreservingFocus('[data-action="kiln-samples"]'); return;
    }
    if (action === 'exchange') {
      const exchange = EXCHANGES.find(entry => entry.id === id);
      if ((this.panelKind !== 'merchant' && this.panelKind !== 'changer') || !exchange) return;
      this.result(this.actions.exchange(exchange.from, exchange.to, 1));
      if (this.state && this.root.dataset.screen === 'game') this.render(this.state, this.inCombat);
      this.redrawPreservingFocus(`[data-action="exchange"][data-id="${id}"]`); return;
    }
    if (action === 'resume') { this.closePanel(); return; }
    if (action === 'pve-summary') {
      if (this.panelKind === 'quests' && this.state?.quests.eclipse === 'done') this.showPveEnding(this.state);
      return;
    }
    if (action === 'chapter-summary') {
      if (this.panelKind === 'quests' && this.state?.quests.weaver === 'done') this.showChapterEnding(this.state);
      return;
    }
    if (action === 'marsh-summary') {
      if (this.panelKind === 'quests' && this.state?.quests.leech === 'done') this.showMarshEnding(this.state);
      return;
    }
    // Saving changes storage, not this read-only summary. Keep the live button
    // and its keyboard focus in place on both success and failure.
    if (action === 'save' && (this.panelKind === 'pve-ending' || this.panelKind === 'chapter-ending' || this.panelKind === 'marsh-ending')) {
      const result = this.actions.save();
      const status = this.root.querySelector<HTMLElement>(this.panelKind === 'pve-ending' ? '.pve-ending-status' : '.chapter-ending-status');
      if (status) {
        status.textContent = result.message;
        status.dataset.tone = result.ok ? 'success' : 'danger';
        status.hidden = false;
      }
      return;
    }
    if (action === 'title') { this.actions.returnToTitle(); return; }
    if ((action === 'equip' || action === 'potion') && this.panelKind === 'inventory' && this.state) {
      const level = Number(button.dataset.level ?? 0);
      const index = this.state.inventory.findIndex(slot => slot.itemId === id && (action !== 'equip' || (slot.enhancement ?? 0) === level));
      if (index >= 0) this.selectedBagSlot = index;
    }
    if (action === 'companion-hire' || action === 'companion-dismiss' || action === 'companion-cancel') {
      this.companionConfirmation = action === 'companion-hire' ? 'hire' : action === 'companion-dismiss' ? 'dismiss' : undefined;
      this.drawPanel();
      const target = this.companionConfirmation ? `#companion-confirm-${this.companionConfirmation}` : '#companion-hire, #companion-dismiss';
      this.root.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
      return;
    }
    const callbacks: Record<string, () => ActionResult> = {
      save: () => this.actions.save(), travel: () => this.actions.travel(),
      equip: () => this.actions.equip(id as ItemId, Number(button.dataset.level ?? 0)), potion: () => this.actions.usePotion(id as ItemId),
      craft: () => this.actions.craft(id as RecipeId), recipe: () => this.actions.learnRecipe(id as RecipeId),
      class: () => this.actions.switchClass(id as ClassId), learnClass: () => this.actions.learnClass(id as ClassId),
      buy: () => this.actions.buy(id as ItemId), sell: () => this.actions.sell(id as ItemId), quest: () => this.actions.quest(id as QuestId),
      'companion-confirm-hire': () => this.actions.hireCompanion(),
      'companion-command': () => this.actions.companionCommand(id as CompanionCommand),
      'companion-confirm-dismiss': () => this.actions.dismissCompanion(),
      'stash-deposit': () => this.actions.stashDeposit(Number(id)), 'stash-withdraw': () => this.actions.stashWithdraw(Number(id)),
    };
    const callback = action ? callbacks[action] : undefined;
    if (!callback) return;
    if (action?.startsWith('companion-')) button.disabled = true;
    const previousPanel = this.panelKind;
    const result = callback();
    // The new summary already describes the granted reward. A duplicate
    // floating quest toast could cover its actions in a short window.
    const openedSummary = result.ok && action === 'quest' && (id === 'eclipse' && this.panelKind === 'pve-ending'
      || id === 'weaver' && this.panelKind === 'chapter-ending'
      || id === 'leech' && this.panelKind === 'marsh-ending') && this.panelKind !== previousPanel;
    if (!openedSummary) this.result(result);
    // A successful hand-in may already have opened and focused an ending.
    // Drawing that new panel twice would detach its focused close button.
    if (this.panelKind !== previousPanel) return;
    if (action === 'travel' && result.ok) { this.closePanel(); return; }
    if (action?.startsWith('companion-') && result.ok) { this.closePanel(); return; }
    if (this.state && this.root.dataset.screen === 'game') this.render(this.state, this.inCombat);
    if (this.panelKind) this.redrawPreservingFocus(`[data-action="${action}"][data-id="${id}"]`);
  }

  private drawUtilityPanel(kind: 'settings' | 'save-data'): void {
    const isGame = this.root.dataset.screen === 'game';
    const settings = this.actions.getSettings();
    const title = kind === 'settings' ? 'Cài đặt trải nghiệm' : 'Bản lưu & sao lưu';
    const body = kind === 'settings' ? `<div class="settings-list"><label class="setting-row volume-setting" for="settings-volume"><span><strong>Âm lượng</strong><small>Âm nền và phản hồi khi đánh, nhặt đồ, chế tạo.</small></span><span class="volume-control"><input id="settings-volume" type="range" min="0" max="100" step="1" value="${Math.round(settings.volume * 100)}"><output id="settings-volume-value" for="settings-volume">${Math.round(settings.volume * 100)}%</output></span></label><label class="setting-row" for="settings-muted"><span><strong>Tắt âm thanh</strong><small>Giữ mức âm lượng để có thể bật lại.</small></span><input id="settings-muted" type="checkbox" ${settings.muted ? 'checked' : ''}></label><label class="setting-row" for="settings-shake"><span><strong>Rung màn hình</strong><small>Phản hồi khi trúng đòn và xảy ra sự kiện.</small></span><input id="settings-shake" type="checkbox" ${settings.screenShake ? 'checked' : ''}></label><label class="setting-row" for="settings-damage"><span><strong>Hiện số sát thương</strong><small>Hiển thị lượng HP mất khi đòn đánh trúng.</small></span><input id="settings-damage" type="checkbox" ${settings.showDamageNumbers ? 'checked' : ''}></label><div class="setting-row"><span><strong>Toàn màn hình</strong><small>Có thể thoát bằng Esc theo điều khiển của trình duyệt.</small></span><button id="fullscreen-button" class="demo-button small" type="button">${document.fullscreenElement ? 'Thoát toàn màn hình' : 'Mở toàn màn hình'}</button></div></div><p class="panel-note utility-note">Cài đặt được giữ trên trình duyệt này và áp dụng ngay. Chúng không thay đổi nhân vật hoặc nhiệm vụ.</p>` : `<div class="save-transfer"><section class="save-transfer-section"><span class="demo-eyebrow">GIỮ MỘT BẢN RIÊNG</span><h3>Xuất bản lưu ra file</h3><p>Tải ô lưu đã ghi trên trình duyệt thành file JSON trên máy. Dùng file này để mang tiến độ sang trình duyệt hoặc địa chỉ local khác. Phiên chơi chưa lưu không nằm trong file xuất.</p><button id="export-save-button" class="demo-button" type="button">Tải bản lưu JSON <span>↓</span></button>${isGame ? '<p class="quiet-note">Bấm Lưu game trước nếu muốn xuất những tiến bộ mới nhất.</p>' : '<p class="quiet-note">Cần có một bản lưu trên trình duyệt này để xuất; bản lỗi cũng có thể tải để giữ một bản riêng.</p>'}</section><section class="save-transfer-section"><span class="demo-eyebrow">KHÔI PHỤC TỪ FILE LOCAL</span><h3>Nhập bản lưu</h3><p>Chọn file JSON để kiểm tra trước. Tiến độ chỉ được thay khi bạn bấm <strong>Khôi phục bản lưu này</strong> ở bước xác nhận.</p><label class="save-file-label" for="import-save-file">Chọn file bản lưu<input id="import-save-file" type="file" accept=".json,application/json"></label><p id="import-status" class="import-status" role="status" aria-live="polite">Chưa chọn file. Giới hạn 200 KB.</p><div id="import-preview" class="import-preview" hidden></div><button id="restore-save-button" class="demo-button primary" type="button" hidden disabled>Khôi phục bản lưu này <span>↑</span></button><p class="quiet-note">Bản lưu đang có sẽ được giữ thêm một bản dự phòng local trước khi thay thế. Xuất file riêng nếu muốn giữ lâu dài. Đừng xóa dữ liệu trình duyệt trước khi kiểm tra file đã tải.</p></section></div>`;
    const overlay = this.find('panel-overlay');
    this.returnToastToRoot();
    overlay.innerHTML = `<section class="game-panel utility-panel" role="dialog" aria-modal="true" aria-labelledby="panel-title"><header class="panel-header"><div><p class="demo-eyebrow">TÀN NGUYỆT · ${isGame ? 'THẾ GIỚI ĐÃ TẠM DỪNG' : 'CHUẨN BỊ HÀNH TRÌNH'}</p><h2 id="panel-title">${title}</h2></div><button class="panel-close" id="panel-close" type="button" aria-label="${isGame ? 'Đóng và tiếp tục chơi' : 'Đóng bảng'}">×</button></header><div class="panel-content">${body}</div><footer class="panel-footer"><span>${isGame ? 'Thế giới tạm dừng khi bạn mở bảng.' : kind === 'save-data' ? 'File được xử lý trực tiếp trên máy của bạn.' : 'Cài đặt được áp dụng và giữ trên trình duyệt này.'}</span><span><kbd>Esc</kbd> Đóng</span></footer></section>`;
    overlay.querySelector('.panel-footer')!.insertAdjacentHTML('beforebegin', '<div class="panel-feedback" hidden></div>');
    this.dockToastInPanel();
    this.find('panel-close').addEventListener('click', () => this.closePanel());
    if (kind === 'settings') this.bindSettings();
    else this.bindSaveTransfer();
  }

  private bindSettings(): void {
    this.find<HTMLInputElement>('settings-volume').addEventListener('input', (event) => {
      const input = event.currentTarget as HTMLInputElement;
      const value = Number(input.value);
      const result = this.actions.updateSettings({ volume: value / 100 });
      if (!result.ok) input.value = String(Math.round(this.actions.getSettings().volume * 100));
      this.find('settings-volume-value').textContent = `${input.value}%`;
      if (!result.ok) this.result(result);
    });
    const switches: [string, 'muted' | 'screenShake' | 'showDamageNumbers'][] = [
      ['settings-muted', 'muted'], ['settings-shake', 'screenShake'], ['settings-damage', 'showDamageNumbers'],
    ];
    for (const [id, key] of switches) {
      this.find<HTMLInputElement>(id).addEventListener('change', (event) => {
        const input = event.currentTarget as HTMLInputElement;
        const result = this.actions.updateSettings({ [key]: input.checked });
        if (!result.ok) input.checked = this.actions.getSettings()[key];
        this.result(result);
      });
    }
    this.bindFullscreen('fullscreen-button');
  }

  private bindFullscreen(id: string): void {
    this.find<HTMLButtonElement>(id).addEventListener('click', async (event) => {
      const button = event.currentTarget as HTMLButtonElement;
      button.disabled = true;
      try {
        this.result(await this.actions.fullscreen());
        if (button.isConnected) button.textContent = document.fullscreenElement ? 'Thoát toàn màn hình' : 'Mở toàn màn hình';
      } catch (error) {
        this.toast(`Không thể đổi chế độ toàn màn hình: ${error instanceof Error ? error.message : String(error)}`, 'danger');
      } finally { if (button.isConnected) button.disabled = false; }
    });
  }

  private bindSaveTransfer(): void {
    this.bindSaveBackups();
    this.find('export-save-button').addEventListener('click', () => this.result(this.actions.exportSave()));
    this.find<HTMLInputElement>('import-save-file').addEventListener('change', async (event) => {
      const file = (event.currentTarget as HTMLInputElement).files?.[0];
      const sequence = ++this.importSequence;
      this.pendingSave = undefined;
      const restore = this.find<HTMLButtonElement>('restore-save-button');
      restore.hidden = true; restore.disabled = true;
      this.find('import-preview').hidden = true;
      const status = this.find('import-status');
      status.dataset.tone = 'info';
      if (!file) { status.textContent = 'Chưa chọn file. Giới hạn 200 KB.'; return; }
      if (file.size > 200_000) { status.textContent = 'File quá lớn. Hãy chọn bản lưu JSON không vượt quá 200 KB.'; status.dataset.tone = 'danger'; return; }
      status.textContent = 'Đang kiểm tra file…';
      try {
        const raw = await file.text();
        if (sequence !== this.importSequence || this.panelKind !== 'save-data') return;
        this.previewSave(raw);
      } catch (error) {
        if (sequence !== this.importSequence || this.panelKind !== 'save-data') return;
        status.textContent = `Không đọc được file: ${error instanceof Error ? error.message : String(error)}`;
        status.dataset.tone = 'danger';
      }
    });
    this.find<HTMLButtonElement>('restore-save-button').addEventListener('click', (event) => {
      if (!this.pendingSave) return;
      const result = this.actions.importSave(this.pendingSave.raw);
      this.result(result);
      if (result.ok) {
        this.pendingSave = undefined;
        (event.currentTarget as HTMLButtonElement).disabled = true;
      }
    });
  }

  private saveProgress(state: GameState): string {
    if (state.chapter.secretFound) return 'Dữ liệu chương v0.3 · bí mật phụ đang phát triển';
    if (state.quests.weaver === 'done') return 'Dư âm Tàn Nguyệt v0.3 hoàn tất · 4/4 nhiệm vụ chương đã nộp';
    if (state.quests.weaver === 'ready') return 'Dư âm Tàn Nguyệt v0.3 · Kẻ Dệt Sương đã bị hạ; chờ nộp cho Trưởng làng tại thị trấn';
    if (state.quests.weaver === 'active') return 'Dư âm Tàn Nguyệt v0.3 · đang điều tra Tháp Vọng Nguyệt và Kẻ Dệt Sương';
    if (state.quests.marks !== 'locked') return `Khảo cứu v0.3 · dấu khắc ${state.chapter.marks.length}/3 · khe đã khép ${state.chapter.closedRifts.length}/2 · ${state.quests.beacons === 'done'
      ? 'đã báo An Nhiên; chờ nhận Kẻ Dệt Sương để vào tháp' : state.quests.beacons === 'ready' || state.quests.marks === 'ready'
        ? 'chờ nộp cho An Nhiên' : state.quests.marks === 'done' && state.quests.beacons === 'locked'
          ? 'chờ nhận nhiệm vụ khép khe' : 'đang thực hiện'}`;
    if (state.quests.echoes !== 'locked') return `PvE v0.2 hoàn tất · Mở đầu v0.3 ${state.quests.echoes === 'done'
      ? 'đã nộp cho An Nhiên' : state.quests.echoes === 'ready' ? 'chờ nộp cho An Nhiên' : 'đang tìm An Nhiên tại Tro Sương'}`;
    if (state.quests.eclipse === 'done') return 'PvE v0.2 hoàn tất';
    if (!state.progress.demoCompleted) return 'Tuyến v0.1 đang thực hiện';
    const active = (['trail', 'eclipse'] as const).find(id => state.quests[id] === 'active' || state.quests[id] === 'ready');
    const pve = active ? state.quests[active] === 'ready' ? 'chờ nộp nhiệm vụ' : 'đang thực hiện'
      : state.quests.trail === 'done' ? 'chờ nhận nhiệm vụ cuối' : 'chưa bắt đầu';
    return `Tuyến v0.1 hoàn tất · PvE v0.2 ${pve}`;
  }

  private previewSave(raw: string): void {
    this.pendingSave = undefined;
    const restore = this.find<HTMLButtonElement>('restore-save-button');
    restore.hidden = true; restore.disabled = true;
    const preview = this.find('import-preview');
    preview.hidden = true;
    const status = this.find('import-status');
    const loaded = parseSave(raw);
    if (!loaded.state) { status.textContent = loaded.error ?? 'Dữ liệu không phải bản lưu hợp lệ.'; status.dataset.tone = 'danger'; return; }
    const state = loaded.state;
    const unavailable = runtimeAvailabilityError(state);
    if (!unavailable) this.pendingSave = { raw, state };
    status.textContent = unavailable ?? 'Bản lưu hợp lệ. Kiểm tra nhân vật bên dưới trước khi khôi phục.';
    status.dataset.tone = unavailable ? 'info' : 'success';
    preview.innerHTML = `<div class="save-preview-identity">${portrait(state.character, '', state)}<div><strong>${escape(state.character.name)}</strong><span>${escape(RACE_NAMES[state.character.race])} · ${escape(CLASS_NAMES[state.classId])}</span></div></div><dl><div><dt>Cấp nhân vật</dt><dd>${state.level}</dd></div><div><dt>Địa điểm</dt><dd>${escape(ZONE_NAMES[state.world.zone])}</dd></div><div><dt>Tiến trình</dt><dd>${escape(this.saveProgress(state))}</dd></div></dl><p>${unavailable ? 'Bản xem trước chỉ đọc. Phần tiến độ này chưa mở trong bản chơi hiện tại.' : 'Khôi phục sẽ thay ô lưu hiện tại và bắt đầu phiên chơi từ nhân vật này.'}</p>`;
    preview.hidden = false; restore.hidden = Boolean(unavailable); restore.disabled = Boolean(unavailable);
  }

  private bindSaveBackups(): void {
    const backups = this.actions.listSaveBackups();
    const cards = backups.map((backup, index) => {
      const loaded = parseSave(backup.raw);
      const character = loaded.state;
      return `<article class="save-backup-card" data-backup-index="${index}"><div><h4>${character ? escape(character.character.name) : 'Dữ liệu cần kiểm tra'}</h4><p>${character ? `${escape(CLASS_NAMES[character.classId])} · Cấp ${character.level} · ${escape(ZONE_NAMES[character.world.zone])}` : escape(loaded.error ?? 'Bản lưu chưa hợp lệ; vẫn có thể tải bản sao.')}</p><span>Bản dự phòng ${index + 1}</span></div><div class="save-backup-actions">${character ? `<button class="demo-button small" type="button" data-backup-preview="${index}">Xem trước</button>` : ''}<button class="demo-button small" type="button" data-backup-export="${index}">Tải bản sao <span>↓</span></button></div></article>`;
    }).join('');
    this.root.querySelector('.save-transfer')?.insertAdjacentHTML('beforeend', `<section class="save-transfer-section" id="save-backups"><span class="demo-eyebrow">CÁC MỐC ĐÃ GIỮ TRÊN TRÌNH DUYỆT</span><h3>Bản lưu dự phòng</h3><p>Ô lưu trước đó được giữ tại đây khi khôi phục hoặc khi lần đầu lưu bằng định dạng mới. Xem trước rồi xác nhận để quay lại nhân vật cũ, hoặc tải từng bản thành file riêng. Các bản này được giữ nguyên khi khôi phục.</p><div class="save-backup-list">${cards || '<p class="quiet-note">Chưa có bản dự phòng. Game sẽ giữ bản cũ khi khôi phục thay ô lưu hoặc lần đầu lưu sang định dạng mới.</p>'}</div></section>`);
    this.root.querySelectorAll<HTMLButtonElement>('[data-backup-preview]').forEach(button => button.addEventListener('click', () => {
      const backup = backups[Number(button.dataset.backupPreview)];
      if (!backup) return;
      this.importSequence += 1;
      this.previewSave(backup.raw);
      this.find('import-preview').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }));
    this.root.querySelectorAll<HTMLButtonElement>('[data-backup-export]').forEach(button => button.addEventListener('click', () => {
      const backup = backups[Number(button.dataset.backupExport)];
      if (backup) this.result(this.actions.exportBackup(backup.key));
    }));
  }

  private templateContext(): TemplateContext { return { actions: this.actions, inCombat: this.inCombat, kilnPreview: V04_KILN_PREVIEW }; }

  private inventory(state: GameState): string {
    const view = inventoryPanel(this.templateContext(), state, this.bagFilter, this.selectedBagSlot);
    this.selectedBagSlot = view.selectedBagSlot;
    return view.html;
  }

  private tracked(state: GameState): QuestId[] {
    return trackedQuestIds(state, this.trackingChosen, this.trackedQuests);
  }

  private journal(state: GameState): string {
    const view = journalPanel(state, this.journalTab, this.selectedQuest, this.trackingChosen, this.trackedQuests);
    this.selectedQuest = view.selectedQuest;
    return view.html;
  }

  private redrawPreservingFocus(selector: string): void {
    this.drawPanel();
    const target = this.root.querySelector<HTMLElement>(selector);
    (target && !(target instanceof HTMLButtonElement && target.disabled) ? target
      : this.root.querySelector<HTMLElement>('#panel-close'))?.focus({ preventScroll: true });
  }

  private bindPresentationControls(overlay: HTMLElement): void {
    overlay.querySelectorAll<HTMLButtonElement>('[data-bag-filter]').forEach(button => button.addEventListener('click', () => {
      this.bagFilter = button.dataset.bagFilter as BagFilter;
      this.redrawPreservingFocus(`[data-bag-filter="${this.bagFilter}"]`);
    }));
    overlay.querySelectorAll<HTMLButtonElement>('[data-inventory-item]').forEach(button => {
      const select = (): void => {
        const index = Number(button.dataset.inventoryItem);
        if (index === this.selectedBagSlot) return;
        this.selectedBagSlot = index;
        this.redrawPreservingFocus(`[data-inventory-item="${index}"]`);
      };
      button.addEventListener('click', select);
      button.addEventListener('focus', select);
    });
    overlay.querySelectorAll<HTMLButtonElement>('[data-journal-tab]').forEach(button => button.addEventListener('click', () => {
      this.journalTab = button.dataset.journalTab as 'active' | 'done';
      this.redrawPreservingFocus(`[data-journal-tab="${this.journalTab}"]`);
    }));
    overlay.querySelectorAll<HTMLButtonElement>('[data-journal-quest]').forEach(button => button.addEventListener('click', () => {
      this.selectedQuest = button.dataset.journalQuest as QuestId;
      this.redrawPreservingFocus(`[data-journal-quest="${this.selectedQuest}"]`);
    }));
    overlay.querySelectorAll<HTMLButtonElement>('[data-track-quest]').forEach(button => button.addEventListener('click', () => {
      if (!this.state) return;
      const id = button.dataset.trackQuest as QuestId, tracked = this.tracked(this.state);
      if (!tracked.includes(id) && tracked.length >= 3) { this.toast('Theo dõi tối đa 3 nhiệm vụ. Hãy bỏ một mục trước.'); return; }
      this.trackedQuests = tracked.includes(id) ? tracked.filter(quest => quest !== id) : [...tracked, id];
      this.trackingChosen = true; this.render(this.state, this.inCombat);
      this.redrawPreservingFocus(`[data-track-quest="${id}"]`);
    }));
    overlay.querySelector<HTMLButtonElement>('[data-cancel-trade]')?.addEventListener('click', () => {
      this.tradeConfirmation = undefined; this.redrawPreservingFocus('#panel-close');
    });
    overlay.querySelector<HTMLButtonElement>('[data-confirm-trade]')?.addEventListener('click', () => {
      const confirmation = this.tradeConfirmation;
      if (!confirmation || this.panelKind !== 'merchant') return;
      this.tradeConfirmation = undefined;
      const result = confirmation.action === 'buy' ? this.actions.buy(confirmation.id) : this.actions.sell(confirmation.id);
      this.result(result);
      if (this.state) this.render(this.state, this.inCombat);
      this.redrawPreservingFocus('#panel-close');
    });
  }

  private updateActionAvailability(): void {
    const state = this.state; if (!state) return;
    const skills = state.classId === 'civilian' ? undefined : FIXED_SKILLS[state.classId];
    const timers = [this.combatStatus.attack, this.combatStatus.dodge, ...this.combatStatus.skills];
    const attackTotal = state.classId === 'archer' ? RUNTIME_BALANCE.archer.attackCooldown : state.classId === 'cleric' ? RUNTIME_BALANCE.cleric.attackCooldown : RUNTIME_BALANCE.attackCooldown;
    const totals = [attackTotal, RUNTIME_BALANCE.dodgeCooldown, skills?.[0].cooldown ?? 1, skills?.[1].cooldown ?? 1];
    const ids = ['attack', 'dodge', 'skill-one', 'skill-two'];
    ids.forEach((id, index) => {
      const node = this.hud.get(`cooldown-${id}`)?.parentElement; if (!node) return;
      const skill = index > 1 ? skills?.[index - 2] : undefined;
      const weaponMissing = (index !== 1 && state.classId === 'archer' && !state.equipped.archer)
        || (index !== 1 && state.classId === 'cleric' && !state.equipped.cleric);
      const reason = state.hp <= 0 ? 'Chờ hồi sinh' : state.classId === 'civilian' && index !== 1 ? 'Chưa học Class'
        : weaponMissing ? 'Thiếu vũ khí' : (skill && state.mp < skill.mp) || (index === 0 && state.classId === 'mage' && state.mp < 2) ? 'Thiếu MP'
          : state.classId === 'cleric' && index === 2 && state.hp >= maxHp(state) ? 'HP đã đầy' : '';
      const remaining = timers[index]!;
      const showCooldown = remaining > 0 && state.hp > 0;
      const label = showCooldown ? `${remaining.toFixed(1)}s` : reason || 'Sẵn sàng';
      const description = showCooldown && reason ? `${label} · ${reason}` : label;
      const shortLabel = showCooldown || !reason ? label : reason === 'Chưa học Class' ? 'Chưa học' : reason === 'Thiếu vũ khí' ? 'Vũ khí'
        : reason === 'Thiếu MP' ? 'Thiếu MP' : reason === 'HP đã đầy' ? 'HP đầy' : 'Hồi sinh';
      this.setText(`cooldown-${id}`, shortLabel); node.dataset.cooling = String(remaining > 0 || Boolean(reason));
      node.dataset.unavailable = String(Boolean(reason));
      const mask = String(Math.min(1, remaining / totals[index]!));
      if (node.style.getPropertyValue('--cooldown') !== mask) node.style.setProperty('--cooldown', mask);
      const name = index === 0 ? 'Đánh thường' : index === 1 ? 'Né / lướt' : skills?.[index - 2].name ?? 'Kỹ năng chưa học';
      node.setAttribute('aria-label', `${name}. ${description}${skill ? `. ${skill.mp} MP` : ''}. Dùng phím ${index === 0 ? 'Space' : index === 1 ? 'Shift' : index - 1}.`);
      node.dataset.tooltip = `${name} · ${description}${skill ? ` · ${skill.mp} MP` : ''}`;
      node.title = `${name} · ${description}${skill ? ` · ${skill.mp} MP` : ''}`;
    });
    for (const id of ['hp', 'mp'] as const) {
      const node = this.root.querySelector<HTMLButtonElement>(`#${id}-potion-button`); if (!node) continue;
      const missing = quantity(state, `${id}-potion`) === 0;
      const full = id === 'hp' ? state.hp >= maxHp(state) : state.mp >= maxMp(state);
      // Keep attempts responsive: the real transaction explains the blocked
      // condition without consuming anything, including shared potion cooldown.
      node.setAttribute('aria-disabled', String(missing || state.hp <= 0 || state.potionCooldown > 0 || full));
      node.dataset.cooling = String(state.potionCooldown > 0);
      const mask = String(Math.min(1, state.potionCooldown / BALANCE.potionCooldown));
      if (node.style.getPropertyValue('--cooldown') !== mask) node.style.setProperty('--cooldown', mask);
      node.title = state.hp <= 0 ? 'Chờ hồi sinh' : missing ? 'Không còn thuốc'
        : state.potionCooldown > 0 ? `Hồi sau ${state.potionCooldown.toFixed(1)} giây`
          : full ? `${id.toUpperCase()} đã đầy; giữ nguyên thuốc` : `Dùng thuốc ${id.toUpperCase()}`;
      node.setAttribute('aria-label', `${node.title}. Còn ${quantity(state, `${id}-potion`)} thuốc. Phím ${id === 'hp' ? 'Q' : 'R'}.`);
    }
  }

  private drawMap(state: GameState): void {
    const canvas = this.root.querySelector<HTMLCanvasElement>('#discovery-map'); const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const zone = getZone(state.world.zone);
    const discovered = state.world.discovered[state.world.zone];
    const keys = discovered.map((key) => key.split(',').map(Number));
    const cols = Math.ceil(zone.width / 32);
    const rows = Math.ceil(zone.height / 32);
    const scale = Math.min((canvas.width - 32) / cols, (canvas.height - 32) / rows);
    const offsetX = (canvas.width - cols * scale) / 2; const offsetY = (canvas.height - rows * scale) / 2;
    context.fillStyle = '#0d1717'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#132120'; context.fillRect(offsetX, offsetY, cols * scale, rows * scale);
    context.save();
    context.beginPath();
    for (const [col, row] of keys) context.rect(offsetX + col * scale, offsetY + row * scale, Math.ceil(scale), Math.ceil(scale));
    context.clip();
    context.fillStyle = state.world.zone === 'dungeon' ? '#4d4a4f' : state.world.zone === 'forest' ? '#345a44' : '#566751';
    context.fillRect(offsetX, offsetY, cols * scale, rows * scale);
    context.fillStyle = state.world.zone === 'dungeon' ? '#777264' : '#9c8c65';
    for (const path of zone.paths) context.fillRect(offsetX + path.x / 32 * scale, offsetY + path.y / 32 * scale, path.width / 32 * scale, path.height / 32 * scale);
    context.fillStyle = state.world.zone === 'dungeon' ? '#2b292e' : '#263e2c';
    for (const obstacle of zone.obstacles) context.fillRect(offsetX + obstacle.x / 32 * scale, offsetY + obstacle.y / 32 * scale, obstacle.width / 32 * scale, obstacle.height / 32 * scale);
    for (const object of zone.objects) {
      if (object.kind === 'secret') continue;
      if (object.kind === 'chapter-rift' && state.chapter.marks.length < 3) continue;
      if (object.target === 'ruins' && !state.progress.demoCompleted) continue;
      if (object.target === 'mistlands' && state.quests.echoes === 'locked') continue;
      const x = this.isNight(state) ? object.nightX ?? object.x : object.x;
      const y = this.isNight(state) ? object.nightY ?? object.y : object.y;
      context.fillStyle = object.kind === 'travel' ? '#8fbeb3' : object.kind === 'npc' || object.kind === 'inn' ? '#d0b686' : object.kind === 'ore' ? '#b29fb9' : '#bfd0a0';
      context.fillRect(offsetX + x / 32 * scale - 2, offsetY + y / 32 * scale - 2, 4, 4);
    }
    context.restore();
    context.strokeStyle = '#b5a47418'; context.lineWidth = 1;
    for (let x = 0; x <= cols; x++) { context.beginPath(); context.moveTo(offsetX + x * scale, offsetY); context.lineTo(offsetX + x * scale, offsetY + rows * scale); context.stroke(); }
    for (let y = 0; y <= rows; y++) { context.beginPath(); context.moveTo(offsetX, offsetY + y * scale); context.lineTo(offsetX + cols * scale, offsetY + y * scale); context.stroke(); }
    const px = offsetX + state.world.x / 32 * scale; const py = offsetY + state.world.y / 32 * scale;
    context.fillStyle = '#e9ce8a'; context.beginPath(); context.arc(px, py, 5, 0, Math.PI * 2); context.fill();
    context.strokeStyle = '#f4e4bf'; context.lineWidth = 1; context.beginPath(); context.arc(px, py, 9, 0, Math.PI * 2); context.stroke();
  }

  private isNight(state: GameState): boolean { return isNight(state); }

  private result(result: ActionResult): void { this.toast(result.message, result.ok ? 'success' : 'danger'); }

  private find<T extends HTMLElement = HTMLElement>(id: string): T {
    const node = this.root.querySelector<HTMLElement>(`#${id}`);
    if (!node) throw new Error(`Thiếu thành phần giao diện ${id}`);
    return node as T;
  }

  private setText(id: string, value: string): void {
    const node = this.hud.get(id);
    if (node && node.textContent !== value) node.textContent = value;
  }

  private setHTML(id: string, value: string): void {
    const cached = this.hud.get(id);
    const node = cached?.isConnected ? cached : this.root.querySelector<HTMLElement>(`#${id}`);
    if (node && node.dataset.html !== value) { node.innerHTML = value; node.dataset.html = value; }
  }

  private setStyle(id: string, property: 'width' | 'height', value: string): void {
    const node = this.hud.get(id);
    if (node && node.style[property] !== value) node.style[property] = value;
  }
}

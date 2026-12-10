import './ui/demo.css';
import { DemoUI, type DemoUIActions } from './ui/DemoUI';
import { SoundFeedback, type SoundCue } from './game/audio/SoundFeedback';
import { RECIPES } from './game/model/catalog';
import { hireCompanion, dismissCompanion } from './game/model/companion';
import { depositItem, withdrawItem } from './game/model/stash';
import {
  acceptQuest, addItem, buyItem, changeClass, completeQuest, craftItem, createNewState,
  equipItem, learnClass, learnRecipe, recordResearcherMeeting, respawn, sellItem, updateQuests, usePotion,
} from './game/model/state';
import { getSaveBackupKeys, hasSave, importGame, loadGame, parseSave, SAVE_KEY, saveGame } from './game/model/storage';
import { loadSettings, saveSettings } from './game/model/settings';
import type { ActionResult, CharacterAppearance, GameSession, GameState, WorldObject } from './game/model/types';
import type { DemoScene } from './game/scenes/DemoScene';
import { isRuntimeItem, isRuntimeQuest, isRuntimeRecipe, runtimeAvailabilityError } from './game/runtime/contentAvailability';
import { V04_KILN_PREVIEW } from './game/runtime/devFlags';
import { enhanceItem } from './game/model/enhancement';
import { exchangeCoins } from './game/model/wallet';
import type Phaser from 'phaser';
import { chapterNpcPortraitKey, itemArtKey } from './game/world/ChapterArt';
import { prewarmB2Bodies } from './game/world/B2PlayerSources';

const root = document.getElementById('app');
if (!root) throw new Error('Không tìm thấy vùng hiển thị game.');
const sound = new SoundFeedback();
let settings = loadSettings();
sound.configure(settings);
let game: Phaser.Game | undefined;
let session: GameSession | undefined;
let stage: HTMLElement | undefined;
let starting = false;
let ready = false;
let autosaveAllowed = false;
let classChangedAt = -Infinity;
const itemIconURLs = new WeakMap<HTMLCanvasElement, string>();
let gameModule: Promise<typeof import('./game/createDemoGame')> | undefined;

/** One shared import of Phaser + the game scene. The title screen starts it
 * while idle, so "Bắt đầu"/"Tiếp tục" no longer waits for that download and
 * module evaluation. A failed import is forgotten so the next start retries. */
function loadGameModule(): Promise<typeof import('./game/createDemoGame')> {
  gameModule ??= import('./game/createDemoGame').catch((error: unknown) => { gameModule = undefined; throw error; });
  return gameModule;
}

/** Page HUD and notices drawn over the game canvas. */
const CANVAS_OVERLAYS = '.player-hud, #hud-companion, #boss-hud, #quest-guide, .zone-heading h1, #hud-clock, #hud-combat, '
  + '#free-explore, #interaction-prompt, #demo-toast, .action-bar, #game-menu-button';
function canvasOverlays(): DOMRect[] {
  return [...root!.querySelectorAll<HTMLElement>(CANVAS_OVERLAYS)].flatMap(element => {
    if (element.hidden) return [];
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return [];
    const style = getComputedStyle(element);
    return style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0 ? [] : [rect];
  });
}

function whenIdle(work: () => void): void {
  if ('requestIdleCallback' in window) window.requestIdleCallback(work, { timeout: 1500 });
  else setTimeout(work, 200);
}

function scene(): DemoScene | undefined {
  return game?.scene.getScene('world') as DemoScene | undefined;
}

const fail = (message: string): ActionResult => ({ ok: false, message });

/** Refresh runs several times a second; only touch attributes whose value changed. */
function setData(node: HTMLElement, key: string, value: string): void {
  if (node.dataset[key] !== value) node.dataset[key] = value;
}

function refresh(): void {
  if (!session) return;
  ui.render(session.state, session.inCombat);
  if (!stage) return;
  const state = session.state;
  setData(stage, 'zone', state.world.zone);
  // px/py stay unconditional: each write is the per-refresh position
  // publication that movement observers (MutationObserver) wait for.
  stage.dataset.px = String(Math.round(state.world.x));
  stage.dataset.py = String(Math.round(state.world.y));
  setData(stage, 'paused', String(session.paused));
  setData(stage, 'combat', String(session.inCombat));
  setData(stage, 'ore', String(state.progress.oreMined));
  setData(stage, 'sealKills', String(state.progress.sealKills));
  setData(stage, 'sealResolved', String(state.progress.sealResolved));
  setData(stage, 'bossDefeated', String(state.progress.bossDefeated));
  setData(stage, 'completed', String(state.progress.demoCompleted));
  setData(stage, 'pveWolfKills', String(state.pve.wolfKills.length));
  setData(stage, 'pveBossDefeated', String(state.pve.bossDefeated));
  setData(stage, 'pveCompleted', String(state.quests.eclipse === 'done'));
  setData(stage, 'chapterBossDefeated', String(state.chapter.bossDefeated));
  setData(stage, 'chapterCompleted', String(state.quests.weaver === 'done'));
  setData(stage, 'companionActive', String(Boolean(state.companion)));
  setData(stage, 'companionHp', String(state.companion?.hp ?? 0));
  setData(stage, 'companionCommand', state.companion?.command ?? '');
  if (ready) {
    const art = scene()?.getArtStatus();
    if (art) {
      setData(stage, 'artWorldFrames', String(art.worldFrames));
      setData(stage, 'artPlayerFrames', String(art.playerFrames));
      setData(stage, 'artMissing', String(art.missing));
      setData(stage, 'artWarnings', String(art.warnings));
    }
    const status = scene()?.getCombatStatus();
    if (status) ui.setCombatStatus(status);
    ui.setQuestGuidance(scene()?.getQuestGuidanceStatus() ?? null);
    sound.setAmbience(state.world.zone);
    const boss = scene()?.getBossStatus();
    setData(stage, 'bossPhase', String(boss?.phase ?? 0));
    setData(stage, 'bossHp', String(boss?.hp ?? 0));
    setData(stage, 'bossWarning', String(boss?.warning ?? false));
  }
}

function pause(): void {
  if (!session || !ready) return;
  scene()?.clearInput();
  session.paused = true;
  game?.scene.pause('world');
  refresh();
}

function resume(): void {
  if (!session || !ready) return;
  scene()?.clearInput();
  session.paused = false;
  game?.scene.resume('world');
  refresh();
  stage?.focus({ preventScroll: true });
}

function requireNpc(role: WorldObject['role'], strict = false): ActionResult | null {
  if (!session || !ready) return fail('Chưa có phiên chơi.');
  if (strict && session.state.hp <= 0) return fail('Chờ hồi sinh trước khi trò chuyện.');
  if (session.inCombat) return fail('Không thể thực hiện khi đang giao tranh.');
  if (!scene()?.nearbyNpc(role, strict)) return fail(strict
    ? 'Hãy đứng cạnh đúng NPC, trong tầm nhìn, để thực hiện thao tác này.'
    : 'Hãy đứng cạnh đúng NPC để thực hiện thao tác này.');
  return null;
}

function requireInn(): ActionResult | null {
  if (!session || !ready) return fail('Chưa có phiên chơi.');
  if (session.state.hp <= 0) return fail('Chờ hồi sinh trước khi dùng kho.');
  if (session.state.world.zone !== 'town' || !scene()?.nearbyInn()) return fail('Hãy đứng cạnh quán trọ để dùng kho.');
  if (session.inCombat) return fail('Hãy thoát giao tranh trước khi dùng kho.');
  return null;
}

function action(operation: () => ActionResult, cue?: SoundCue): ActionResult {
  if (!session || !ready) return fail('Chưa có phiên chơi.');
  const result = operation();
  if (result.ok && cue) sound.play(cue);
  refresh();
  return result;
}

function save(): ActionResult {
  if (!session || !ready) return fail('Chưa có phiên chơi để lưu.');
  if (session.state.hp <= 0) return fail('Chờ hồi sinh trước khi lưu tiến độ.');
  // A save stores persistent progress, not transient enemy/projectile state.
  if (session.inCombat) return fail('Hãy thoát giao tranh trước khi lưu để có điểm tiếp tục an toàn.');
  scene()?.syncDiscovery();
  const result = saveGame(session.state);
  if (result.ok) autosaveAllowed = true;
  return result;
}

function downloadSave(raw: string, label = 'save'): ActionResult {
  try {
    const file = new Blob([raw], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url; link.download = `tan-nguyet-${label}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    document.body.append(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true, message: 'Đã xuất bản lưu hiện có thành file JSON trên máy.' };
  } catch { return fail('Trình duyệt không cho xuất bản lưu.'); }
}

async function begin(state: GameState, continuing = false): Promise<void> {
  if (starting) return;
  const unavailable = runtimeAvailabilityError(state);
  if (unavailable) { ui.toast(unavailable, 'danger'); return; }
  starting = true;
  ready = false;
  autosaveAllowed = continuing;
  // Request the game module first so its download overlaps the audio resume.
  const loading = loadGameModule();
  sound.unlock();
  if (state.hp <= 0) respawn(state);
  try {
    const { createDemoGame } = await loading;
    game?.destroy(true);
    session = {
      state, inCombat: false, paused: false,
      notify: (message, tone) => ui.toast(message, tone), changed: refresh,
    };
    classChangedAt = -Infinity;
    stage = ui.mountGame(state);
    stage.dataset.ready = 'false';
    let initialWelcomePending = true;
    game = createDemoGame(stage, session, {
      ready: () => {
        ready = true;
        scene()?.setSettings(settings);
        stage!.dataset.ready = 'true';
        stage!.focus({ preventScroll: true });
        refresh();
        // Loading must not consume the normal welcome-status lifetime.
        // Scene restarts on travel call ready again; announce only once per begin.
        if (initialWelcomePending) {
          initialWelcomePending = false;
          if (state.quests.weaver === 'done') ui.toast('Chào mừng trở lại! Chương Dư âm Tàn Nguyệt v0.3 đã hoàn tất. Tiếp tục khám phá hoặc xem lại tổng kết trong Nhật ký.');
          else if (state.quests.weaver === 'ready') ui.toast('Chào mừng trở lại! Kẻ Dệt Sương đã bị hạ. Trở về thị trấn nộp cho Trưởng làng để nhận thưởng và khép chương.');
          else if (state.quests.weaver === 'active') ui.toast('Chào mừng trở lại! Vượt ba phòng Tháp Vọng Nguyệt và hạ Kẻ Dệt Sương. Quái, Boss và đòn đánh bắt đầu lại trong lượt vào mới.');
          else if (state.quests.beacons === 'done') ui.toast('Chào mừng trở lại! Đã khép hai khe và báo An Nhiên. Gặp cô ấy tại trại để nhận riêng Kẻ Dệt Sương trước khi vào tháp. Có thể mang nguyên liệu về Thợ Rèn để rèn Giáp hộ ấn.');
          else if (state.quests.beacons !== 'locked') ui.toast('Chào mừng trở lại! Tiếp tục khép hai khe tại Tro Sương rồi báo An Nhiên. Nhóm quái ở khe chưa khép sẽ bắt đầu lại khi bạn điều tra.');
          else if (state.quests.marks === 'done') ui.toast('Chào mừng trở lại! Đã ghi nhận công thức Giáp hộ ấn; mang nguyên liệu về Thợ Rèn để chế tạo. Gặp An Nhiên để nhận nhiệm vụ khép khe.');
          else if (state.quests.marks !== 'locked') ui.toast('Chào mừng trở lại! Tiếp tục đọc ba dấu khắc tại Tro Sương rồi báo An Nhiên.');
          else if (state.quests.echoes === 'done') ui.toast('Chào mừng trở lại! Gặp An Nhiên tại trại Tro Sương để nhận nhiệm vụ khảo cứu ba dấu khắc.');
          else if (state.quests.echoes === 'active' || state.quests.echoes === 'ready') ui.toast('Chào mừng trở lại! Hãy gặp An Nhiên tại trại Tro Sương để tiếp tục lời điều tra.');
          else if (state.progress.demoCompleted) ui.toast(state.quests.eclipse === 'done'
            ? 'Chào mừng trở lại! Bạn có thể tiếp tục tự do khám phá.'
            : 'Chào mừng trở lại! Gặp Trưởng làng để tiếp tục hành trình tới Di tích Nguyệt Thực.');
        }
      },
      nearby: (text, progress) => ui.setInteraction(text, progress),
      screenOverlays: canvasOverlays,
      interaction: (object) => {
        if (!session) return;
        if (object.kind === 'inn') ui.showInn(session.state);
        else if (object.role === 'researcher') {
          const blocked = requireNpc('researcher', true);
          if (blocked) { ui.toast(blocked.message, 'danger'); return; }
          if (session.state.quests.echoes === 'active') {
            const meeting = recordResearcherMeeting(session.state);
            if (!meeting.ok) { ui.toast(meeting.message, 'danger'); return; }
            refresh();
          }
          ui.openNPC('researcher', session.state);
        }
        else if (object.role) ui.openNPC(object.role, session.state);
      },
      potion: (id) => { const result = actions.usePotion(id); ui.toast(result.message, result.ok ? 'success' : 'info'); },
      panel: (panel) => {
        if (!session) return;
        if (panel === 'pause') ui.showPause(session.state);
        else ui.showPanel(panel, session.state);
      },
    }, sound);
    scene()?.setSettings(settings);
  } catch (error) {
    game?.destroy(true); game = undefined; session = undefined; stage = undefined;
    ui.mountTitle(hasSave(), `Không mở được game: ${error instanceof Error ? error.message : String(error)}`);
  } finally { starting = false; }
}

const actions: DemoUIActions = {
  create: (appearance: CharacterAppearance) => { void begin(createNewState(appearance)); },
  continue: () => {
    const loaded = loadGame();
    if (!loaded.state) { ui.toast(loaded.error ?? 'Chưa có bản lưu để tiếp tục.', 'danger'); return; }
    const unavailable = runtimeAvailabilityError(loaded.state);
    if (unavailable) { ui.toast(unavailable, 'danger'); return; }
    void begin(loaded.state, true);
  },
  pause, resume, save,
  returnToTitle: () => {
    const result = save();
    if (!result.ok) { ui.toast(result.message, 'danger'); return; }
    game?.destroy(true);
    sound.stopAmbience();
    game = undefined; session = undefined; stage = undefined; ready = false;
    ui.mountTitle(true);
  },
  travel: () => {
    if (!session || !ready) return fail('Chưa có phiên chơi.');
    if (!session.state.world.travelUnlocked) return fail('Lần đầu cần tự đi tới bia dịch chuyển trong rừng.');
    if (session.inCombat || !['town', 'forest'].includes(session.state.world.zone)) return fail('Dịch chuyển chỉ dùng ngoài giao tranh ở thị trấn hoặc rừng.');
    const destination = session.state.world.zone === 'town' ? 'forest' : 'town';
    scene()?.enterZone(destination, destination === 'town' ? 480 : 180, destination === 'town' ? 400 : 320);
    sound.play('magic');
    refresh();
    return { ok: true, message: 'Đã dịch chuyển tới điểm đã mở.' };
  },
  usePotion: (id) => action(() => usePotion(session!.state, id), 'pickup'),
  switchClass: (id) => {
    if (!session || !ready) return fail('Chưa có phiên chơi.');
    if (session.state.world.elapsedSeconds - classChangedAt < 3) return fail('Đổi Class đang hồi chiêu 3 giây.');
    return action(() => {
      const result = changeClass(session!.state, id, session!.inCombat);
      if (result.ok) classChangedAt = session!.state.world.elapsedSeconds;
      return result;
    }, 'quest');
  },
  craft: (id) => {
    if (!isRuntimeRecipe(id)) return fail('Công thức này đang phát triển; chưa mở trong bản chơi hiện tại.');
    const recipe = RECIPES[id];
    if (!recipe) return fail('Công thức không tồn tại.');
    const blocked = requireNpc(recipe.station);
    return blocked ?? action(() => craftItem(session!.state, id), 'craft');
  },
  learnRecipe: (id) => {
    if (!isRuntimeRecipe(id)) return fail('Công thức này đang phát triển; chưa mở trong bản chơi hiện tại.');
    const recipe = RECIPES[id];
    if (!recipe) return fail('Công thức không tồn tại.');
    const blocked = requireNpc(recipe.station);
    return blocked ?? action(() => learnRecipe(session!.state, id), 'quest');
  },
  equip: (id, level) => !isRuntimeItem(id) ? fail('Trang bị này đang phát triển; chưa mở trong bản chơi hiện tại.') : action(() => equipItem(session!.state, id, level), 'pickup'),
  // The kiln belongs to Bến Lau (V04-03). Until then only the labelled `?v04=kiln` slice reaches it, at the town smith.
  enhance: (slotIndex) => {
    // The real kiln is the Bến Lau smith after Q5; the town smith only in the preview slice.
    const atBenLau = session?.state.world.zone === 'marsh';
    if (!atBenLau && !V04_KILN_PREVIEW) return fail('Lò Cường Hóa ở Bến Lau; hãy tới đó để cường hóa.');
    return requireNpc(atBenLau ? 'kiln-smith' : 'forge')
      ?? action(() => {
        const result = enhanceItem(session!.state, slotIndex, Math.random, { kilnOverride: !atBenLau });
        // Materials a marsh quest asks to see may just have been spent.
        if (result.ok) updateQuests(session!.state);
        return result;
      }, 'craft');
  },
  exchange: (from, to, amount) => {
    const atBenLau = session?.state.world.zone === 'marsh';
    if (!atBenLau && !V04_KILN_PREVIEW) return fail('Người đổi tiền ở Bến Lau; hãy tới đó để đổi.');
    return requireNpc(atBenLau ? 'changer' : 'merchant') ?? action(() => exchangeCoins(session!.state, from, to, amount), 'pickup');
  },
  kilnSamples: () => !V04_KILN_PREVIEW ? fail('Chỉ có trong chế độ thử nghiệm v0.4.')
    : requireNpc('forge') ?? action(() => {
      // All three stacks or none: build the bag on a copy first.
      const trial = structuredClone(session!.state);
      for (const [id, count] of [['moon-mud', 5], ['marsh-scale', 5], ['still-shard', 2]] as const) {
        if (!addItem(trial, id, count).ok) return fail('Túi không đủ chỗ cho bộ nguyên liệu thử. Hành trang được giữ nguyên.');
      }
      session!.state.inventory = trial.inventory;
      return { ok: true, message: 'Nhận nguyên liệu thử: 5 Bùn Trăng, 5 Vảy Đầm, 2 Mảnh Trăng Lắng.' };
    }, 'pickup'),
  buy: (id) => !isRuntimeItem(id) ? fail('Vật phẩm này chưa được mở bán.') : requireNpc('merchant') ?? action(() => buyItem(session!.state, id), 'pickup'),
  sell: (id) => !isRuntimeItem(id) ? fail('Vật phẩm này đang phát triển; chưa mở trong bản chơi hiện tại.') : requireNpc('merchant') ?? action(() => sellItem(session!.state, id), 'pickup'),
  quest: (id) => {
    if (!isRuntimeQuest(id)) return fail('Nhiệm vụ này đang phát triển; chưa mở trong bản chơi hiện tại.');
    const accepting = session?.state.quests[id] === 'locked';
    const chapterQuest = id === 'echoes' || id === 'marks' || id === 'beacons' || id === 'weaver';
    const role = id === 'kiln' ? accepting ? 'elder' : 'kiln-smith' : id === 'nets' || id === 'leech' ? 'fisher'
      : id === 'marks' || id === 'beacons' || id === 'echoes' && !accepting || id === 'weaver' && accepting ? 'researcher' : 'elder';
    const blocked = requireNpc(role, chapterQuest);
    if (blocked) return blocked;
    return action(() => {
      const result = session!.state.quests[id] === 'locked' ? acceptQuest(session!.state, id) : completeQuest(session!.state, id);
      if (result.ok && session!.state.progress.demoCompleted && id === 'boss') ui.showEnding(session!.state);
      else if (result.ok && id === 'eclipse' && session!.state.quests.eclipse === 'done') ui.showPveEnding(session!.state);
      else if (result.ok && !accepting && id === 'weaver' && session!.state.quests.weaver === 'done') ui.showChapterEnding(session!.state);
      else if (result.ok && !accepting && id === 'leech' && session!.state.quests.leech === 'done') ui.showMarshEnding(session!.state);
      return result;
    }, 'quest');
  },
  learnClass: (id) => requireNpc('trainer') ?? action(() => learnClass(session!.state, id), 'quest'),
  hireCompanion: () => {
    if (!session || !ready) return fail('Chưa có phiên chơi.');
    if (session.state.hp <= 0) return fail('Chờ hồi sinh trước khi thuê Hộ vệ.');
    if (session.state.world.zone !== 'town' || !scene()?.nearbyInn()) return fail('Hãy đứng cạnh quán trọ để thuê Hộ vệ.');
    if (session.inCombat) return fail('Hãy thoát giao tranh trước khi thuê Hộ vệ.');
    return action(() => hireCompanion(session!.state), 'quest');
  },
  stashDeposit: (index) => requireInn() ?? action(() => depositItem(session!.state, index), 'pickup'),
  stashWithdraw: (index) => requireInn() ?? action(() => withdrawItem(session!.state, index), 'pickup'),
  companionCommand: (command) => action(() => scene()?.commandCompanion(command) ?? fail('Chưa có phiên chơi.')),
  dismissCompanion: () => action(() => dismissCompanion(session!.state), 'quest'),
  getSettings: () => ({ ...settings }),
  getNpcPortrait: (role) => {
    const key = chapterNpcPortraitKey(role, candidate => game?.textures.exists(candidate) ?? false);
    if (!key || !game?.textures.exists(key)) return undefined;
    const source = game.textures.get(key).getSourceImage();
    if (!(source instanceof HTMLCanvasElement)) return undefined;
    let url = itemIconURLs.get(source);
    if (!url) { url = source.toDataURL('image/png'); itemIconURLs.set(source, url); }
    return url;
  },
  getItemIcon: (id) => {
    const key = itemArtKey(id, candidate => game?.textures.exists(candidate) ?? false);
    if (!game?.textures.exists(key)) return undefined;
    const source = game.textures.get(key).getSourceImage();
    if (!(source instanceof HTMLCanvasElement)) return undefined;
    let url = itemIconURLs.get(source);
    if (!url) { url = source.toDataURL('image/png'); itemIconURLs.set(source, url); }
    return url;
  },
  getSkillIcon: (id) => {
    const key = `skill-${id}`;
    if (!game?.textures.exists(key)) return undefined;
    const source = game.textures.get(key).getSourceImage();
    if (!(source instanceof HTMLCanvasElement)) return undefined;
    let url = itemIconURLs.get(source);
    if (!url) { url = source.toDataURL('image/png'); itemIconURLs.set(source, url); }
    return url;
  },
  updateSettings: (patch) => {
    const next = { ...settings, ...patch };
    const result = saveSettings(next);
    if (result.ok) { settings = next; sound.configure(settings); scene()?.setSettings(settings); }
    return result;
  },
  exportSave: () => {
    try {
      // Export the existing raw save even when damaged so the player can keep
      // a copy before an explicit restore. Unsaved sessions must save first.
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return fail('Chưa có bản lưu. Hãy lưu tiến độ trước khi xuất file.');
      return downloadSave(raw);
    } catch { return fail('Trình duyệt không cho đọc hoặc xuất bản lưu.'); }
  },
  listSaveBackups: () => {
    try {
      return getSaveBackupKeys().flatMap(key => {
        const raw = localStorage.getItem(key);
        return raw === null ? [] : [{ key, raw }];
      });
    } catch { return []; }
  },
  exportBackup: (key) => {
    try {
      if (!getSaveBackupKeys().includes(key)) return fail('Không tìm thấy bản sao đã chọn.');
      const raw = localStorage.getItem(key);
      return raw === null ? fail('Không tìm thấy dữ liệu bản sao.') : downloadSave(raw, 'backup');
    } catch { return fail('Trình duyệt không cho đọc bản sao.'); }
  },
  importSave: (raw) => {
    if (starting) return fail('Chờ mở phiên chơi xong trước khi khôi phục.');
    if (session?.inCombat || (session && session.state.hp <= 0)) return fail('Hãy thoát giao tranh và hồi sinh trước khi khôi phục bản lưu.');
    const parsed = parseSave(raw);
    if (!parsed.state) return fail(parsed.error ?? 'File không chứa bản lưu hợp lệ.');
    const unavailable = runtimeAvailabilityError(parsed.state);
    if (unavailable) return fail(unavailable);
    const result = importGame(raw);
    if (result.ok) void begin(parsed.state, true);
    return result;
  },
  fullscreen: async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await root.requestFullscreen();
      return { ok: true, message: document.fullscreenElement ? 'Đã mở toàn màn hình.' : 'Đã trở về cửa sổ.' };
    } catch { return fail('Trình duyệt này chưa cho phép mở toàn màn hình.'); }
  },
};

const ui = new DemoUI(root, actions);
const initialSave = loadGame();
ui.mountTitle(hasSave(), initialSave.error ?? (initialSave.state ? runtimeAvailabilityError(initialSave.state) ?? undefined : undefined));
// Warm up while the player reads the title screen: the audio graph (resumed
// later by the start click) and the game module. Neither changes any state.
whenIdle(() => {
  sound.prepare();
  void loadGameModule().catch(() => undefined);
  void prewarmB2Bodies();
});

window.addEventListener('keydown', event => {
  if (event.code === 'Escape' && !event.repeat && ui.hasPanel) {
    event.preventDefault(); ui.closePanel();
  }
  if (event.code !== 'KeyK' || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey
    || !session || !ready || session.paused || session.state.hp <= 0 || ui.hasPanel || root.dataset.screen !== 'game') return;
  const target = event.target instanceof HTMLElement ? event.target : null;
  if (target?.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])')) return;
  event.preventDefault();
  // Use the existing modal/pause path, including held-input reset and focus.
  ui.showPanel('skills', session.state);
});
window.addEventListener('blur', () => {
  if (session && ready && !session.paused) ui.showPause(session.state);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && session && ready && !session.paused) ui.showPause(session.state);
});
window.addEventListener('beforeunload', event => {
  if (!session || !autosaveAllowed) return;
  // Preserve the player's current browser save whenever it can be safely written.
  const result = session.inCombat ? fail('Đang giao tranh') : save();
  if (!result.ok) { event.preventDefault(); event.returnValue = ''; }
});
if (import.meta.hot) import.meta.hot.dispose(() => { game?.destroy(true); sound.dispose(); });

// NPC conversation templates (town NPCs and the researcher at the camp).
import type { GameState } from '../../game/model/types';
import { escape, isNight, type NPCRole, type TemplateContext, type TradeConfirmation } from './shared';
import { questList } from './quests';
import { classesPanel, craftPanel, merchantPanel } from './panels';
import { exchangePanel, kilnPanel } from './kiln';

export interface KilnView { confirmSlot: number | undefined; lastResult: string | undefined }

export function npcPanel(ctx: TemplateContext, role: NPCRole, state: GameState, tradeConfirmation: TradeConfirmation | undefined,
  kiln: KilnView = { confirmSlot: undefined, lastResult: undefined }): string {
  if (role === 'researcher') return researcherDialogue(ctx, state);
  if (role === 'kiln-smith' || role === 'changer' || role === 'fisher') return marshNpcPanel(ctx, role, state, kiln);
  const dialogue: Record<Exclude<NPCRole, 'researcher' | 'kiln-smith' | 'changer' | 'fisher'>, string> = {
    elder: state.progress.demoCompleted ? pveDialogue(state) : state.progress.bossDefeated ? 'Con đã trở về! Hãy kể lại điều đã xảy ra bên dưới di tích và nhận phần thưởng của thị trấn.' : state.quests.boss === 'active' || state.quests.seal === 'done' ? 'Phong ấn đã yên, nhưng nguồn bóng tối vẫn còn. Cửa hầm mộ ở đông bắc Rừng Vọng Nguyệt đã mở. Chuẩn bị thuốc, tìm Người Canh Tàn Nguyệt, rồi trở về đây kể lại chuyến đi.' : state.quests.seal === 'ready' ? 'Ta cảm nhận vết nứt đã khép. Hãy nộp nhiệm vụ để nhận thưởng, rồi nhận lời điều tra hầm mộ.' : state.quests.seal === 'active' ? state.progress.sealBroken ? 'Ba linh thể đã thoát từ phong ấn. Hạ đủ cả ba, rồi bấm E tại phong ấn lần nữa để khép vết nứt. Khi khu rừng yên trở lại, hãy về đây nộp nhiệm vụ.' : 'Trong Rừng Vọng Nguyệt, phong ấn nằm gần giữa rừng. Hãy tới điều tra bằng E, giải quyết điều xảy ra rồi trở về đây. Bia dịch chuyển ở phía tây sẽ giúp con quay lại sau khi tự đến đó.' : state.quests.work === 'done' ? 'Con đã biết tự làm nghề. Học một Class tại Sư phụ Dạ trước khi vào rừng, rồi nhận nhiệm vụ điều tra phong ấn của ta.' : state.quests.work === 'ready' ? 'Ba quặng đã đào và vũ khí do chính tay con rèn là khởi đầu tốt. Nộp nhiệm vụ để nhận thưởng, rồi học Class tại Sư phụ Dạ và nhận nhiệm vụ kế tiếp.' : 'Lời nguyền không chỉ được phá bằng kiếm. Trước tiên hãy học cách tự nuôi sống mình: ra mỏ phía đông nam, giữ E để đào, rồi mang quặng tới Thợ Rèn.',
    trainer: 'Ta dạy Kiếm Sĩ, Pháp Sư, Cung Thủ và Tu Sĩ. Trước khi học Class, con cần tự đào đủ ba quặng và tự rèn một vũ khí tại Thợ Rèn. Khi đã học, con có thể đổi ngoài giao tranh; đừng quên mang vũ khí phù hợp.',
    forge: 'Quặng lấy ở mỏ phía đông nam thị trấn. Ta trao con công thức cơ bản; con tự tạo trang bị bằng chính nguyên liệu của mình. Chất lượng luôn theo công thức.',
    alchemy: 'Nhặt thảo mộc ven đường bằng E. Một lọ thuốc nhỏ có thể giữ con sống giữa bóng tối. Thuốc HP và MP dùng chung thời gian hồi; hãy chọn đúng lúc.',
    merchant: 'Ta mua và bán theo giá cố định. Ở bản thử này mọi giao dịch đều dùng Đồng; Bạc và Vàng được giữ riêng, chưa có quy đổi.',
  };
  const intro = `<div class="npc-dialogue"><span class="npc-symbol" aria-hidden="true">${({ elder: '☾', trainer: '⚔', forge: '⚒', alchemy: '⚗', merchant: '◈' })[role]}</span><div><p>“${escape(dialogue[role])}”</p>${isNight(state) ? '<span class="dialogue-note">Đêm xuống, NPC nghỉ tại nhà nhưng vẫn tiếp chuyện bạn.</span>' : '<span class="dialogue-note">Tới gần và bấm E để mở cuộc trò chuyện.</span>'}</div></div>`;
  if (role === 'elder') return intro + questList(state, true);
  if (role === 'trainer') return intro + classesPanel(ctx, state, true);
  // The real kiln stands in Bến Lau (V04-03). In town it appears only in the labelled preview.
  if (role === 'forge') return intro + (ctx.kilnPreview ? kilnPanel(ctx, state, kiln.confirmSlot, kiln.lastResult, true) : '') + craftPanel(ctx, state, role);
  if (role === 'alchemy') return intro + craftPanel(ctx, state, role);
  return intro + merchantPanel(ctx, state, tradeConfirmation) + (ctx.kilnPreview ? exchangePanel(ctx, state, true) : '');
}

/** Bến Lau NPCs (V04-03). Bodies are reused town art until V04-06. */
function marshNpcPanel(ctx: TemplateContext, role: 'kiln-smith' | 'changer' | 'fisher', state: GameState, kiln: KilnView): string {
  const line = role === 'kiln-smith'
    ? state.marsh.kilnOpen ? 'Lò đã đỏ lửa trở lại. Mang vũ khí, giáp và nguyên liệu tới đây; ta nói trước tỷ lệ, còn thành hay bại là do lửa.'
      : state.quests.kiln === 'ready' ? 'Đúng là Bùn Trăng. Con cứ giữ lấy mà dùng; ta chỉ cần biết đầm vẫn còn thứ này để nhóm lò.'
        : 'Lò Cường Hóa của Bến Lau nguội từ khi sương tràn xuống. Tìm cho ta ba nắm Bùn Trăng quanh đầm, ta sẽ nhóm lại.'
    : role === 'changer' ? 'Trăm Đồng một Bạc, trăm Bạc một Vàng. Ta đổi cả hai chiều, không lấy công.'
      : state.quests.leech === 'done' ? 'Mẹ Đỉa Trăng đã chìm, đầm lặng lại rồi. Bến Lau nợ con một mùa cá. Lò và người đổi tiền vẫn ở đây khi con cần.'
        : state.quests.leech === 'ready' ? 'Nước đầm vừa lặng hẳn đi; ta biết con đã làm được. Nhận lấy phần của làng, cùng mấy Mảnh Trăng Lắng nó để lại.'
        : state.quests.leech === 'active' ? 'Cửa hang ở góc đông nam đầm. Nó quật quanh thân khi con đứng sát, và lao thẳng khi con ở xa; cả hai đều báo trước. Hai cột đá trong hang chắn được đường lao. Lùi ra đường hầm là nó bỏ cuộc.'
        : state.quests.nets === 'done' ? 'Lưới vá xong rồi, nhờ con cả. Nhưng đỉa con từ đâu ra nhiều thế? Dưới hang phía đông nam có thứ lớn hơn đang cựa mình. Con dám xuống xem không?'
        : state.quests.nets === 'ready' ? 'Đủ năm con, lại có vảy làm chứng. Vảy con cứ giữ mà dùng ở lò; phần của làng ta gửi con đây.'
          : state.quests.nets === 'active' ? 'Chúng nấp quanh các vũng nước phía nam làng. Kẻ rình lau khom mình rồi lao thẳng một đường; thấy vệt báo thì bước ngang ra. Vào tới làng là chúng không theo nữa.'
            : state.quests.kiln === 'done' ? 'Lò đỏ rồi, giờ tới lượt lưới. Đỉa con và kẻ rình lau xé nát lưới của làng. Hạ giúp năm con và mang ba Vảy Đầm về cho ta xem.'
              : 'Lưới rách cả, cá thì nhiễm sương. Khi nào lò của làng đỏ lửa lại, ta có việc muốn nhờ con.';
  const symbol = role === 'kiln-smith' ? '⚒' : role === 'changer' ? '◈' : '≈';
  const intro = `<div class="npc-dialogue"><span class="npc-symbol" aria-hidden="true">${symbol}</span><div><p>“${escape(line)}”</p><span class="dialogue-note">Người Bến Lau ở làng cả ngày lẫn đêm. Hình nhân vật đang dùng tạm.</span></div></div>`;
  if (role === 'kiln-smith') return intro + questList(state, true, 'kiln-smith')
    + (state.marsh.kilnOpen ? kilnPanel(ctx, state, kiln.confirmSlot, kiln.lastResult, false) : '');
  if (role === 'changer') return intro + exchangePanel(ctx, state, false);
  // Q6 is offered here once the kiln burns again (V04-04). Q7 opens with V04-05.
  return intro + (state.quests.kiln === 'done' ? questList(state, true, 'fisher')
    : '<p class="panel-note">Người chài có việc muốn nhờ sau khi Lò Cường Hóa được nhóm lại.</p>')
    + (state.quests.leech === 'done' ? '<p class="panel-note">Đã khép chương Đầm Nguyệt Lắng v0.4 hiện có. Hang vẫn mở để trở lại; xem lại tổng kết trong Nhật ký.</p>' : '');
}

export function pveDialogue(state: GameState): string {
  if (state.quests.kiln === 'done') return 'Bến Lau gửi lời cảm ơn: Lò Cường Hóa đã đỏ lửa. Con có thể trở lại đó bất cứ lúc nào qua lối ở mép nam Tro Sương.';
  if (state.quests.kiln === 'active' || state.quests.kiln === 'ready') return 'Từ trại Tro Sương, theo lối ở mép nam xuống Đầm Nguyệt Lắng. Thợ lò Bến Lau cần Bùn Trăng để nhóm lại lò; báo việc cho chính ông ấy.';
  if (state.quests.weaver === 'done') return 'Tro Sương đã yên và bản báo cáo của con đã được ghi nhận. Tín hiệu từ Kẻ Dệt Sương để lại manh mối về nguồn Tàn Nguyệt, nhưng câu chuyện chưa kết thúc. Con vẫn tự do khám phá; xem lại tổng kết trong Nhật ký không nhận thưởng lần nữa.';
  if (state.quests.weaver === 'ready') return 'Con đã hạ Kẻ Dệt Sương và mang báo cáo về đúng nơi. Hãy nộp nhiệm vụ để ta ghi nhận kết quả, trao phần thưởng và khép chuyến khảo cứu ở Tro Sương.';
  if (state.quests.weaver === 'active') return 'Tới Tháp Vọng Nguyệt ở đông bắc Tro Sương, vượt ba phòng và tìm Kẻ Dệt Sương. Cửa về luôn mở. Hạ hắn rồi trở về báo ta tại thị trấn; hãy đọc vùng cảnh báo và chờ cửa phản công.';
  if (state.quests.beacons === 'done') return 'An Nhiên đã nhận báo cáo khép khe. Hãy gặp cô ấy tại trại để nhận riêng Kẻ Dệt Sương trước khi vào Tháp Vọng Nguyệt. Báo cáo cuối phải mang về cho ta tại thị trấn.';
  if (state.quests.echoes === 'done') return 'An Nhiên đã xác nhận tín hiệu còn vang từ tháp cũ. Hãy gặp cô ấy tại trại Tro Sương để nhận và nộp nhiệm vụ khảo cứu dấu khắc, rồi khép hai khe. Cô ấy luôn ở trại cả ngày lẫn đêm.';
  if (state.quests.echoes === 'active' || state.quests.echoes === 'ready') return 'Qua Rừng Vọng Nguyệt tới Di tích Nguyệt Thực, rồi đi cổng phía nam tới trại Tro Sương. An Nhiên ở đó cả ngày lẫn đêm. Hãy trực tiếp gặp và nộp lời điều tra cho cô ấy.';
  if (state.quests.eclipse === 'done') return 'Kẻ Giữ đã bị hạ mà dấu khắc trong di tích vẫn sáng. Nhận Dư âm trong tro, rồi theo cổng phía nam di tích tới trại Tro Sương gặp An Nhiên. Cô ấy đang tìm nguồn tín hiệu còn sót lại.';
  if (state.quests.eclipse === 'ready') return 'Kẻ Giữ Nguyệt Thực đã gục ngã. Hãy nộp nhiệm vụ và nhận thuốc cho chuyến đi tiếp theo.';
  if (state.quests.eclipse === 'active') return 'Kẻ Giữ Nguyệt Thực đang chờ ở sân phía đông di tích. Khi ánh trăng đổi màu, đòn đánh sẽ rộng hơn. Né khỏi vùng cảnh báo, rồi hãy phản công.';
  if (state.quests.trail === 'done') return 'Ba dấu chân cùng dẫn tới một trái tim bóng tối. Nhận Trái tim Nguyệt Thực, chuẩn bị thuốc rồi trở lại di tích. Con có thể thuê Hộ vệ ở quán trọ trước chuyến đi.';
  if (state.quests.trail === 'ready') return 'Con đã tìm đủ ba con sói biến dị. Nộp nhiệm vụ để nhận quặng và nguyệt thảo; dùng chúng để rèn đồ, pha thuốc cho chuyến sau.';
  if (state.quests.trail === 'active') return 'Qua cổng phía bắc Rừng Vọng Nguyệt để tới Di tích Nguyệt Thực. Hạ ba con sói biến dị khác nhau rồi trở về. Tiến độ được giữ khi con rời khu hoặc lưu rồi Tiếp tục.';
  return 'Ánh trăng đã dịu lại, nhưng dấu chân khác lạ xuất hiện gần cổng phía bắc Rừng Vọng Nguyệt. Nhận Dấu chân lệch trăng nếu con muốn điều tra Di tích Nguyệt Thực.';
}

export function researcherDialogue(ctx: TemplateContext, state: GameState): string {
  const dialogue = state.quests.weaver === 'done'
    ? 'Trưởng làng đã nhận báo cáo và Tro Sương đã yên. Tín hiệu từ tháp vẫn để lại câu hỏi về nguồn Tàn Nguyệt; bạn có thể tiếp tục tự do khám phá.'
    : state.quests.weaver === 'ready'
      ? 'Kẻ Dệt Sương đã bị hạ. Hãy mang báo cáo về Trưởng làng tại thị trấn: từ trại qua di tích, rừng rồi về Tro Tàn. Tôi không nhận báo cáo cuối; bạn không cần đánh lại Boss để nộp.'
    : state.quests.weaver === 'active'
      ? 'Tới cửa tháp ở đông bắc Tro Sương. Vượt ba phòng và hạ Kẻ Dệt Sương, rồi về thị trấn nộp cho Trưởng làng. Cửa về luôn mở; dùng nhịp nghỉ sau đòn báo trước để phản công.'
    : state.quests.beacons === 'done'
      ? 'Hai khe đã khép và báo cáo đã được ghi lại. Tín hiệu dẫn về Tháp Vọng Nguyệt. Hãy nhận riêng Kẻ Dệt Sương để vào tháp; hạ hắn rồi về thị trấn báo Trưởng làng.'
    : state.quests.beacons === 'ready'
      ? 'Cả hai khe đã khép. Hãy nộp báo cáo để tôi ghi nhận kết quả và trao đủ phần thưởng cho chuyến khảo cứu.'
    : state.quests.beacons === 'active'
      ? 'Mỗi khe chỉ gọi một nhóm gồm kẻ lao và kẻ gọi sương. Điều tra bằng E, hạ cả hai, rồi trở lại khe bấm E để khép. Khe đã khép được giữ lại; nhóm ở khe dang dở sẽ bắt đầu lại khi rời khu, chết hoặc Tiếp tục.'
    : state.quests.marks === 'done'
      ? 'Ba dấu khắc đã làm lộ hai khe: một ở bãi phía bắc, một ở phía đông nam. Hãy nhận riêng nhiệm vụ Khép những khe trăng rồi điều tra từng khe. Công thức Giáp hộ ấn đã được ghi nhận. Mang 4 quặng, 2 gỗ và 1 Mảnh Tàn Nguyệt tới Thợ Rèn để chế tạo; giáp này không bắt buộc để khép khe hoặc vào tháp.'
    : state.quests.marks === 'ready'
      ? 'Bạn đã đọc đủ ba dấu khắc và hai khe đã lộ diện. Hãy nộp ghi chép trước khi nhận nhiệm vụ khép khe. Công thức Giáp hộ ấn được ghi nhận cùng phần thưởng, rồi có thể mang nguyên liệu về Thợ Rèn để chế tạo.'
    : state.quests.marks === 'active'
      ? 'Đọc ba dấu khắc phía tây, bắc và đông Tro Sương bằng E, theo bất kỳ thứ tự nào rồi trở về đây. Mốc đã đọc sẽ được ghi lại; đọc lặp không cộng thêm. Khi đủ ba mốc, hệ quả của tín hiệu sẽ lộ diện.'
    : state.quests.echoes === 'done'
      ? 'Tín hiệu còn vang từ tháp cũ. Hãy nhận nhiệm vụ Dấu khắc trong sương, đọc ba dấu khắc phía tây, bắc và đông Tro Sương rồi trở về báo tôi.'
    : state.quests.echoes === 'ready'
      ? 'Bạn mang lời nhắn của Trưởng làng tới đúng nơi rồi. Những dấu khắc vẫn sáng vì một tín hiệu từ tháp cũ. Hãy nộp lời điều tra để tôi ghi lại cuộc gặp này.'
      : 'Tôi là An Nhiên, nhà khảo cứu ở trại Tro Sương. Hãy nhận lời điều tra của Trưởng làng trước khi theo tín hiệu tới đây.';
  const portrait = ctx.actions.getNpcPortrait?.('researcher');
  const researcherArt = portrait
    ? `<img class="npc-portrait" src="${escape(portrait)}" alt="" width="64" height="64" aria-hidden="true">`
    : '<span class="npc-symbol" aria-hidden="true">⌕</span>';
  return `<div class="npc-dialogue">${researcherArt}<div><p>“${escape(dialogue)}”</p><span class="dialogue-note">An Nhiên ở trại cả ngày lẫn đêm.</span></div></div>${questList(state, true, 'researcher')}<p class="quiet-note">Bạn có thể trở về trại để đọc lại chỉ dẫn nhiệm vụ.</p>`;
}

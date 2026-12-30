import type { ComponentChildren } from 'preact';
import { pointsInWords } from 'furnicrazy-core/content';
import type { News } from 'furnicrazy-core/protocol';
import type { End } from '../net/connection.ts';
import type { Action } from '../play/keys.ts';

const lasts = (seconds: number) => (seconds < 120 ? `${seconds} 秒` : `${Math.ceil(seconds / 60)} 分鐘`);
const COVERED = { whole: '完全蓋住了，沒人看得到', part: '有一部分露在外面' };
type Covered = keyof typeof COVERED;
type Key = (action: Action) => ComponentChildren;
const USED_UP = '今天玩的人太多，伺服器的流量用完了。明天早上八點以後再來。';

export const zh = {
  game: '傢俱瘋',
  editorTitle: '傢俱瘋：畫房子',
  description: '你是一件假傢俱。混在真的裡面，別被認出來。最多 8 個人，打開連結就能玩。',
  you: '你',
  somebody: '有人',
  /** For whoever gives no name. */
  player: '玩家',
  computer: (number: string) => `電腦 ${number}`,
  points: (n: number) => `${n} 分`,
  /** Between facts in one line. */
  between: '・',
  leave: '離開',
  toWorkshop: '回後台',
  attack: '攻擊',
  skill: '特殊攻擊',

  entry: {
    lead: '你是一件假傢俱。混在真的裡面，別被認出來。',
    ends: {
      full: '這個房間已經滿了。',
      unknown_room: '找不到這個房間，可能已經關了。檢查代碼，或開一個新的。',
      removed: '房主請你離開了這個房間。',
      started: '這個房間正在對戰，等這場結束再加入。',
      replaced: '你在另一個分頁打開了同一個位置，這裡已經斷開。',
      restarting: '伺服器剛剛更新，請重新開房間。',
      version: '遊戲更新了，請重新整理頁面。',
      bad: '連線出了問題，請再試一次。',
      busy: '現在同時在線上的人太多，過一會兒再試。',
      idle: '你很久沒有動作，位子先讓給別人了。想玩的話，再加入一次。',
      used_up: USED_UP,
      updating: '伺服器正在更新，過幾分鐘再試。',
      unreachable: '連不上伺服器。檢查網路後再試一次。',
    } satisfies Record<End, string> as Record<End, string>,
    returning: '正在回到房間裡你的位置…',
    waking: '正在叫醒伺服器，可能要等一到兩分鐘。',
    name: '你的名字',
    code: '房間代碼',
    codeHint: '有代碼才填',
    wrongCode: '房間代碼是 5 個字，沒有 0、1、I、L、O。檢查一下，或清掉它來開新房間。',
    join: (code: string) => `加入 ${code}`,
    newRoom: '開新房間',
    practise: '自己練習',
    practiceSettings: '練習時的玩法和房子',
    drawHouse: '畫自己的房子',
    workshop: '傢俱後台',
    badHouse: '你畫的房子現在不能用來練習，多半是擺不下傢俱。請到「畫自己的房子」看哪裡要改。',
    noPractice: '練習沒有開始成功，請再試一次。',
    noPicture: '這個瀏覽器畫不出立體畫面。請更新瀏覽器、打開硬體加速，或換一台手機、電腦。',
  },

  retrying: '連線斷了，正在接回去…',
  /** What is told among the lines of the chat. */
  news: {
    said(news: News) {
      switch (news.id) {
        case 'removed':
          return `房主請${news.name}離開了。房間代碼換成 ${news.room}，還沒進來的人要用新的連結。`;
        case 'no_floor':
          return '這間房子擺不下大家的傢俱。請把擺放區加大，或換一間房子。';
        case 'not_begun':
          return '對戰沒有開始成功，請再試一次。';
        case 'used_up':
          return USED_UP;
        case 'too_slow':
          return '這間房子太複雜，伺服器算不過來，所以動作會變慢。牆、樓梯和物件少一點就會正常。';
      }
    },
    decoy: '這件是真的傢俱，打不壞，只會被推開。會長眼睛的才是對手。',
    /** For a match without a limit: other rooms wait for their turn, or, with null, none does any more. */
    limit: (seconds: number | null) => (seconds === null ? '沒有別的房間在排隊了，這一場又不限時了。' : `有別的房間在排隊，這一場最多再打 ${lasts(seconds)}。`),
    /** `points`: those that the reader gets for it. `left` is null where nobody is ever out. */
    out: (name: string, isYou: boolean, points: number | null, left: number | null) =>
      `${points !== null ? `你打壞了${name}，加 ${points} 分` : `${isYou ? '你' : name}被打壞了`}${left === null ? '' : `，剩下 ${left} 個`}`,
  },

  results: {
    youWon: '你贏了！',
    won: (name: string) => `${name}贏了`,
    youTied: '你並列第一！',
    tied: (names: string[]) => `${names.join('、')}並列第一`,
    manyTied: (n: number) => `${n} 個人並列第一`,
    isYou: '（你）',
    broke: (n: number) => `打壞 ${n} 個`,
    unbroken: '整場沒壞過',
    survived: '活到最後',
    broken: '被打壞了',
    again: '再練習一次',
    toLobby: '回等待室',
    waitForHost: (host: string) => `等 ${host} 帶大家回等待室，最慢一分鐘會自己回去。`,
    toStart: '回首頁',
  },

  lobby: {
    room: '房間',
    copied: '已複製',
    copy: '複製邀請連結',
    byHand: '瀏覽器不讓網頁複製，請自己選取：',
    host: '房主',
    offline: '離線',
    ready: '好了',
    choosing: '還在選',
    queue: (ahead: number, seconds: number | null) =>
      `伺服器一次只跑得動幾場，現在都在玩。${ahead > 0 ? `前面還有 ${ahead} 個房間。` : ''}輪到你們會自動開始${seconds === null ? '。' : `，最慢再等 ${lasts(seconds)}。`}`,
    removeNamed: (name: string) => `請${name}離開`,
    sure: '確定？',
    remove: '請離開',
    youAnd: '你・',
    free: '空位',
    takeOut: '拿掉',
    putIn: '放電腦',
    fill: '空位都放電腦',
    clear: '電腦都拿掉',
    tooFew: '至少要兩個才能開始。把連結傳給朋友，或點空位放電腦。',
    waitingFor: (names: string[]) => `還在等 ${names.join('、')}`,
    someAway: (names: string[]) => `在線上的人都好了。${names.join('、')}離線中，剛斷線的可以一起開始。`,
    allReady: '大家都好了。',
    players: (here: number, most: number) => `玩家 ${here}／${most}`,
    signIn: '到傢俱後台登入',
    otherNumbers: '這個房間用的不是正式的數值，傢俱可能跟平常不一樣。',
    secret: '選了什麼只有你自己看得到。',
    stay: '先不要開始',
    start: '開始',
    notYet: '再等一下',
    iAmReady: '準備好了',
    chat: '聊天',
  },

  picker: '你要當哪一件傢俱',
  settings: {
    ownNumbersAbout: '不是正式的數值，只有這個房間用。',
    myNumbers: '我調的數值',
    extras: '玩法',
    basic: (name: string, about: string) => `${name}：${about}上面的可以加進來，一起開也行。`,
    extra: (name: string, about: string) => `${name}：${about}`,
    failed: '傳不上去，請再試一次。',
    checking: '檢查中…',
    houseFile: '用自己的房子檔案',
    numbersFile: '用自己的數值檔案',
    refused: '不能用：',
    useDrawn: (name: string) => `用我畫的「${name}」`,
    draw: '畫一間自己的房子',
    bringAgain: '我調的數值又改過了，重新帶入',
    useNumbers: (n: number) => `用我調的數值（改了 ${n} 項）`,
    tune: '調傢俱的數值',
  },
  houses: {
    title: '房子',
    sources: '房間格局的出處',
    sourcesAbout: '下面這些房子照公開的平面圖改成。通道和房間放寬了，也有增減。',
    colon: '：',
    stop: '。',
    suits: (least: number, most: number) => `適合 ${least}～${most} 人`,
    area: (n: number) => `${n} 平方公尺`,
    storeys: (n: number) => `${n} 層樓`,
    random: '隨機',
    randomAbout: '每一場換一間。',
    randomFacts: (n: number) => `從 ${n} 間裡照人數挑`,
    ownAbout: '自己畫的房子。',
    ownFacts: '自己畫的',
  },

  chat: {
    title: '聊天',
    talk: '說話',
    hint: '說點什麼，按 Enter 送出',
    field: '聊天內容',
    tooFast: '說得太快了，還沒有送出。等一下再按 Enter。',
    cutOff: '連線斷了，還沒有送出。接回來再按 Enter。',
  },
  keysAndSound: '按鍵和聲音',
  sound: '聲音',
  volume: '音量',
  keys: {
    actions: {
      up: '往上',
      down: '往下',
      left: '往左',
      right: '往右',
      attack: '攻擊',
      skill: '特殊攻擊',
      jump: '跳',
      use: '特殊行為',
      hide: '躲回去',
    } satisfies Record<Action, string> as Record<Action, string>,
    names: { Space: '空白鍵', ShiftLeft: '左 Shift', ShiftRight: '右 Shift', ControlLeft: '左 Ctrl', ControlRight: '右 Ctrl' } as Record<string, string>,
    numpad: '數字鍵 ',
    press: '按一個鍵…',
    reset: '全部改回預設',
  },
  fullScreen: {
    enter: '全螢幕',
    leave: '離開全螢幕',
    title: '全螢幕玩',
    why: 'iPhone 和 iPad 的瀏覽器不讓網頁自己變成全螢幕，加入主畫面就可以：',
    steps: ['用 Safari 打開這一頁，按「分享」（方框加向上的箭頭）。', '往下找到「加入主畫面」，按「加入」。', '以後從主畫面的「傢俱瘋」打開，就沒有網址列。'],
    note: '第一次打開要重新填名字。朋友傳來的連結會用瀏覽器打開，想用全螢幕玩，就在「房間代碼」填他的代碼。',
  },

  match: {
    openDoor: '開門',
    closeDoor: '關門',
    repairing: (seconds: number) => `維修中，${seconds} 秒後在別的地方復活`,
    outStoreys: '你被打壞了。移動可以看其他人，跳可以看另一層樓。',
    out: '你被打壞了。移動可以看其他人。',
    seen: '現身中，大家都看得到你的眼睛',
    hidden: '躲藏中，看起來跟真傢俱一樣',
    hiddenBeneath: (cover: Covered) => `躲在底下，${COVERED[cover]}`,
    dizzy: '暈倒了，動不了',
    hiding: '正在躲回去，別動',
    pulling: '正在拉門，放開才看得到後面',
    diving: '可以鑽到別的傢俱底下，時間到就躲在那裡',
    divingBeneath: (cover: Covered) => `在底下，${COVERED[cover]}`,
    beneath: (cover: Covered) => `在底下，眼睛還開著，${COVERED[cover]}`,
    safeHidden: (seconds: number) => `躲好了，再閃 ${seconds} 秒就跟真傢俱一樣`,
    safe: (seconds: number) => `修好了！${seconds} 秒內打不壞，可以走動、躲和拉門，還不能攻擊`,
    leaveSure: '傢俱會壞掉，真的離開',
    turnPhone: '把手機轉成橫的，看得比較清楚。',
    uprightIsFine: '直的也可以',
    menu: '選單',
    stay: '留在房間',
    entering: '正在走進房子…',
    trying: '試玩你調的數值',
    left: (n: number) => `剩下 ${n} 個玩家`,
    timeUp: '時間到，正在算分…',
    holdDoor: (key: string, verb: string, isPulling: boolean) => `按住 ${key} ${verb}，放開就停${isPulling ? '，方向鍵可以換方向' : ''}`,
    jump: '跳',
    hide: '躲',
    /** On a round button. */
    shortAttack: '攻擊',
    shortSkill: '特殊',
    again: '再來一次',
  },

  howTo: {
    title: '怎麼玩',
    aim: '你是一件假傢俱，混在一屋子一樣的真傢俱裡，要找出其他玩家打壞他們。',
    points: (mode: Parameters<typeof pointsInWords>[0]) =>
      `${mode.seconds !== null ? `一場 ${mode.seconds < 120 ? `${mode.seconds} 秒` : `${mode.seconds / 60} 分鐘`}。` : ''}${pointsInWords(mode)}`,
    eyes: '一動就會長出眼睛，看得到你的人都會發現。',
    /** `seconds` is null where nobody but the host knows. */
    hide: (key: Key | null, seconds: number | null): ComponentChildren => (
      <>
        停下來{key ? <>按 {key('hide')}</> : '按「躲」'}，{seconds === null ? '過一會兒' : `${seconds} 秒`}
        後又跟真的一樣。中途移動或被打到就要重來。
      </>
    ),
    decoys: '真傢俱打不壞，只會被推開。玩家是假傢俱，打中一下就壞，你也一樣。',
    remember: '記住每個房間有什麼。東西不見了，或突然多了一個，那就是人。',
    touch: '手機橫著拿。左手拇指放在畫面左邊移動，右邊的按鈕是攻擊、特殊攻擊、跳和躲。',
    keys: (key: Key): ComponentChildren => (
      <>
        移動 {key('up')} {key('down')} {key('left')} {key('right')}　攻擊 {key('attack')}　特殊攻擊 {key('skill')}　跳 {key('jump')}　拉門 {key('use')}
      </>
    ),
    edge: '視野的邊緣會慢慢變暗，東西也是一點一點露出來。',
    high: '站在高的地方，低處的人打不到你。',
    fall: (metres: number, seconds: number) => `從 ${metres} 公尺以上掉下來會暈 ${seconds} 秒，壓到人的話，對方也會暈。`,
    fallSomewhere: '從太高的地方掉下來會暈，壓到人的話，對方也會暈。',
    doors: '拉門要一直按著，放開就停，可以只開一點點。拉的時候看不到門後面，放開才看得到。',
  },

  editor: {
    mine: '我的房子',
    lists: { surfaces: '地板', walls: '牆', objects: '東西', stairs: '樓梯', zones: '擺放區' },
    climbs: { north: '往上', east: '往右', south: '往下', west: '往左' },
    floor: (id: string) => `地板 ${id}`,
    onTop: (name: string) => `${name} 上面`,
    across: '左右',
    down: '上下',
    length: '長度',
    turn: '轉 90 度',
    area: ['左邊', '上邊', '寬', '深'],
    look: '樣子',
    steps: '階數',
    climb: '往哪邊爬',
    from: '從',
    to: '到',
    on: '放在',
    most: '最多幾件',
    addWay: '加通道',
    addDoor: '加拉門',
    closeAll: '把開口都補起來',
    wallTooShort: (needed: number) => `這面牆不夠長，至少要 ${needed} 公分的空間。`,
    notWhole: '這個房子檔案不完整，沒有打開。',
    name: '房子的名字',
    undo: '復原',
    remove: '刪除選到的',
    startFrom: '從現有的房子開始',
    changedName: (name: string) => `${name}（改）`,
    open: '開檔案',
    save: '存成檔案',
    toGame: '回遊戲',
    fine: '可以玩了。',
    kept: (name: string) => `已經存在這個瀏覽器裡，回遊戲就能選「${name}」。`,
    notKept: '改任何東西，就會存在這個瀏覽器裡。',
    notFine: '還不能玩：',
    noRoom: '這個瀏覽器存不下，關掉就沒了。請按「存成檔案」。',
    whole: '整間房子',
    width: '寬',
    depth: '深',
    hint: '點房子裡的東西可以選它，拖著就能移動。',
    storey: (n: number) => `${n} 樓`,
    add: '加東西',
  },
  /** What is wrong with a house, for whoever draws one. */
  houseProblems: {
    notAFile: () => '這不是房子檔案。',
    tooLarge: (most: string) => `檔案太大，最多 ${most} KB。`,
    usedTwice: (id: string) => `「${id}」這個代號用了兩次。`,
    outside: (id: string) => `「${id}」超出房子外面。`,
    zoneOverlaps: (id: string, other: string) => `擺放區「${id}」壓到了「${other}」。`,
    zoneOff: (id: string, on: string) => `擺放區「${id}」要完整放在「${on}」上面。`,
    steep: (id: string, is: string, most: string) => `樓梯「${id}」每階 ${is} 公分，最多 ${most} 公分，請增加階數。`,
    stairsShort: (id: string, to: string) => `樓梯「${id}」的最高一階沒有接到「${to}」。`,
    stairsOff: (id: string, on: string) => `樓梯「${id}」要完整放在「${on}」上面。`,
    stairsNowhere: (id: string) => `樓梯「${id}」連到不存在的地方。`,
    stairsDown: (id: string) => `樓梯「${id}」的終點要比起點高。`,
    opening: (id: string) => `牆「${id}」的開口超出牆，或跟別的開口重疊。`,
    slanted: (id: string) => `牆「${id}」要是水平或垂直的。`,
    size: (id: string) => `「${id}」不能是這個大小。`,
    noFloor: (players: string) => `擺不下 ${players} 個玩家的傢俱，請加大擺放區。`,
    complicated: () => '牆、樓梯和物件太多，或是擠在同一個地方，伺服器算不過來。請減少一些，或分散一點。',
    look: (id: string) => `「${id}」的樣子遊戲裡沒有。`,
    number: (id: string) => `「${id}」有數字太大、太小或不對。`,
    houseSize: () => '房子的寬或深太大或太小。',
    noZone: () => '至少要有一個擺放區，傢俱才有地方放。',
    noSurface: () => '至少要有一塊地板。',
    more: (n: string) => `還有 ${n} 個問題。`,
    tooMany: () => '傳得太快了，等幾秒再試。',
    refused: () => '伺服器沒有接受。只有房主在等待室裡可以換。',
  },
};
export type Words = typeof zh;

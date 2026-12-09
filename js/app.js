import {
  getLocalDateStr,
  createDefaultCard,
  isLeech,
  previewIntervals,
  reviewCard,
  buildStudyQueue,
  getCardStatusCategory
} from './srs.js';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  loadAllProgress,
  saveCardProgress,
  deleteCardProgress,
  loadAllNotes,
  saveNote,
  loadAllDailyLogs,
  saveDailyLog,
  exportBackup,
  importBackup,
  clearAllData
} from './storage.js';
import { speakText, stopSpeaking } from './tts.js';

// SVG icons helper (minimal crisp strokes, no emojis)
const ICONS = {
  volume: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>',
  star: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>',
  starFilled: '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>',
  note: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>',
  bury: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>',
  suspend: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>',
  undo: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 14 4 9 9 4"></polyline><path d="M20 20v-7a4 4 0 0 0-4-4H4"></path></svg>',
  sun: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>',
  moon: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>',
  close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>'
};

const state = {
  words: [],
  wordsById: new Map(),
  progress: new Map(),
  notes: new Map(),
  dailyLogs: new Map(),
  settings: loadSettings(),
  tab: 'study', // 'study' | 'browse' | 'stats' | 'settings'
  studyMode: 'en2ko', // 'en2ko' | 'ko2en' | 'cloze'
  queue: [],
  counts: { learning: 0, reviewDue: 0, newQueued: 0, totalToday: 0 },
  currentItem: null,
  isFlipped: false,
  undoStack: [],
  extraNewQuota: 0,
  timerHandle: null,
  timerRemaining: 0,
  browseQuery: '',
  browseFilter: 'all',
  browseLimit: 50,
  modalWordId: null
};

// DOM Elements
const el = {
  queueSummary: document.getElementById('queue-summary'),
  modeSelect: document.getElementById('study-mode-select'),
  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  iosBanner: document.getElementById('ios-banner'),
  iosBannerClose: document.getElementById('ios-banner-close'),
  views: {
    study: document.getElementById('view-study'),
    browse: document.getElementById('view-browse'),
    stats: document.getElementById('view-stats'),
    settings: document.getElementById('view-settings')
  },
  navBtns: document.querySelectorAll('.nav-btn'),
  studyContainer: document.getElementById('study-container'),
  browseSearch: document.getElementById('browse-search'),
  browseChips: document.getElementById('browse-chips'),
  browseCount: document.getElementById('browse-count'),
  browseList: document.getElementById('browse-list'),
  browseLoadMore: document.getElementById('browse-load-more'),
  statsContent: document.getElementById('stats-content'),
  settingsContent: document.getElementById('settings-content'),
  modalBackdrop: document.getElementById('modal-backdrop'),
  modalSheet: document.getElementById('modal-sheet'),
  toast: document.getElementById('toast'),
  backupFileInput: document.getElementById('backup-file-input')
};

function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add('visible');
  clearTimeout(showToast._tid);
  showToast._tid = setTimeout(() => el.toast.classList.remove('visible'), 2200);
}

function applyTheme() {
  const theme = state.settings.theme || 'system';
  document.documentElement.setAttribute('data-theme', theme);
  const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  el.themeToggleBtn.innerHTML = isDark ? ICONS.sun : ICONS.moon;
  el.themeToggleBtn.setAttribute('aria-label', isDark ? '라이트 모드로 전환' : '다크 모드로 전환');
}

function maybeShowIosBanner() {
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const dismissed = localStorage.getItem('worddeck_ios_banner_dismissed') === '1';
  if (isIos && !isStandalone && !dismissed) {
    el.iosBanner.classList.remove('hidden');
  }
}

function getTodayLog() {
  const today = getLocalDateStr();
  return state.dailyLogs.get(today) || { date: today, newDone: 0, reviewDone: 0, totalDone: 0 };
}

function rebuildQueue(keepCurrent = false) {
  const today = getLocalDateStr();
  const todayLog = getTodayLog();
  const effectiveSettings = {
    ...state.settings,
    dailyNewLimit: (state.settings.dailyNewLimit ?? 20) + state.extraNewQuota
  };
  const { queue, counts } = buildStudyQueue(state.words, state.progress, effectiveSettings, today, todayLog);
  state.queue = queue;
  state.counts = counts;

  if (!keepCurrent) {
    state.currentItem = queue[0] || null;
    state.isFlipped = false;
  } else if (state.currentItem) {
    const updatedCard = state.progress.get(state.currentItem.word.id) || createDefaultCard(state.currentItem.word.id);
    state.currentItem = { word: state.currentItem.word, card: updatedCard };
  }
  updateHeaderSummary();
}

function updateHeaderSummary() {
  if (!state.words.length) {
    el.queueSummary.textContent = '불러오는 중...';
    return;
  }
  const { newQueued, reviewDue, learning, totalToday } = state.counts;
  el.queueSummary.textContent = totalToday > 0
    ? `오늘 ${totalToday}장 (새 ${newQueued} · 복습 ${reviewDue + learning})`
    : '오늘 학습 완료';
}

function stopFocusTimer() {
  if (state.timerHandle) {
    clearInterval(state.timerHandle);
    state.timerHandle = null;
  }
}

function startFocusTimer() {
  stopFocusTimer();
  const sec = Number(state.settings.focusTimerSec || 0);
  if (sec <= 0 || state.isFlipped || !state.currentItem) return;

  state.timerRemaining = sec * 10; // 100ms ticks
  const totalTicks = sec * 10;

  state.timerHandle = setInterval(() => {
    state.timerRemaining -= 1;
    const fill = document.getElementById('focus-timer-fill');
    if (fill) {
      const pct = Math.max(0, (state.timerRemaining / totalTicks) * 100);
      fill.style.width = `${pct}%`;
      if (pct < 30) fill.classList.add('urgent');
    }
    if (state.timerRemaining <= 0) {
      stopFocusTimer();
      revealCard();
    }
  }, 100);
}

function makeClozeParts(sentence, targetWord) {
  const esc = targetWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Match base word or common inflections (s, es, ed, d, ing, ly, er, est)
  const stem = esc.length > 4 ? esc.slice(0, -1) : esc;
  const regex = new RegExp(`\\b(${esc}[a-z]{0,4}|${stem}[a-z]{1,5})\\b`, 'i');
  const m = sentence.match(regex);
  if (!m) {
    return { before: sentence, blank: targetWord, after: '', matched: false };
  }
  const idx = m.index;
  return {
    before: sentence.slice(0, idx),
    blank: m[0],
    after: sentence.slice(idx + m[0].length),
    matched: true
  };
}

function createIconBtn(iconHtml, label, onClick, isActive = false, extraClass = 'icon-btn') {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `${extraClass}${isActive ? ' active' : ''}`;
  btn.setAttribute('aria-label', label);
  btn.title = label;
  btn.innerHTML = iconHtml;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return btn;
}

function renderCardBackSections(container, wordObj, cardObj) {
  // Back Header: 1. 영단어 + 발음 듣기
  const header = document.createElement('div');
  header.className = 'back-header';
  const title = document.createElement('h2');
  title.className = 'back-word';
  title.textContent = wordObj.word;
  header.appendChild(title);
  header.appendChild(
    createIconBtn(ICONS.volume, '단어 발음 듣기', () =>
      speakText(wordObj.word, { accent: state.settings.ttsAccent, rate: state.settings.ttsRate })
    )
  );
  container.appendChild(header);

  // 2. 뜻 / 간단한 설명
  const secMeaning = document.createElement('section');
  secMeaning.className = 'card-section';
  const hMeaning = document.createElement('h3');
  hMeaning.className = 'section-heading';
  hMeaning.textContent = '뜻과 핵심 설명';
  const mMain = document.createElement('p');
  mMain.className = 'meaning-main';
  mMain.textContent = wordObj.meaning;
  const mDesc = document.createElement('p');
  mDesc.className = 'meaning-desc';
  mDesc.textContent = wordObj.simple_desc;
  secMeaning.append(hMeaning, mMain, mDesc);
  container.appendChild(secMeaning);

  // 3. 예문(영어) / 예문해석
  const secEx = document.createElement('section');
  secEx.className = 'card-section';
  const hEx = document.createElement('h3');
  hEx.className = 'section-heading';
  hEx.textContent = '실전 예문';
  const exList = document.createElement('div');
  exList.className = 'example-list';
  for (const ex of wordObj.examples || []) {
    const row = document.createElement('div');
    row.className = 'example-item';
    const textWrap = document.createElement('div');
    textWrap.className = 'example-text';
    const pEn = document.createElement('p');
    pEn.className = 'example-en';
    pEn.textContent = ex.en;
    const pKo = document.createElement('p');
    pKo.className = 'example-ko';
    pKo.textContent = ex.ko;
    textWrap.append(pEn, pKo);
    row.appendChild(textWrap);
    row.appendChild(
      createIconBtn(ICONS.volume, '예문 발음 듣기', () =>
        speakText(ex.en, { accent: state.settings.ttsAccent, rate: state.settings.ttsRate }),
        false,
        'mini-speak-btn'
      )
    );
    exList.appendChild(row);
  }
  secEx.append(hEx, exList);
  container.appendChild(secEx);

  // 4. 뉘앙스 자세한 해설
  const n = wordObj.nuance || {};
  const secNuance = document.createElement('section');
  secNuance.className = 'card-section';
  const hNuance = document.createElement('h3');
  hNuance.className = 'section-heading';
  hNuance.textContent = '뉘앙스 해설';
  secNuance.appendChild(hNuance);

  if (n.summary) {
    const pSum = document.createElement('p');
    pSum.className = 'nuance-summary';
    pSum.textContent = n.summary;
    secNuance.appendChild(pSum);
  }

  if (Array.isArray(n.situations) && n.situations.length) {
    const sitBlock = document.createElement('div');
    sitBlock.className = 'nuance-subblock';
    const lbl = document.createElement('p');
    lbl.className = 'nuance-sublabel';
    lbl.textContent = '주로 쓰는 상황';
    const ul = document.createElement('ul');
    ul.className = 'clean-list';
    for (const s of n.situations) {
      const li = document.createElement('li');
      li.textContent = s;
      ul.appendChild(li);
    }
    sitBlock.append(lbl, ul);
    secNuance.appendChild(sitBlock);
  }

  if (Array.isArray(n.collocations) && n.collocations.length) {
    const colBlock = document.createElement('div');
    colBlock.className = 'nuance-subblock';
    const lbl = document.createElement('p');
    lbl.className = 'nuance-sublabel';
    lbl.textContent = '자주 쓰는 표현·숙어';
    const list = document.createElement('div');
    list.className = 'collocation-list';
    for (const c of n.collocations) {
      const item = document.createElement('div');
      item.className = 'collocation-item';
      const exprSpan = document.createElement('span');
      exprSpan.className = 'collocation-expr';
      exprSpan.textContent = c.expr;
      const koSpan = document.createElement('span');
      koSpan.className = 'collocation-ko';
      koSpan.textContent = ` — ${c.ko}`;
      item.append(exprSpan, koSpan);
      list.appendChild(item);
    }
    colBlock.append(lbl, list);
    secNuance.appendChild(colBlock);
  }

  if (n.caution) {
    const caution = document.createElement('div');
    caution.className = 'caution-note';
    caution.textContent = `주의: ${n.caution}`;
    secNuance.appendChild(caution);
  }
  container.appendChild(secNuance);

  // 5. 단어 변형 (명사·형용사 등)
  const secDeriv = document.createElement('section');
  secDeriv.className = 'card-section';
  const hDeriv = document.createElement('h3');
  hDeriv.className = 'section-heading';
  hDeriv.textContent = '단어 변형';
  secDeriv.appendChild(hDeriv);

  const derivs = wordObj.derivatives || [];
  if (derivs.length) {
    const dList = document.createElement('div');
    dList.className = 'deriv-list';
    for (const d of derivs) {
      const item = document.createElement('div');
      item.className = 'deriv-item';
      const left = document.createElement('div');
      const top = document.createElement('div');
      const dw = document.createElement('span');
      dw.className = 'deriv-word';
      dw.textContent = d.word;
      const dm = document.createElement('span');
      dm.className = 'deriv-meaning';
      dm.textContent = d.meaning;
      top.append(dw, dm);

      const ex = document.createElement('p');
      ex.className = 'deriv-ex';
      ex.textContent = `${d.example_en} (${d.example_ko})`;
      left.append(top, ex);
      item.appendChild(left);
      item.appendChild(
        createIconBtn(ICONS.volume, `${d.word} 발음 듣기`, () =>
          speakText(`${d.word}. ${d.example_en}`, { accent: state.settings.ttsAccent, rate: state.settings.ttsRate }),
          false,
          'mini-speak-btn'
        )
      );
      dList.appendChild(item);
    }
    secDeriv.appendChild(dList);
  } else {
    const none = document.createElement('p');
    none.className = 'meaning-desc';
    none.textContent = '주요 파생 변형 없이 표제어 중심으로 익히면 됩니다.';
    secDeriv.appendChild(none);
  }
  container.appendChild(secDeriv);

  // 6. 반의어
  const secAnt = document.createElement('section');
  secAnt.className = 'card-section';
  const hAnt = document.createElement('h3');
  hAnt.className = 'section-heading';
  hAnt.textContent = '반의어';
  secAnt.appendChild(hAnt);

  const ants = wordObj.antonyms || [];
  if (ants.length) {
    const row = document.createElement('div');
    row.className = 'antonym-row';
    for (const a of ants) {
      const chip = document.createElement('span');
      chip.className = 'antonym-chip';
      const aw = document.createElement('span');
      aw.className = 'antonym-word';
      aw.textContent = a.word;
      const ak = document.createElement('span');
      ak.className = 'antonym-ko';
      ak.textContent = a.meaning;
      chip.append(aw, ak);
      row.appendChild(chip);
    }
    secAnt.appendChild(row);
  } else {
    const none = document.createElement('p');
    none.className = 'meaning-desc';
    none.textContent = '직접 대응되는 반의어가 없는 단어입니다.';
    secAnt.appendChild(none);
  }
  container.appendChild(secAnt);

  // Personal note if present
  const noteObj = state.notes.get(wordObj.id);
  if (noteObj && noteObj.text) {
    const secNote = document.createElement('section');
    secNote.className = 'card-section';
    const hNote = document.createElement('h3');
    hNote.className = 'section-heading';
    hNote.textContent = '내 메모';
    const box = document.createElement('div');
    box.className = 'personal-note-box';
    box.textContent = noteObj.text;
    secNote.append(hNote, box);
    container.appendChild(secNote);
  }
}

function renderStudyView() {
  stopFocusTimer();
  const container = el.studyContainer;
  container.innerHTML = '';

  if (!state.words.length) {
    const loading = document.createElement('div');
    loading.className = 'empty-state';
    loading.innerHTML = '<h2>단어장을 불러오는 중입니다</h2><p>3,009개 단어를 준비하고 있습니다.</p>';
    container.appendChild(loading);
    return;
  }

  if (!state.currentItem) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    const h2 = document.createElement('h2');
    h2.textContent = '오늘 목표 학습을 모두 마쳤습니다';
    const p = document.createElement('p');
    const todayLog = getTodayLog();
    p.textContent = `오늘 총 ${todayLog.totalDone || 0}장을 복습했습니다. 내일 복습 일정이 자동으로 이어집니다.`;
    const btnRow = document.createElement('div');
    btnRow.className = 'btn-row';

    if (state.counts.totalNewPool > 0) {
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'primary-btn';
      moreBtn.textContent = '새 카드 10개 더 학습하기';
      moreBtn.addEventListener('click', () => {
        state.extraNewQuota += 10;
        rebuildQueue(false);
        renderStudyView();
        showToast('새 카드 10개를 추가했습니다.');
      });
      btnRow.appendChild(moreBtn);
    }

    const statsBtn = document.createElement('button');
    statsBtn.type = 'button';
    statsBtn.className = 'secondary-btn';
    statsBtn.textContent = '학습 통계 보기';
    statsBtn.addEventListener('click', () => switchTab('stats'));
    btnRow.appendChild(statsBtn);

    empty.append(h2, p, btnRow);
    container.appendChild(empty);
    return;
  }

  const { word: w, card } = state.currentItem;

  // Toolbar
  const toolbar = document.createElement('div');
  toolbar.className = 'study-toolbar';

  const metaLeft = document.createElement('div');
  metaLeft.className = 'study-meta-left';

  if (card.history && card.history.length) {
    const dots = document.createElement('div');
    dots.className = 'history-dots';
    dots.title = '이전 평가 기록';
    for (const r of card.history.slice(-6)) {
      const dot = document.createElement('span');
      dot.className = `history-dot r${r}`;
      dots.appendChild(dot);
    }
    metaLeft.appendChild(dots);
  }

  if (isLeech(card)) {
    const leech = document.createElement('span');
    leech.className = 'leech-tag';
    leech.textContent = `취약 (${card.lapses}회 틀림)`;
    metaLeft.appendChild(leech);
  }

  const actions = document.createElement('div');
  actions.className = 'study-actions';
  actions.appendChild(
    createIconBtn(ICONS.volume, '발음 듣기 (A)', () =>
      speakText(w.word, { accent: state.settings.ttsAccent, rate: state.settings.ttsRate })
    )
  );
  actions.appendChild(
    createIconBtn(card.starred ? ICONS.starFilled : ICONS.star, '즐겨찾기 (S)', toggleCurrentStar, card.starred)
  );
  actions.appendChild(
    createIconBtn(ICONS.note, '메모 작성/수정', () => openNoteModal(w.id), state.notes.has(w.id))
  );
  actions.appendChild(
    createIconBtn(ICONS.bury, '오늘 건너뛰기 (묻어두기)', buryCurrentCard)
  );
  actions.appendChild(
    createIconBtn(ICONS.suspend, '단어장 복습에서 제외 (일시정지)', suspendCurrentCard)
  );
  if (state.undoStack.length > 0) {
    actions.appendChild(createIconBtn(ICONS.undo, '직전 평가 되돌리기 (Z)', undoLastReview));
  }

  toolbar.append(metaLeft, actions);
  container.appendChild(toolbar);

  // Optional Focus Timer Bar
  if (Number(state.settings.focusTimerSec || 0) > 0 && !state.isFlipped) {
    const track = document.createElement('div');
    track.className = 'timer-track';
    const fill = document.createElement('div');
    fill.className = 'timer-fill';
    fill.id = 'focus-timer-fill';
    track.appendChild(fill);
    container.appendChild(track);
  }

  // Flashcard Body
  const cardEl = document.createElement('article');
  cardEl.className = `flashcard${state.isFlipped ? ' showing-back' : ''}`;

  if (!state.isFlipped) {
    const front = document.createElement('div');
    front.className = 'card-front';

    if (state.studyMode === 'en2ko') {
      const wordH = document.createElement('h2');
      wordH.className = 'front-word';
      wordH.textContent = w.word;
      front.appendChild(wordH);

      const speakPill = document.createElement('button');
      speakPill.type = 'button';
      speakPill.className = 'tts-pill';
      speakPill.innerHTML = `${ICONS.volume}<span>발음 듣기</span>`;
      speakPill.addEventListener('click', (e) => {
        e.stopPropagation();
        speakText(w.word, { accent: state.settings.ttsAccent, rate: state.settings.ttsRate });
      });
      front.appendChild(speakPill);
    } else if (state.studyMode === 'ko2en') {
      const lbl = document.createElement('p');
      lbl.className = 'front-prompt-label';
      lbl.textContent = '이 뜻에 해당하는 영단어를 떠올려 보세요';
      const mH = document.createElement('h2');
      mH.className = 'front-meaning';
      mH.textContent = w.meaning;
      const desc = document.createElement('p');
      desc.className = 'front-sub';
      desc.textContent = w.simple_desc;
      front.append(lbl, mH, desc);
    } else if (state.studyMode === 'cloze') {
      const lbl = document.createElement('p');
      lbl.className = 'front-prompt-label';
      lbl.textContent = '빈칸에 들어갈 알맞은 단어를 떠올려 보세요';
      const firstEx = (w.examples && w.examples[0]) || { en: w.word, ko: w.meaning };
      const parts = makeClozeParts(firstEx.en, w.word);
      const sentP = document.createElement('p');
      sentP.className = 'front-cloze-sentence';
      if (parts.matched) {
        sentP.append(document.createTextNode(parts.before));
        const blankSpan = document.createElement('span');
        blankSpan.className = 'cloze-blank';
        blankSpan.textContent = '_____';
        sentP.append(blankSpan, document.createTextNode(parts.after));
      } else {
        sentP.textContent = `${firstEx.en}`;
      }
      const koHint = document.createElement('p');
      koHint.className = 'front-sub';
      koHint.textContent = parts.matched ? firstEx.ko : `${firstEx.ko} (힌트: ${w.meaning})`;
      front.append(lbl, sentP, koHint);
    }

    cardEl.appendChild(front);
    cardEl.addEventListener('click', () => revealCard());

    if (state.settings.ttsAutoPlay && state.studyMode === 'en2ko') {
      speakText(w.word, { accent: state.settings.ttsAccent, rate: state.settings.ttsRate });
    }
  } else {
    renderCardBackSections(cardEl, w, card);
  }

  attachSwipeHandlers(cardEl);
  container.appendChild(cardEl);

  // Bottom Dock
  const dock = document.createElement('div');
  dock.className = 'study-dock';

  if (!state.isFlipped) {
    const revBtn = document.createElement('button');
    revBtn.type = 'button';
    revBtn.className = 'reveal-btn';
    revBtn.textContent = '정답 보기';
    revBtn.addEventListener('click', revealCard);
    dock.appendChild(revBtn);
  } else {
    const intervals = previewIntervals(card);
    const grid = document.createElement('div');
    grid.className = 'rating-grid';
    const defs = [
      { key: 'again', label: '다시', keyHint: '1' },
      { key: 'hard', label: '어려움', keyHint: '2' },
      { key: 'good', label: '알맞음', keyHint: '3' },
      { key: 'easy', label: '쉬움', keyHint: '4' }
    ];
    for (const d of defs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `rate-btn ${d.key}`;
      btn.dataset.rating = d.key;
      const lbl = document.createElement('span');
      lbl.className = 'rate-label';
      lbl.textContent = d.label;
      const iv = document.createElement('span');
      iv.className = 'rate-interval';
      iv.textContent = intervals[d.key];
      btn.append(lbl, iv);
      btn.addEventListener('click', () => rateCurrentCard(d.key));
      grid.appendChild(btn);
    }
    dock.appendChild(grid);
  }

  const hint = document.createElement('p');
  hint.className = 'keyboard-hint';
  hint.textContent = state.isFlipped
    ? '단축키: 1 다시 · 2 어려움 · 3 알맞음 · 4 쉬움 · A 발음 · Z 되돌리기'
    : '단축키: Space 정답 보기 · A 발음 · S 즐겨찾기';
  dock.appendChild(hint);

  container.appendChild(dock);

  if (!state.isFlipped) {
    startFocusTimer();
  }
}

function attachSwipeHandlers(cardEl) {
  let startX = 0;
  let startY = 0;
  cardEl.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });

  cardEl.addEventListener('touchend', (e) => {
    if (!state.isFlipped || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - startX;
    const dy = e.changedTouches[0].clientY - startY;
    if (Math.abs(dx) > 75 && Math.abs(dx) > Math.abs(dy) * 1.8) {
      if (dx > 0) {
        rateCurrentCard('good');
      } else {
        rateCurrentCard('again');
      }
    }
  }, { passive: true });
}

function revealCard() {
  if (!state.currentItem || state.isFlipped) return;
  stopFocusTimer();
  state.isFlipped = true;
  renderStudyView();
  if (state.settings.ttsAutoPlay && state.studyMode !== 'en2ko') {
    speakText(state.currentItem.word.word, { accent: state.settings.ttsAccent, rate: state.settings.ttsRate });
  }
}

async function rateCurrentCard(rating) {
  if (!state.currentItem) return;
  stopSpeaking();
  stopFocusTimer();

  const { word: w, card: prevCard } = state.currentItem;
  const today = getLocalDateStr();
  const prevLog = { ...getTodayLog() };
  const wasNew = prevCard.state === 'new';

  state.undoStack.push({
    wordId: w.id,
    prevCard: state.progress.has(w.id) ? { ...prevCard } : null,
    prevLog
  });
  if (state.undoStack.length > 25) state.undoStack.shift();

  const nextCard = reviewCard(prevCard, rating);
  state.progress.set(w.id, nextCard);
  await saveCardProgress(nextCard);

  const nextLog = {
    date: today,
    newDone: prevLog.newDone + (wasNew ? 1 : 0),
    reviewDone: prevLog.reviewDone + (wasNew ? 0 : 1),
    totalDone: (prevLog.totalDone || 0) + 1
  };
  state.dailyLogs.set(today, nextLog);
  await saveDailyLog(nextLog);

  rebuildQueue(false);
  renderStudyView();
}

async function undoLastReview() {
  const last = state.undoStack.pop();
  if (!last) return;
  stopSpeaking();

  if (last.prevCard) {
    state.progress.set(last.wordId, last.prevCard);
    await saveCardProgress(last.prevCard);
  } else {
    state.progress.delete(last.wordId);
    await deleteCardProgress(last.wordId);
  }

  state.dailyLogs.set(last.prevLog.date, last.prevLog);
  await saveDailyLog(last.prevLog);

  rebuildQueue(false);
  // Put undone word right back at front if it isn't
  const wordObj = state.wordsById.get(last.wordId);
  if (wordObj) {
    const cardObj = state.progress.get(last.wordId) || createDefaultCard(last.wordId);
    state.currentItem = { word: wordObj, card: cardObj };
    state.isFlipped = false;
  }
  renderStudyView();
  showToast('직전 평가를 되돌렸습니다.');
}

async function toggleCurrentStar() {
  if (!state.currentItem) return;
  const { word: w, card } = state.currentItem;
  const updated = { ...card, starred: !card.starred };
  state.progress.set(w.id, updated);
  await saveCardProgress(updated);
  rebuildQueue(true);
  renderStudyView();
  showToast(updated.starred ? '즐겨찾기에 추가했습니다.' : '즐겨찾기를 해제했습니다.');
}

async function buryCurrentCard() {
  if (!state.currentItem) return;
  const { word: w, card } = state.currentItem;
  const updated = { ...card, buriedUntil: getLocalDateStr() };
  state.progress.set(w.id, updated);
  await saveCardProgress(updated);
  rebuildQueue(false);
  renderStudyView();
  showToast('오늘 학습에서 건너뛰었습니다.');
}

async function suspendCurrentCard() {
  if (!state.currentItem) return;
  const { word: w, card } = state.currentItem;
  const updated = { ...card, suspended: true };
  state.progress.set(w.id, updated);
  await saveCardProgress(updated);
  rebuildQueue(false);
  renderStudyView();
  showToast('단어를 일시정지했습니다. 탐색 탭에서 해제할 수 있습니다.');
}

// Modal: Personal Note Editor
function openNoteModal(wordId) {
  const w = state.wordsById.get(wordId);
  if (!w) return;
  const existing = state.notes.get(wordId)?.text || '';

  el.modalSheet.innerHTML = '';
  const header = document.createElement('div');
  header.className = 'modal-header';
  const title = document.createElement('h3');
  title.className = 'modal-title';
  title.textContent = `${w.word} — 개인 메모`;
  header.append(title, createIconBtn(ICONS.close, '닫기', closeModal));

  const textarea = document.createElement('textarea');
  textarea.className = 'note-textarea';
  textarea.placeholder = '나만의 암기 팁, 연상법, 자주 헷갈리는 뜻 등을 자유롭게 적어두세요.';
  textarea.value = existing;

  const footer = document.createElement('div');
  footer.className = 'modal-footer';
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'secondary-btn';
  cancelBtn.textContent = '취소';
  cancelBtn.addEventListener('click', closeModal);

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'primary-btn';
  saveBtn.textContent = '메모 저장';
  saveBtn.addEventListener('click', async () => {
    const saved = await saveNote(wordId, textarea.value);
    if (saved) {
      state.notes.set(wordId, saved);
    } else {
      state.notes.delete(wordId);
    }
    closeModal();
    if (state.tab === 'study') renderStudyView();
    showToast('메모를 저장했습니다.');
  });

  footer.append(cancelBtn, saveBtn);
  el.modalSheet.append(header, textarea, footer);
  el.modalBackdrop.classList.remove('hidden');
  textarea.focus();
}

// Modal: Word Detail (from Browse / Stats)
function openWordDetailModal(wordId) {
  const w = state.wordsById.get(wordId);
  if (!w) return;
  const card = state.progress.get(wordId) || createDefaultCard(wordId);

  el.modalSheet.innerHTML = '';
  const header = document.createElement('div');
  header.className = 'modal-header';
  const title = document.createElement('h3');
  title.className = 'modal-title';
  title.textContent = `단어 상세 (#${w.id})`;

  const rightBtns = document.createElement('div');
  rightBtns.className = 'study-actions';
  rightBtns.appendChild(
    createIconBtn(card.starred ? ICONS.starFilled : ICONS.star, '즐겨찾기', async () => {
      const updated = { ...card, starred: !card.starred };
      state.progress.set(w.id, updated);
      await saveCardProgress(updated);
      openWordDetailModal(w.id);
      if (state.tab === 'browse') renderBrowseView();
    }, card.starred)
  );
  rightBtns.appendChild(
    createIconBtn(ICONS.note, '메모 편집', () => openNoteModal(w.id), state.notes.has(w.id))
  );
  rightBtns.appendChild(createIconBtn(ICONS.close, '닫기', closeModal));
  header.append(title, rightBtns);

  const body = document.createElement('div');
  renderCardBackSections(body, w, card);

  const footer = document.createElement('div');
  footer.className = 'modal-footer';
  footer.style.marginTop = '16px';

  const suspBtn = document.createElement('button');
  suspBtn.type = 'button';
  suspBtn.className = 'secondary-btn';
  suspBtn.textContent = card.suspended ? '일시정지 해제' : '복습에서 제외';
  suspBtn.addEventListener('click', async () => {
    const updated = { ...card, suspended: !card.suspended };
    state.progress.set(w.id, updated);
    await saveCardProgress(updated);
    rebuildQueue(false);
    openWordDetailModal(w.id);
    if (state.tab === 'browse') renderBrowseView();
    showToast(updated.suspended ? '일시정지 처리되었습니다.' : '일시정지가 해제되었습니다.');
  });

  const studyNowBtn = document.createElement('button');
  studyNowBtn.type = 'button';
  studyNowBtn.className = 'primary-btn';
  studyNowBtn.textContent = '이 카드 바로 학습';
  studyNowBtn.addEventListener('click', () => {
    closeModal();
    state.currentItem = { word: w, card };
    state.isFlipped = false;
    switchTab('study');
  });

  footer.append(suspBtn, studyNowBtn);
  el.modalSheet.append(header, body, footer);
  el.modalBackdrop.classList.remove('hidden');
}

function closeModal() {
  el.modalBackdrop.classList.add('hidden');
  el.modalSheet.innerHTML = '';
}

// Browse View
function getFilteredWords() {
  const q = state.browseQuery.trim().toLowerCase();
  const f = state.browseFilter;
  const now = Date.now();

  return state.words.filter((w) => {
    const c = state.progress.get(w.id);
    if (f === 'due') {
      if (!c || c.suspended || c.state === 'new' || c.due > now) return false;
    } else if (f === 'new') {
      if (c && c.state !== 'new') return false;
    } else if (f === 'learned') {
      if (!c || c.state === 'new' || c.suspended) return false;
    } else if (f === 'leech') {
      if (!isLeech(c)) return false;
    } else if (f === 'starred') {
      if (!c || !c.starred) return false;
    } else if (f === 'suspended') {
      if (!c || !c.suspended) return false;
    }

    if (!q) return true;
    if (w.word.toLowerCase().includes(q)) return true;
    if (w.meaning.toLowerCase().includes(q)) return true;
    if (w.simple_desc.toLowerCase().includes(q)) return true;
    if ((w.nuance?.collocations || []).some((col) => col.expr.toLowerCase().includes(q) || col.ko.toLowerCase().includes(q))) {
      return true;
    }
    return false;
  });
}

function getWordBadgeLabel(card) {
  if (!card || card.state === 'new') return { text: '새 카드', cls: '' };
  if (card.suspended) return { text: '일시정지', cls: '' };
  if (isLeech(card)) return { text: `취약 · ${card.lapses}회`, cls: 'leech' };
  if (card.state === 'learning' || card.state === 'relearning') return { text: '학습 중', cls: '' };
  if (card.interval >= 21) return { text: `숙달 (${card.interval}일)`, cls: '' };
  return { text: `복습 (${card.interval}일)`, cls: '' };
}

function renderBrowseView() {
  const filtered = getFilteredWords();
  const visible = filtered.slice(0, state.browseLimit);

  el.browseCount.textContent = `검색 결과 ${filtered.length.toLocaleString()}개`;
  el.browseList.innerHTML = '';

  if (!visible.length) {
    const empty = document.createElement('div');
    empty.style.padding = '28px 16px';
    empty.style.textAlign = 'center';
    empty.style.color = 'var(--text-secondary)';
    empty.textContent = '조건에 맞는 단어가 없습니다.';
    el.browseList.appendChild(empty);
  } else {
    const frag = document.createDocumentFragment();
    for (const w of visible) {
      const card = state.progress.get(w.id);
      const badge = getWordBadgeLabel(card);
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'word-row';

      const main = document.createElement('div');
      main.className = 'word-row-main';
      const title = document.createElement('div');
      title.className = 'word-row-title';
      title.textContent = w.word;
      const mean = document.createElement('div');
      mean.className = 'word-row-meaning';
      mean.textContent = w.meaning;
      main.append(title, mean);

      const badgeEl = document.createElement('span');
      badgeEl.className = `word-row-badge${badge.cls ? ' ' + badge.cls : ''}`;
      badgeEl.textContent = badge.text;

      row.append(main, badgeEl);
      row.addEventListener('click', () => openWordDetailModal(w.id));
      frag.appendChild(row);
    }
    el.browseList.appendChild(frag);
  }

  if (filtered.length > state.browseLimit) {
    el.browseLoadMore.classList.remove('hidden');
  } else {
    el.browseLoadMore.classList.add('hidden');
  }
}

// Stats View
function computeStreak() {
  let streak = 0;
  const now = Date.now();
  const todayStr = getLocalDateStr(now);
  const todayCount = state.dailyLogs.get(todayStr)?.totalDone || 0;
  let offset = todayCount > 0 ? 0 : 1;

  while (true) {
    const dStr = getLocalDateStr(now - offset * 86400000);
    const log = state.dailyLogs.get(dStr);
    if (log && log.totalDone > 0) {
      streak += 1;
      offset += 1;
    } else {
      break;
    }
  }
  return streak;
}

function renderStatsView() {
  const container = el.statsContent;
  container.innerHTML = '';

  const todayLog = getTodayLog();
  const streak = computeStreak();

  const counts = { new: 0, learning: 0, review: 0, mastered: 0, suspended: 0 };
  const leeches = [];
  for (const w of state.words) {
    const c = state.progress.get(w.id);
    const cat = getCardStatusCategory(c);
    counts[cat] += 1;
    if (isLeech(c)) leeches.push({ word: w, card: c });
  }
  const total = Math.max(1, state.words.length);
  const learnedTotal = counts.learning + counts.review + counts.mastered;
  const masteredPct = Math.round((counts.mastered / total) * 100);

  // KPI Grid
  const kpiGrid = document.createElement('div');
  kpiGrid.className = 'stats-grid';
  const kpis = [
    { label: '오늘 복습량', value: `${todayLog.totalDone || 0}장` },
    { label: '연속 학습', value: `${streak}일` },
    { label: '누적 학습 단어', value: `${learnedTotal.toLocaleString()} / ${total.toLocaleString()}` },
    { label: '장기 숙달률 (21일+)', value: `${masteredPct}%` }
  ];
  for (const k of kpis) {
    const panel = document.createElement('div');
    panel.className = 'stat-panel';
    const lbl = document.createElement('p');
    lbl.className = 'stat-label';
    lbl.textContent = k.label;
    const val = document.createElement('p');
    val.className = 'stat-value';
    val.textContent = k.value;
    panel.append(lbl, val);
    kpiGrid.appendChild(panel);
  }
  container.appendChild(kpiGrid);

  // 12-week Heatmap
  const heatPanel = document.createElement('section');
  heatPanel.className = 'panel';
  const heatTitle = document.createElement('h3');
  heatTitle.className = 'panel-title';
  heatTitle.textContent = '최근 12주 학습 히트맵';
  heatPanel.appendChild(heatTitle);

  const heatGrid = document.createElement('div');
  heatGrid.className = 'heatmap-grid';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dayOfWeek = (today.getDay() + 6) % 7; // Mon=0..Sun=6
  const startMonday = new Date(today.getTime() - (11 * 7 + dayOfWeek) * 86400000);

  for (let wIdx = 0; wIdx < 12; wIdx++) {
    const col = document.createElement('div');
    col.className = 'heatmap-col';
    for (let dIdx = 0; dIdx < 7; dIdx++) {
      const cellDate = new Date(startMonday.getTime() + (wIdx * 7 + dIdx) * 86400000);
      const cell = document.createElement('div');
      cell.className = 'heat-cell';
      if (cellDate <= today) {
        const dStr = getLocalDateStr(cellDate.getTime());
        const cnt = state.dailyLogs.get(dStr)?.totalDone || 0;
        let lvl = '';
        if (cnt >= 60) lvl = 'l4';
        else if (cnt >= 30) lvl = 'l3';
        else if (cnt >= 10) lvl = 'l2';
        else if (cnt >= 1) lvl = 'l1';
        if (lvl) cell.classList.add(lvl);
        cell.title = `${dStr}: ${cnt}장`;
      } else {
        cell.style.opacity = '0.25';
      }
      col.appendChild(cell);
    }
    heatGrid.appendChild(col);
  }
  heatPanel.appendChild(heatGrid);

  const legend = document.createElement('div');
  legend.className = 'heatmap-legend';
  legend.innerHTML = '<span>적음</span><span class="heat-cell"></span><span class="heat-cell l1"></span><span class="heat-cell l2"></span><span class="heat-cell l3"></span><span class="heat-cell l4"></span><span>많음</span>';
  heatPanel.appendChild(legend);
  container.appendChild(heatPanel);

  // Distribution Panel
  const distPanel = document.createElement('section');
  distPanel.className = 'panel';
  const distTitle = document.createElement('h3');
  distTitle.className = 'panel-title';
  distTitle.textContent = '단어 숙달 분포';
  distPanel.appendChild(distTitle);

  const bar = document.createElement('div');
  bar.className = 'dist-bar';
  const segs = [
    { key: 'mastered', count: counts.mastered, label: '숙달 (21일+)', color: 'var(--rate-good)' },
    { key: 'review', count: counts.review, label: '복습 중', color: 'var(--rate-easy)' },
    { key: 'learning', count: counts.learning, label: '학습 중', color: 'var(--rate-hard)' },
    { key: 'suspended', count: counts.suspended, label: '일시정지', color: 'var(--text-muted)' }
  ];
  for (const s of segs) {
    if (s.count > 0) {
      const segEl = document.createElement('div');
      segEl.className = `dist-seg ${s.key}`;
      segEl.style.width = `${(s.count / total) * 100}%`;
      bar.appendChild(segEl);
    }
  }
  distPanel.appendChild(bar);

  const distLegend = document.createElement('div');
  distLegend.className = 'dist-legend';
  for (const s of [...segs, { key: 'new', count: counts.new, label: '새 카드', color: 'var(--border)' }]) {
    const item = document.createElement('div');
    item.className = 'dist-item';
    const dot = document.createElement('span');
    dot.className = 'dist-dot';
    dot.style.background = s.color;
    const txt = document.createElement('span');
    txt.textContent = `${s.label}: ${s.count.toLocaleString()}개`;
    item.append(dot, txt);
    distLegend.appendChild(item);
  }
  distPanel.appendChild(distLegend);
  container.appendChild(distPanel);

  // Leech Panel
  const leechPanel = document.createElement('section');
  leechPanel.className = 'panel';
  const leechTitle = document.createElement('h3');
  leechTitle.className = 'panel-title';
  leechTitle.textContent = `집중 복습이 필요한 취약 단어 (${leeches.length}개)`;
  leechPanel.appendChild(leechTitle);

  if (!leeches.length) {
    const p = document.createElement('p');
    p.className = 'meaning-desc';
    p.textContent = '현재 5회 이상 반복해서 틀린 취약 단어가 없습니다.';
    leechPanel.appendChild(p);
  } else {
    const list = document.createElement('div');
    list.className = 'word-list';
    for (const item of leeches.slice(0, 20)) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'word-row';
      const main = document.createElement('div');
      main.className = 'word-row-main';
      const t = document.createElement('div');
      t.className = 'word-row-title';
      t.textContent = item.word.word;
      const m = document.createElement('div');
      m.className = 'word-row-meaning';
      m.textContent = item.word.meaning;
      main.append(t, m);
      const b = document.createElement('span');
      b.className = 'word-row-badge leech';
      b.textContent = `${item.card.lapses}회 틀림`;
      row.append(main, b);
      row.addEventListener('click', () => openWordDetailModal(item.word.id));
      list.appendChild(row);
    }
    leechPanel.appendChild(list);
  }
  container.appendChild(leechPanel);
}

// Settings View
function createSettingRow(title, desc, controlEl) {
  const row = document.createElement('div');
  row.className = 'setting-row';
  const left = document.createElement('div');
  const t = document.createElement('p');
  t.className = 'setting-title';
  t.textContent = title;
  left.appendChild(t);
  if (desc) {
    const d = document.createElement('p');
    d.className = 'setting-desc';
    d.textContent = desc;
    left.appendChild(d);
  }
  row.append(left, controlEl);
  return row;
}

function renderSettingsView() {
  const container = el.settingsContent;
  container.innerHTML = '';

  // Group 1: Learning Quotas & Focus Timer
  const g1 = document.createElement('div');
  g1.className = 'setting-group';

  const newInput = document.createElement('input');
  newInput.type = 'number';
  newInput.min = '1';
  newInput.max = '200';
  newInput.className = 'setting-control number-input';
  newInput.value = String(state.settings.dailyNewLimit);
  newInput.addEventListener('change', () => {
    state.settings.dailyNewLimit = Math.max(1, Math.min(200, Number(newInput.value) || 20));
    saveSettings(state.settings);
    rebuildQueue(false);
    showToast('하루 새 카드 한도를 저장했습니다.');
  });
  g1.appendChild(createSettingRow('하루 새 카드 한도', '매일 새로 추가할 단어 개수', newInput));

  const revInput = document.createElement('input');
  revInput.type = 'number';
  revInput.min = '10';
  revInput.max = '1000';
  revInput.className = 'setting-control number-input';
  revInput.value = String(state.settings.dailyReviewLimit);
  revInput.addEventListener('change', () => {
    state.settings.dailyReviewLimit = Math.max(10, Math.min(1000, Number(revInput.value) || 200));
    saveSettings(state.settings);
    rebuildQueue(false);
    showToast('하루 복습 한도를 저장했습니다.');
  });
  g1.appendChild(createSettingRow('하루 복습 한도', '매일 소화할 최대 복습 카드 수', revInput));

  const orderSel = document.createElement('select');
  orderSel.className = 'setting-control';
  for (const opt of [
    { v: 'random', t: '랜덤 (추천)' },
    { v: 'alphabetical', t: '알파벳순' }
  ]) {
    const o = document.createElement('option');
    o.value = opt.v;
    o.textContent = opt.t;
    if ((state.settings.cardOrder || 'random') === opt.v) o.selected = true;
    orderSel.appendChild(o);
  }
  orderSel.addEventListener('change', () => {
    state.settings.cardOrder = orderSel.value;
    saveSettings(state.settings);
    rebuildQueue(false);
    showToast('단어 출제 순서를 저장했습니다.');
  });
  g1.appendChild(createSettingRow('단어 출제 순서', '새 카드와 복습 카드가 나오는 순서', orderSel));

  const timerSel = document.createElement('select');
  timerSel.className = 'setting-control';
  for (const opt of [
    { v: 0, t: '사용 안 함' },
    { v: 10, t: '10초' },
    { v: 15, t: '15초' },
    { v: 20, t: '20초' }
  ]) {
    const o = document.createElement('option');
    o.value = String(opt.v);
    o.textContent = opt.t;
    if (Number(state.settings.focusTimerSec) === opt.v) o.selected = true;
    timerSel.appendChild(o);
  }
  timerSel.addEventListener('change', () => {
    state.settings.focusTimerSec = Number(timerSel.value);
    saveSettings(state.settings);
    showToast('집중 타이머 설정을 저장했습니다.');
  });
  g1.appendChild(createSettingRow('스피드 집중 타이머', '정해진 시간 후 자동으로 정답 공개', timerSel));
  container.appendChild(g1);

  // Group 2: TTS & Theme
  const g2 = document.createElement('div');
  g2.className = 'setting-group';

  const autoTtsBtn = document.createElement('button');
  autoTtsBtn.type = 'button';
  autoTtsBtn.className = `toggle-switch${state.settings.ttsAutoPlay ? ' on' : ''}`;
  autoTtsBtn.setAttribute('aria-label', '발음 자동 재생 전환');
  autoTtsBtn.innerHTML = '<span class="toggle-knob"></span>';
  autoTtsBtn.addEventListener('click', () => {
    state.settings.ttsAutoPlay = !state.settings.ttsAutoPlay;
    saveSettings(state.settings);
    renderSettingsView();
  });
  g2.appendChild(createSettingRow('발음 자동 재생', '카드를 보거나 뒤집을 때 영어 발음 자동 읽기', autoTtsBtn));

  const accentSel = document.createElement('select');
  accentSel.className = 'setting-control';
  for (const opt of [
    { v: 'en-US', t: '미국식 (en-US)' },
    { v: 'en-GB', t: '영국식 (en-GB)' }
  ]) {
    const o = document.createElement('option');
    o.value = opt.v;
    o.textContent = opt.t;
    if (state.settings.ttsAccent === opt.v) o.selected = true;
    accentSel.appendChild(o);
  }
  accentSel.addEventListener('change', () => {
    state.settings.ttsAccent = accentSel.value;
    saveSettings(state.settings);
  });
  g2.appendChild(createSettingRow('TTS 발음 악센트', '단어 및 예문 음성 언어', accentSel));

  const rateSel = document.createElement('select');
  rateSel.className = 'setting-control';
  for (const opt of [
    { v: 0.8, t: '천천히 (0.8x)' },
    { v: 1.0, t: '보통 (1.0x)' },
    { v: 1.15, t: '빠르게 (1.15x)' }
  ]) {
    const o = document.createElement('option');
    o.value = String(opt.v);
    o.textContent = opt.t;
    if (Number(state.settings.ttsRate) === opt.v) o.selected = true;
    rateSel.appendChild(o);
  }
  rateSel.addEventListener('change', () => {
    state.settings.ttsRate = Number(rateSel.value);
    saveSettings(state.settings);
  });
  g2.appendChild(createSettingRow('TTS 말하기 속도', '원어민 음성 재생 속도', rateSel));

  const themeSel = document.createElement('select');
  themeSel.className = 'setting-control';
  for (const opt of [
    { v: 'system', t: '시스템 설정' },
    { v: 'light', t: '라이트' },
    { v: 'dark', t: '다크' }
  ]) {
    const o = document.createElement('option');
    o.value = opt.v;
    o.textContent = opt.t;
    if (state.settings.theme === opt.v) o.selected = true;
    themeSel.appendChild(o);
  }
  themeSel.addEventListener('change', () => {
    state.settings.theme = themeSel.value;
    saveSettings(state.settings);
    applyTheme();
  });
  g2.appendChild(createSettingRow('화면 테마', '눈이 편안한 다크 모드 지원', themeSel));
  container.appendChild(g2);

  // Group 3: Backup & Reset
  const g3 = document.createElement('div');
  g3.className = 'setting-group';

  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.className = 'secondary-btn';
  exportBtn.textContent = 'JSON 내보내기';
  exportBtn.addEventListener('click', async () => {
    const data = await exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `worddeck-backup-${getLocalDateStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('학습 기록 백업 파일을 다운로드했습니다.');
  });
  g3.appendChild(createSettingRow('학습 기록 백업', 'iOS 캐시 초기화 대비 진도·메모 내보내기', exportBtn));

  const importBtn = document.createElement('button');
  importBtn.type = 'button';
  importBtn.className = 'secondary-btn';
  importBtn.textContent = 'JSON 가져오기';
  importBtn.addEventListener('click', () => el.backupFileInput.click());
  g3.appendChild(createSettingRow('백업 파일 복원', '저장해 둔 JSON 파일로 학습 기록 복구', importBtn));

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'danger-btn';
  resetBtn.textContent = '기록 초기화';
  resetBtn.addEventListener('click', openResetConfirmModal);
  g3.appendChild(createSettingRow('학습 기록 초기화', '모든 복습 진도·메모·통계를 삭제', resetBtn));
  container.appendChild(g3);
}

function openResetConfirmModal() {
  el.modalSheet.innerHTML = '';
  const header = document.createElement('div');
  header.className = 'modal-header';
  const title = document.createElement('h3');
  title.className = 'modal-title';
  title.textContent = '학습 기록을 초기화할까요?';
  header.append(title, createIconBtn(ICONS.close, '닫기', closeModal));

  const desc = document.createElement('p');
  desc.className = 'meaning-desc';
  desc.style.marginBottom = '18px';
  desc.textContent = '모든 복습 일정, 개인 메모, 일별 학습 히트맵이 영구 삭제되며 되돌릴 수 없습니다. 필요하면 먼저 JSON 백업을 저장해 주세요.';

  const footer = document.createElement('div');
  footer.className = 'modal-footer';
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'secondary-btn';
  cancelBtn.textContent = '취소';
  cancelBtn.addEventListener('click', closeModal);

  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'button';
  confirmBtn.className = 'danger-btn';
  confirmBtn.textContent = '전체 초기화 실행';
  confirmBtn.addEventListener('click', async () => {
    await clearAllData();
    state.progress.clear();
    state.notes.clear();
    state.dailyLogs.clear();
    state.undoStack = [];
    state.extraNewQuota = 0;
    rebuildQueue(false);
    closeModal();
    renderSettingsView();
    showToast('모든 학습 기록을 초기화했습니다.');
  });

  footer.append(cancelBtn, confirmBtn);
  el.modalSheet.append(header, desc, footer);
  el.modalBackdrop.classList.remove('hidden');
}

function switchTab(tabName) {
  state.tab = tabName;
  stopFocusTimer();
  stopSpeaking();

  for (const [k, vEl] of Object.entries(el.views)) {
    vEl.classList.toggle('hidden', k !== tabName);
  }
  el.navBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });

  if (tabName === 'study') renderStudyView();
  else if (tabName === 'browse') renderBrowseView();
  else if (tabName === 'stats') renderStatsView();
  else if (tabName === 'settings') renderSettingsView();
}

function bindEvents() {
  el.navBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  el.modeSelect.addEventListener('change', () => {
    state.studyMode = el.modeSelect.value;
    state.isFlipped = false;
    if (state.tab === 'study') renderStudyView();
  });

  el.themeToggleBtn.addEventListener('click', () => {
    const current = state.settings.theme || 'system';
    const isDark = current === 'dark' || (current === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    state.settings.theme = isDark ? 'light' : 'dark';
    saveSettings(state.settings);
    applyTheme();
    if (state.tab === 'settings') renderSettingsView();
  });

  el.iosBannerClose.addEventListener('click', () => {
    el.iosBanner.classList.add('hidden');
    localStorage.setItem('worddeck_ios_banner_dismissed', '1');
  });

  el.browseSearch.addEventListener('input', () => {
    state.browseQuery = el.browseSearch.value;
    state.browseLimit = 50;
    renderBrowseView();
  });

  el.browseChips.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      el.browseChips.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      state.browseFilter = chip.dataset.filter;
      state.browseLimit = 50;
      renderBrowseView();
    });
  });

  el.browseLoadMore.addEventListener('click', () => {
    state.browseLimit += 50;
    renderBrowseView();
  });

  el.modalBackdrop.addEventListener('click', (e) => {
    if (e.target === el.modalBackdrop) closeModal();
  });

  el.backupFileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await importBackup(parsed);
      const [progress, notes, dailyLogs] = await Promise.all([
        loadAllProgress(),
        loadAllNotes(),
        loadAllDailyLogs()
      ]);
      state.progress = progress;
      state.notes = notes;
      state.dailyLogs = dailyLogs;
      state.settings = loadSettings();
      applyTheme();
      rebuildQueue(false);
      renderSettingsView();
      showToast('백업 데이터를 성공적으로 복원했습니다.');
    } catch (err) {
      showToast(err.message || '백업 파일을 읽지 못했습니다.');
    } finally {
      el.backupFileInput.value = '';
    }
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (!el.modalBackdrop.classList.contains('hidden')) {
      if (e.key === 'Escape') closeModal();
      return;
    }
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === '/') {
      e.preventDefault();
      switchTab('browse');
      el.browseSearch.focus();
      return;
    }

    if (state.tab !== 'study' || !state.currentItem) return;

    if (e.key === ' ' || e.key === 'Enter') {
      if (!state.isFlipped) {
        e.preventDefault();
        revealCard();
      }
    } else if (state.isFlipped && ['1', '2', '3', '4'].includes(e.key)) {
      const map = { '1': 'again', '2': 'hard', '3': 'good', '4': 'easy' };
      rateCurrentCard(map[e.key]);
    } else if (e.key.toLowerCase() === 'a') {
      speakText(state.currentItem.word.word, { accent: state.settings.ttsAccent, rate: state.settings.ttsRate });
    } else if (e.key.toLowerCase() === 's') {
      toggleCurrentStar();
    } else if (e.key.toLowerCase() === 'z') {
      undoLastReview();
    }
  });
}

async function init() {
  applyTheme();
  maybeShowIosBanner();
  bindEvents();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  try {
    const [resp, progress, notes, dailyLogs] = await Promise.all([
      fetch('./data/words.json'),
      loadAllProgress(),
      loadAllNotes(),
      loadAllDailyLogs()
    ]);
    if (!resp.ok) throw new Error('단어 데이터를 불러오지 못했습니다.');
    const words = await resp.json();
    state.words = words;
    state.wordsById = new Map(words.map((w) => [w.id, w]));
    state.progress = progress;
    state.notes = notes;
    state.dailyLogs = dailyLogs;
    rebuildQueue(false);
    renderStudyView();
  } catch (err) {
    el.studyContainer.innerHTML = `<div class="empty-state"><h2>데이터를 불러오지 못했습니다</h2><p>${err.message}</p></div>`;
  }
}

init();

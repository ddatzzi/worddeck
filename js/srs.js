/**
 * FSRS-inspired Spaced Repetition Scheduler
 * Card states: 'new' | 'learning' | 'review' | 'relearning'
 * Ratings: 'again' (1) | 'hard' (2) | 'good' (3) | 'easy' (4)
 */

const MIN_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const LEECH_THRESHOLD = 5;

export function getLocalDateStr(ts = Date.now()) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function createDefaultCard(id) {
  return {
    id,
    state: 'new',
    step: 0,
    stability: 0,
    difficulty: 5.0,
    interval: 0, // days when in review state
    reps: 0,
    lapses: 0,
    due: 0,
    lastReview: 0,
    buriedUntil: null,
    suspended: false,
    starred: false,
    history: []
  };
}

export function isLeech(card) {
  return Boolean(card && card.lapses >= LEECH_THRESHOLD);
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function formatIntervalMs(ms) {
  if (ms < 60 * 1000) return '1분 미만';
  const mins = Math.round(ms / MIN_MS);
  if (mins < 60) return `${mins}분`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}시간`;
  const days = ms / DAY_MS;
  if (days < 14) {
    const rounded = Math.max(1, Math.round(days));
    return `${rounded}일`;
  }
  if (days < 45) {
    const weeks = Math.round(days / 7);
    return `${weeks}주`;
  }
  if (days < 365) {
    const months = (days / 30).toFixed(1).replace(/\.0$/, '');
    return `${months}개월`;
  }
  const years = (days / 365).toFixed(1).replace(/\.0$/, '');
  return `${years}년`;
}

function computeNextState(card, rating, now) {
  const base = { ...card, history: [...(card.history || [])] };
  const ratingNum = { again: 1, hard: 2, good: 3, easy: 4 }[rating];
  base.history.push(ratingNum);
  if (base.history.length > 10) base.history.shift();
  base.reps = (base.reps || 0) + 1;
  base.lastReview = now;
  base.buriedUntil = null;

  const state = base.state || 'new';
  let diff = base.difficulty || 5.0;
  let stab = base.stability || 0;

  if (state === 'new' || state === 'learning') {
    if (rating === 'again') {
      base.state = 'learning';
      base.step = 0;
      base.difficulty = clamp(diff + 0.6, 1, 10);
      base.stability = Math.max(0.4, stab * 0.5 || 0.4);
      base.due = now + 1 * MIN_MS;
      base.interval = 0;
      if (state === 'learning' && base.reps > 1) {
        // early learning miss doesn't count as review lapse
      }
      return { card: base, delayMs: 1 * MIN_MS };
    }
    if (rating === 'hard') {
      base.state = 'learning';
      base.step = Math.max(0, base.step);
      base.difficulty = clamp(diff + 0.2, 1, 10);
      base.stability = Math.max(0.8, stab || 0.8);
      const delay = base.step === 0 ? 6 * MIN_MS : 12 * MIN_MS;
      base.due = now + delay;
      base.interval = 0;
      return { card: base, delayMs: delay };
    }
    if (rating === 'good') {
      if (base.step === 0) {
        base.state = 'learning';
        base.step = 1;
        base.difficulty = clamp(diff - 0.1, 1, 10);
        base.stability = 1.2;
        base.due = now + 10 * MIN_MS;
        base.interval = 0;
        return { card: base, delayMs: 10 * MIN_MS };
      } else {
        base.state = 'review';
        base.step = 0;
        base.difficulty = clamp(diff - 0.15, 1, 10);
        base.stability = 2.5;
        base.interval = 1;
        base.due = now + 1 * DAY_MS;
        return { card: base, delayMs: 1 * DAY_MS };
      }
    }
    if (rating === 'easy') {
      base.state = 'review';
      base.step = 0;
      base.difficulty = clamp(diff - 0.5, 1, 10);
      base.stability = 4.5;
      base.interval = 4;
      base.due = now + 4 * DAY_MS;
      return { card: base, delayMs: 4 * DAY_MS };
    }
  }

  if (state === 'relearning') {
    if (rating === 'again') {
      base.step = 0;
      base.difficulty = clamp(diff + 0.5, 1, 10);
      base.due = now + 1 * MIN_MS;
      return { card: base, delayMs: 1 * MIN_MS };
    }
    if (rating === 'hard') {
      base.difficulty = clamp(diff + 0.15, 1, 10);
      base.due = now + 10 * MIN_MS;
      return { card: base, delayMs: 10 * MIN_MS };
    }
    if (rating === 'good') {
      base.state = 'review';
      base.step = 0;
      const nextDays = Math.max(1, Math.round(Math.max(1, base.interval * 0.5)));
      base.interval = nextDays;
      base.stability = Math.max(1.5, nextDays * 1.1);
      base.due = now + nextDays * DAY_MS;
      return { card: base, delayMs: nextDays * DAY_MS };
    }
    if (rating === 'easy') {
      base.state = 'review';
      base.step = 0;
      const nextDays = Math.max(2, Math.round(Math.max(2, base.interval * 0.8)));
      base.interval = nextDays;
      base.stability = Math.max(2.5, nextDays * 1.2);
      base.due = now + nextDays * DAY_MS;
      return { card: base, delayMs: nextDays * DAY_MS };
    }
  }

  // Review state (FSRS-inspired stability & difficulty update)
  const elapsedDays = base.lastReview ? Math.max(0.1, (now - card.lastReview) / DAY_MS) : base.interval || 1;
  const curInterval = Math.max(1, base.interval || 1);
  const retrievability = Math.exp(-0.9 * (elapsedDays / Math.max(1, stab || curInterval)));

  if (rating === 'again') {
    base.state = 'relearning';
    base.step = 0;
    base.lapses = (base.lapses || 0) + 1;
    base.difficulty = clamp(diff + 0.85, 1, 10);
    base.stability = Math.max(0.8, (stab || curInterval) * 0.35);
    base.interval = Math.max(1, Math.round(curInterval * 0.25));
    base.due = now + 5 * MIN_MS;
    return { card: base, delayMs: 5 * MIN_MS };
  }

  let factor = 1.0;
  if (rating === 'hard') {
    base.difficulty = clamp(diff + 0.3, 1, 10);
    factor = 1.2 + (1 - retrievability) * 0.3;
  } else if (rating === 'good') {
    base.difficulty = clamp(diff - 0.1, 1, 10);
    const diffBonus = (11 - base.difficulty) / 6.5;
    factor = 1.6 + diffBonus * (1 + (1 - retrievability) * 0.8);
  } else if (rating === 'easy') {
    base.difficulty = clamp(diff - 0.45, 1, 10);
    const diffBonus = (11 - base.difficulty) / 5.0;
    factor = 2.1 + diffBonus * (1.25 + (1 - retrievability) * 0.9);
  }

  const nextStability = Math.max(curInterval + 1, (stab || curInterval) * factor);
  let nextDays = Math.round(nextStability);
  if (rating === 'hard') nextDays = Math.max(curInterval + 1, Math.round(curInterval * 1.2));
  if (rating === 'good') nextDays = Math.max(curInterval + 1, nextDays);
  if (rating === 'easy') nextDays = Math.max(curInterval + 2, Math.round(nextDays * 1.25));

  nextDays = Math.min(3650, nextDays);
  base.state = 'review';
  base.step = 0;
  base.stability = Number(nextStability.toFixed(2));
  base.interval = nextDays;
  base.due = now + nextDays * DAY_MS;
  return { card: base, delayMs: nextDays * DAY_MS };
}

export function previewIntervals(card, now = Date.now()) {
  const c = card || createDefaultCard(0);
  return {
    again: formatIntervalMs(computeNextState(c, 'again', now).delayMs),
    hard: formatIntervalMs(computeNextState(c, 'hard', now).delayMs),
    good: formatIntervalMs(computeNextState(c, 'good', now).delayMs),
    easy: formatIntervalMs(computeNextState(c, 'easy', now).delayMs)
  };
}

export function reviewCard(card, rating, now = Date.now()) {
  return computeNextState(card, rating, now).card;
}

function dailyShuffleKey(id, seedStr) {
  let h = 2166136261 >>> 0;
  const s = `${seedStr}:${id}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}

export function buildStudyQueue(words, progressMap, settings, todayStr, todayLog = { newDone: 0, reviewDone: 0 }, now = Date.now()) {
  const learningNow = [];
  const learningAhead = [];
  const reviewDue = [];
  const newCards = [];

  for (const w of words) {
    const p = progressMap.get(w.id);
    if (!p) {
      newCards.push({ word: w, card: createDefaultCard(w.id) });
      continue;
    }
    if (p.suspended) continue;
    if (p.buriedUntil === todayStr) continue;

    if (p.state === 'new') {
      newCards.push({ word: w, card: p });
    } else if (p.state === 'learning' || p.state === 'relearning') {
      if (p.due <= now) {
        learningNow.push({ word: w, card: p });
      } else if (p.due <= now + 20 * MIN_MS) {
        learningAhead.push({ word: w, card: p });
      }
    } else if (p.state === 'review') {
      if (p.due <= now) {
        reviewDue.push({ word: w, card: p });
      }
    }
  }

  learningNow.sort((a, b) => a.card.due - b.card.due);
  learningAhead.sort((a, b) => a.card.due - b.card.due);

  if (settings.cardOrder !== 'alphabetical') {
    reviewDue.sort((a, b) => dailyShuffleKey(a.word.id, todayStr) - dailyShuffleKey(b.word.id, todayStr));
    newCards.sort((a, b) => dailyShuffleKey(a.word.id, todayStr) - dailyShuffleKey(b.word.id, todayStr));
  } else {
    reviewDue.sort((a, b) => a.card.due - b.card.due);
  }

  const remainNewQuota = Math.max(0, (settings.dailyNewLimit ?? 20) - (todayLog.newDone || 0));
  const remainReviewQuota = Math.max(0, (settings.dailyReviewLimit ?? 200) - (todayLog.reviewDone || 0));

  const limitedReviews = reviewDue.slice(0, remainReviewQuota);
  const limitedNews = newCards.slice(0, remainNewQuota);

  // Anki order: truly due learning cards -> due reviews -> new cards -> learn-ahead cards
  const queue = [...learningNow, ...limitedReviews, ...limitedNews, ...learningAhead];

  return {
    queue,
    counts: {
      learning: learningNow.length + learningAhead.length,
      reviewDue: limitedReviews.length,
      totalReviewPool: reviewDue.length,
      newQueued: limitedNews.length,
      totalNewPool: newCards.length,
      totalToday: queue.length
    }
  };
}

export function getCardStatusCategory(card) {
  if (!card || card.state === 'new') return 'new';
  if (card.suspended) return 'suspended';
  if (card.state === 'learning' || card.state === 'relearning') return 'learning';
  if ((card.interval || 0) >= 21) return 'mastered';
  return 'review';
}

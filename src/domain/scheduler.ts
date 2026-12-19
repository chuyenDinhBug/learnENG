import { createEmptyCard, fsrs, Rating as FsrsRating, type Card, type Grade, type State } from 'ts-fsrs';

export type Rating = 'again' | 'hard' | 'good' | 'easy';
export type FsrsMemory = {
  dueAt: number;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  state: State;
  lastReviewAt?: number;
};
export type CardState = {
  dueAt: number;
  reps: number;
  lapses: number;
  intervalDays: number;
  fsrs?: FsrsMemory;
};

const scheduler = fsrs({
  request_retention: 0.9,
  enable_fuzz: true,
  learning_steps: ['1m', '10m'],
  relearning_steps: ['10m'],
});
const ratings: Record<Rating, Grade> = {
  again: FsrsRating.Again,
  hard: FsrsRating.Hard,
  good: FsrsRating.Good,
  easy: FsrsRating.Easy,
};

function toFsrsCard(card: CardState, now: number): Card {
  if (!card.fsrs) return createEmptyCard(new Date(now));
  return {
    due: new Date(card.fsrs.dueAt),
    stability: card.fsrs.stability,
    difficulty: card.fsrs.difficulty,
    elapsed_days: card.fsrs.elapsedDays,
    scheduled_days: card.fsrs.scheduledDays,
    learning_steps: card.fsrs.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.fsrs.state,
    last_review: card.fsrs.lastReviewAt ? new Date(card.fsrs.lastReviewAt) : undefined,
  };
}

export function schedule(card: CardState, rating: Rating, now = Date.now()): CardState {
  const next = scheduler.next(toFsrsCard(card, now), new Date(now), ratings[rating]).card;
  return {
    dueAt: next.due.getTime(),
    reps: next.reps,
    lapses: next.lapses,
    intervalDays: next.scheduled_days,
    fsrs: {
      dueAt: next.due.getTime(),
      stability: next.stability,
      difficulty: next.difficulty,
      elapsedDays: next.elapsed_days,
      scheduledDays: next.scheduled_days,
      learningSteps: next.learning_steps,
      state: next.state,
      lastReviewAt: next.last_review?.getTime(),
    },
  };
}

export function isReviewAvailable(card: Pick<CardState, 'dueAt'>, now = Date.now(), windowMinutes = 15) {
  return card.dueAt <= now + windowMinutes * 60_000;
}

/** Milliseconds until the card would be due again for each rating, without saving anything. */
export function previewIntervals(card: CardState | undefined, now = Date.now()): Record<Rating, number> {
  const base = card ?? { dueAt: now, reps: 0, lapses: 0, intervalDays: 0 };
  const preview = scheduler.repeat(toFsrsCard(base, now), new Date(now));
  return {
    again: preview[FsrsRating.Again].card.due.getTime() - now,
    hard: preview[FsrsRating.Hard].card.due.getTime() - now,
    good: preview[FsrsRating.Good].card.due.getTime() - now,
    easy: preview[FsrsRating.Easy].card.due.getTime() - now,
  };
}

export function formatInterval(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} phút`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} giờ`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} ngày`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months} tháng`;
  return `${Math.round(days / 365)} năm`;
}

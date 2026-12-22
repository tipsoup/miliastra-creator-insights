import { flushSync } from 'react-dom';

type ViewTransitionDoc = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> };
};

let activeTransitionPromise: Promise<void> | null = null;

export function runViewTransition(update: () => void, afterFinish?: () => void): void {
  const doc = document as ViewTransitionDoc;
  if (typeof doc.startViewTransition === 'function') {
    const vt = doc.startViewTransition(() => {
      flushSync(() => {
        update();
      });
    });
    const done = vt.finished.catch(() => {}).finally(() => {
      if (activeTransitionPromise === done) {
        activeTransitionPromise = null;
      }
      afterFinish?.();
    });
    activeTransitionPromise = done;
  } else {
    update();
    afterFinish?.();
  }
}

export function whenViewTransitionFinished(): Promise<void> {
  return activeTransitionPromise ?? Promise.resolve();
}

/**
 * Resolves as soon as the view transition finishes or after `maxWaitMs`,
 * cutting the post-navigation blank wait before chart drawing begins.
 */
export function whenViewTransitionReadyForChart(maxWaitMs = 95): Promise<void> {
  if (!activeTransitionPromise) return Promise.resolve();
  return Promise.race([
    activeTransitionPromise,
    new Promise<void>((resolve) => setTimeout(resolve, maxWaitMs)),
  ]);
}

/** Defer dispatch one turn so StrictMode's setup/cleanup probe never sends a request. */
export const scheduleTranslationRequest = (start: (signal: AbortSignal) => void): (() => void) => {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    if (!controller.signal.aborted) start(controller.signal);
  }, 0);
  return () => {
    clearTimeout(timer);
    controller.abort();
  };
};

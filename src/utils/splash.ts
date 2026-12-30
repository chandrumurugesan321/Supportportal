const SHOW_MS = 1500;
let timer: number | undefined;

/**
 * The opening screen (logo, "Support Portal") for 1.5 seconds. It is in index.html, so it is there before the portal itself has loaded.
 * Shown when the portal is opened or refreshed and after a sheet was uploaded.
 */
export const playSplash = (already = 0) => {
  const el = document.getElementById('splash');
  if (!el) return;
  window.clearTimeout(timer);
  if (!already) {
    // Start the animations from the beginning again
    el.classList.remove('done');
    el.style.display = 'none';
    void el.offsetWidth;
    el.style.display = '';
  }
  timer = window.setTimeout(() => el.classList.add('done'), Math.max(0, SHOW_MS - already));
};

/** On opening the page: the time the portal needed to load is part of the 1.5 seconds, not added to them. */
export const openWithSplash = () => {
  const paint = performance.getEntriesByName('first-contentful-paint')[0]?.startTime;
  playSplash(paint === undefined ? 1 : Math.max(1, performance.now() - paint));
};

/**
 * Waits until the page has drawn itself once more. A new size reaches the page only with a frame,
 * and on a busy machine that frame comes later than the next steps of a scenario.
 */
export const nextFrame = (page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0))));

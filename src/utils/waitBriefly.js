const BRIEF_MS = 2_500;

/**
 * What was done is already saved: whoever did it waits for the screen to be read again only while that is quick. With a slow
 * server the window closes all the same, and the list catches up later (ADR 0017). Answers with what `reading` does, or undefined.
 */
export async function waitBriefly(reading, ms = BRIEF_MS) {
  let timer;
  const limit = new Promise((resolve) => { timer = setTimeout(resolve, ms); });
  try {
    return await Promise.race([reading, limit]);
  } finally {
    clearTimeout(timer);
  }
}

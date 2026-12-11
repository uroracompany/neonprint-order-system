export async function mapWithConcurrency(items, limit, mapper) {
  const values = Array.from(items || []);
  const concurrency = Math.max(1, Math.floor(Number(limit) || 1));
  const results = new Array(values.length);
  let nextIndex = 0;
  let firstError = null;

  const worker = async () => {
    while (!firstError) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= values.length) return;
      try {
        results[index] = await mapper(values[index], index);
      } catch (error) {
        firstError ||= error;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, worker));
  if (firstError) throw firstError;
  return results;
}

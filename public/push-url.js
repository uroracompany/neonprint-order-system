self.resolveNeonPrintPushUrl = (candidate) => {
  const fallback = new URL("/", self.location.origin).href;
  if (typeof candidate !== "string") return fallback;

  try {
    const destination = new URL(candidate, self.location.origin);
    return destination.origin === self.location.origin ? destination.href : fallback;
  } catch {
    return fallback;
  }
};

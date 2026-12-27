export const isMissingColumnOrRelationError = (error) =>
  error?.code === "42703" ||
  error?.code === "42P01" ||
  /column .* does not exist|relation .* does not exist/i.test(error?.message || "");

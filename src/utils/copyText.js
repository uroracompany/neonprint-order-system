// Copies text and reports if it worked. The hidden field covers browsers or pages without clipboard permission.
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    try {
      field.select();
      return Boolean(document.execCommand?.("copy"));
    } catch {
      return false;
    } finally {
      document.body.removeChild(field);
    }
  }
}

import { supabase } from "../../supabaseClient";

// On sign-out, release this browser's push subscription so nobody who signs in later on the same browser can be
// confused with the previous user, and the previous user stops getting pushes on a device they no longer use.
// Best effort: it must never block or fail a sign-out.
export async function releasePushSubscriptionOnSignOut() {
  try {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || !navigator.serviceWorker.getRegistration) return;
    const registration = await navigator.serviceWorker.getRegistration("/");
    const subscription = await registration?.pushManager?.getSubscription();
    if (!subscription) return;
    const endpoint = subscription.endpoint;
    await Promise.race([
      supabase.from("push_subscriptions").delete().eq("endpoint", endpoint),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]).catch(() => undefined);
    await subscription.unsubscribe().catch(() => undefined);
  } catch {
    // ignore: signing out matters more than cleaning up the device
  }
}

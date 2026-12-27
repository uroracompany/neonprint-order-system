import { describe, expect, it } from "vitest";
import { buildOrderTrackingUrl, getTrackingOrigin, PUBLIC_TRACKING_ORIGIN } from "../utils/orderTrackingUrl";

describe("buildOrderTrackingUrl", () => {
  it("uses the canonical HTTPS origin and safely encodes the token as one path segment", () => {
    expect(buildOrderTrackingUrl("public/token value")).toBe(
      `${PUBLIC_TRACKING_ORIGIN}/track/public%2Ftoken%20value`,
    );
  });

  it("opens this same server only in local development", () => {
    const localOrigin = "http://localhost:5180";
    expect(getTrackingOrigin({ isDev: true, mode: "staging", localOrigin })).toBe(localOrigin);
    expect(getTrackingOrigin({ isDev: false, mode: "production", localOrigin })).toBe("https://neonprintrd.com");
    expect(getTrackingOrigin({ isDev: false, mode: "staging", localOrigin })).toBe("https://neonprintrd.com");
  });

  it("returns no URL when a token is missing", () => {
    expect(buildOrderTrackingUrl(null)).toBeNull();
    expect(buildOrderTrackingUrl(undefined)).toBeNull();
    expect(buildOrderTrackingUrl("")).toBeNull();
  });
});

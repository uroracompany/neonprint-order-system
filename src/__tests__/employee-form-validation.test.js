import { describe, expect, it } from "vitest";
import { getAdminPasswordPolicyError } from "../utils/employeeFormValidation";

describe("getAdminPasswordPolicyError", () => {
  it("acepta una contraseña de más de 12 caracteres sin exigir composición", () => {
    expect(getAdminPasswordPolicyError("contrasenalarga")).toBeNull();
  });

  it("rechaza una contraseña de exactamente 12 caracteres", () => {
    expect(getAdminPasswordPolicyError("123456789012")).toBe("La contraseña debe tener más de 12 caracteres.");
  });
});

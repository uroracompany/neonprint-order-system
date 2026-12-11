import { expect, it, vi } from "vitest";
import { loadActiveProducers } from "../utils/productionAssignmentOptions";

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("../../supabaseClient", () => ({ supabase: { from } }));

it("includes producer profiles with the legacy null employment status", async () => {
  const producer = { id: "producer", name: "Ana", role: "digital_producer", employment_status: null };
  const query = {
    select: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    order: vi.fn().mockResolvedValue({ data: [producer], error: null }),
  };
  from.mockReturnValue(query);
  await expect(loadActiveProducers(["digital_producer"])).resolves.toEqual([producer]);
  expect(query.or).toHaveBeenCalledWith("employment_status.eq.true,employment_status.is.null");
  expect(query.is).toHaveBeenCalledWith("deleted_at", null);
});

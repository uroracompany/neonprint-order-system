import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(resolve("supabase/migrations/20261214170000_production_file_revert_completed.sql"), "utf8").replace(/\r\n/g, "\n");

describe("production file revert (completed -> termination) migration", () => {
  it("replaces update_production_file_status with the same signature and grants", () => {
    expect(migration).toContain("create or replace function public.update_production_file_status(\n  p_file_id uuid,\n  p_next_status text,\n  p_delivery_id uuid default null\n) returns public.order_production_files");
    expect(migration).toContain("revoke all on function public.update_production_file_status(uuid, text, uuid) from public, anon;");
    expect(migration).toContain("grant execute on function public.update_production_file_status(uuid, text, uuid) to authenticated;");
  });

  it("allows only one step back from completed, never to production directly", () => {
    expect(migration).toContain("if file_row.status = 'completed' and p_next_status <> 'in_termination' then");
    expect(migration).toContain("file_row.status not in ('in_production', 'completed')");
    expect(migration).not.toContain("No se puede cambiar el estado de un archivo completado.");
  });

  it("blocks the revert once the order was sent to Delivery", () => {
    expect(migration).toContain("if file_row.status = 'completed' and order_row.status = 'in_Completed' then");
    expect(migration).toContain("La orden ya fue enviada a Entrega; no se puede revertir este archivo.");
    expect(migration).toContain("order_row.status in ('cancelled', 'in_Delivered')");
  });

  it("keeps ownership, last-file delivery assignment and rework handoff rules", () => {
    expect(migration).toContain("and opf.assigned_to = v_uid");
    expect(migration).toContain("Selecciona un usuario Delivery activo para completar el último archivo.");
    expect(migration).toContain("Esta orden devuelta solo puede reenviarse al Delivery que la devolvió.");
    expect(migration).toContain("perform public.recalculate_order_production_status(file_row.order_id);");
  });

  it("clears completed_at when reverting", () => {
    expect(migration).toContain("completed_at = case when file_row.status = 'completed' then null else completed_at end");
  });
});

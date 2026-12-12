import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createFileThumbnail, getThumbnailKind } from "../utils/fileThumbnail";

describe("file thumbnails", () => {
  it("classifies files by extension or mime type", () => {
    expect(getThumbnailKind("logo.PNG")).toBe("image");
    expect(getThumbnailKind("arte.svg")).toBe("image");
    expect(getThumbnailKind("catalogo.pdf")).toBe("pdf");
    expect(getThumbnailKind("arte.ai")).toBe("pdf");
    expect(getThumbnailKind("sin-extension", "image/jpeg")).toBe("image");
    expect(getThumbnailKind("diseno.psd")).toBe("unsupported");
    expect(getThumbnailKind("logo.cdr")).toBe("unsupported");
  });

  it("never rejects: unsupported or undecodable files resolve to null", async () => {
    await expect(createFileThumbnail(new Blob(["x"]), "diseno.psd")).resolves.toBeNull();
    await expect(createFileThumbnail(new Blob(["not an image"]), "roto.png")).resolves.toBeNull();
    await expect(createFileThumbnail(null)).resolves.toBeNull();
  });
});

describe("order_file_thumbnails migration contract", () => {
  const sql = readFileSync("supabase/migrations/20261212170000_order_file_thumbnails.sql", "utf8");

  it("is RLS protected, read-only for authenticated users and anonymous-proof", () => {
    expect(sql).toContain("alter table public.order_file_thumbnails enable row level security");
    expect(sql).toContain("revoke all on public.order_file_thumbnails from public, anon, authenticated");
    expect(sql).toContain("grant select on public.order_file_thumbnails to authenticated");
    expect(sql).toMatch(/exists \(select 1 from public\.order_files f where f\.id = order_file_thumbnails\.order_file_id\)/);
    expect(sql).not.toMatch(/for (insert|update|delete)/i);
  });

  it("writes only through a validated security definer command that excludes payments", () => {
    expect(sql).toContain("security definer set search_path = ''");
    expect(sql).toContain("revoke all on function public.set_order_file_thumbnail(uuid, uuid, text, text, integer, integer) from public, anon");
    expect(sql).toContain("v_file.category = 'payment'");
    // NULL-safe authorization: a NULL operand must never skip the permission exception.
    expect(sql).toContain("coalesce(v_actor in (v_order.created_by, v_order.seller_id, v_order.designer_id, v_order.quote_id), false)");
    expect(sql).toContain("coalesce(public.current_profile_is_admin(), false)");
    expect(sql).toContain("^data:image/webp;base64,");
    expect(sql).not.toMatch(/data:image\/svg/i);
  });
});

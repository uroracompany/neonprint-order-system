import { HANDOVER_COLUMNS } from "./handover";

// Proyección compartida para colas operativas. Las vistas de lista necesitan
// estos campos para filtros, tarjetas, acciones y el detalle existente; los
// blobs/arrays legacy se cargan solo cuando el flujo de detalle los requiere.
const OPERATIONAL_ORDER_COLUMNS = [
  "id",
  "client_id",
  "client_name",
  "client_contact",
  "description",
  "material",
  "size",
  "quantity",
  "price",
  "status",
  "payment_status",
  "created_at",
  "updated_at",
  "created_by",
  "seller_id",
  "designer_id",
  "quote_id",
  "production_id",
  "delivery_id",
  "order_type",
  "order_design_type",
  "termination_type",
  "delivery_date",
  "invoice_number",
  "invoice_assignment_mode",
  "invoice_payment",
  "production_authorized_at",
  "production_authorized_by",
  "preview_image",
  "order_file_url",
  "reference_images",
  "return_reason",
  "returned_to_designer_at",
  "cancellation_reason",
  "is_archived",
  "is_archived_designer",
  "is_archived_quote",
  "is_archived_admin",
  "is_archived_production",
  "is_archived_delivery",
  "tracking_token",
  "operational_status",
  "blocked_reason_category",
  "blocked_reason_detail",
  "blocked_owner_id",
  "blocked_at",
  "blocked_expected_resolution_at",
  "commercial_review_required",
  "delivered_at",
  "delivery_note",
  "express",
].join(",");

// Producción works file by file. The database gives each person only the ones they may work on.
export const PRODUCTION_ORDER_SELECT = [
  OPERATIONAL_ORDER_COLUMNS,
  "order_production_files(id,order_id,url,filename,public_label,production_area_code,print_type,printer_id,machine_started_at,status,problem,problem_at,problem_file_ids,problem_answer,stop_reason,stopped_at,assigned_to,completed_at,created_at,updated_at,order_file_id,material_names,termination_name,design_asset_role,order_files(id,size_bytes))",
].join(",");

// Entrega sees what it hands over, and who handed over what is already gone.
export const DELIVERY_ORDER_SELECT = [
  OPERATIONAL_ORDER_COLUMNS,
  "order_production_files(id,order_id,url,filename,public_label,production_area_code,print_type,status,order_file_id,created_at,order_files(id,size_bytes))",
  HANDOVER_COLUMNS,
].join(",");

export const QUOTE_ORDER_SELECT = [
  OPERATIONAL_ORDER_COLUMNS,
  "order_production_files(id,order_id,url,filename,public_label,production_area_code,material_names,termination_name,status,updated_at,design_asset_role)",
  "order_files(id,provider,bucket,object_key,category,status,deleted_at,content_type,payment_image_verified_at)",
].join(",");

// A Semi-Administrador works any stage: the files as Diseño and Producción have them, and who handed the order over.
export const SEMI_ADMIN_ORDER_SELECT = [
  OPERATIONAL_ORDER_COLUMNS,
  "updated_by",
  "order_production_files(id,order_id,url,filename,public_label,production_area_code,print_type,status,problem,problem_at,problem_file_ids,problem_answer,stop_reason,stopped_at,order_file_id,material_names,termination_name,design_asset_role,created_at,updated_at,order_files(id,size_bytes))",
  "order_production_assignments(production_area_code,assigned_to)",
  "order_files(id,order_id,provider,bucket,object_key,original_filename,content_type,size_bytes,category,status,deleted_at,uploaded_by,payment_image_verified_at)",
  HANDOVER_COLUMNS,
].join(",");

// Administración also says for how long an order has not moved, and works its files as Producción does.
export const ADMIN_ORDER_SELECT = `${SEMI_ADMIN_ORDER_SELECT.replace("print_type,status,", "print_type,printer_id,machine_started_at,assigned_to,completed_at,status,")},status_changed_at`;

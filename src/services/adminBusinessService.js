// The numbers of the business, for Administración. Each one is a database function that only answers to an administrator and adds
// everything up; these wrappers return its original { data, error }.
import { supabase } from "../../supabaseClient";

/** `month`: "2026-12-01", or null for the one of today. */
export const readBusinessSummary = (month = null) => supabase.rpc("admin_business_summary", { p_month: month });

/** `amount`: null leaves the month without a goal. */
export const saveBusinessGoal = (month, amount) => supabase.rpc("admin_set_business_goal", { p_month: month, p_amount: amount });

/** Every client with what they bought in six months, what they owe and their last order. */
export const listClientAccounts = () => supabase.rpc("admin_list_client_accounts");

/** What each person did in this month and the two before: [{ person_id, kind, month, value }]. */
export const listTeamWork = () => supabase.rpc("admin_list_team_work");

/** In how many orders of this month each material and each finish was used: [{ kind, name, orders }]. */
export const listWorkshopUse = () => supabase.rpc("admin_list_workshop_use");

/** The orders on credit that nobody has settled. */
export const listOpenCredits = () => supabase
  .from("accounts_receivable")
  .select("id,order_id,client_id,invoice_number,issued_at,client:clients(name,phone)")
  .eq("status", "open");

/** The numbers of Analítica between two days and in the period before. Every day is "2026-12-01"; `to` is the first one after it. */
export const readBusinessAnalytics = ({ from, to, before }) => supabase.rpc("admin_business_analytics", { p_from: from, p_to: to, p_before: before });

/** What each person, department and printer did between two days and in the period before, with the days of readBusinessAnalytics. */
export const readTeamProductivity = ({ from, to, before }) => supabase.rpc("admin_team_productivity", { p_from: from, p_to: to, p_before: before });

/** What is paid each month, from this one on. `materialsShare`: of each peso that is sold, from 0 to 0.94. */
export const saveBusinessCosts = ({ payroll, rent, power, other, materialsShare }) => supabase.rpc("admin_set_business_costs", {
  p_payroll: payroll, p_rent: rent, p_power: power, p_other: other, p_materials_share: materialsShare,
});

import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { assertSafeStagingTarget } from "./bootstrap-staging-schema.mjs";

export const STAGING_USER_ROLES = [
  "admin",
  "semi_admin",
  "seller",
  "designer",
  "quote",
  "digital_producer",
  "dtf_producer",
  "ploteo_producer",
  "delivery",
];

export const STAGING_EMAIL_DOMAIN = "staging.neonprint.test";

export const stagingEmailFor = (role) => `${role}@${STAGING_EMAIL_DOMAIN}`;

/** 24 random characters from an unambiguous alphabet. Never logged by the app, only printed once to the terminal. */
export function generatePassword(length = 24, random = randomBytes) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = random(length);
  let value = "";
  for (let index = 0; index < length; index += 1) value += alphabet[bytes[index] % alphabet.length];
  return value;
}

export async function seedStagingUsers({ connectionString, confirm = false, log = console } = {}) {
  const host = assertSafeStagingTarget(connectionString);
  if (!confirm) throw new Error("Pass --confirm-staging to acknowledge the target is the staging project.");

  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();
  const created = [];
  try {
    await client.query("begin");
    for (const role of STAGING_USER_ROLES) {
      const email = stagingEmailFor(role);
      const existing = await client.query("select id from auth.users where email = $1", [email]);
      if (existing.rowCount > 0) continue;

      const password = generatePassword();
      const inserted = await client.query(
        `insert into auth.users (
           instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
           raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
           confirmation_token, recovery_token, email_change_token_new, email_change
         ) values (
           '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
           $1::text, extensions.crypt($2::text, extensions.gen_salt('bf')), now(),
           '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(),
           '', '', '', ''
         ) returning id`,
        [email, password],
      );
      const userId = inserted.rows[0].id;
      await client.query(
        `insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
         values (gen_random_uuid(), $1::uuid, $3::text, jsonb_build_object('sub', $3::text, 'email', $2::text), 'email', now(), now(), now())`,
        [userId, email, userId],
      );
      await client.query(
        `insert into public.profiles (id, name, role, email, employment_status)
         values ($1::uuid, $2::text, $3::text, $4::text, true)
         on conflict (id) do update set role = excluded.role, name = excluded.name, email = excluded.email`,
        [userId, `Staging ${role}`, role, email],
      );
      created.push({ role, email, password });
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }

  log.log(`Staging users on ${host}: ${created.length} created, ${STAGING_USER_ROLES.length - created.length} already existed.`);
  if (created.length > 0) {
    log.log("Save these credentials in your password manager NOW; they are not stored anywhere else:\n");
    for (const { role, email, password } of created) log.log(`${role.padEnd(18)} ${email.padEnd(42)} ${password}`);
  }
  return created.map(({ role, email }) => ({ role, email }));
}

const scriptPath = process.argv[1] ? resolve(process.argv[1]) : null;
if (scriptPath && import.meta.url === pathToFileURL(scriptPath).href) {
  try {
    await seedStagingUsers({
      connectionString: process.env.STAGING_DATABASE_URL,
      confirm: process.argv.includes("--confirm-staging"),
    });
  } catch (error) {
    console.error(`seed-staging-users: ${error.message}`);
    process.exit(1);
  }
}

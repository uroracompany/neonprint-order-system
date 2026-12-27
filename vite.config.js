import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { handleAdminCreateUser } from './server/admin-create-user-handler.js'
import { handleAdminUpdateUser } from './server/admin-update-user-handler.js'
import { handleAdminListUsers } from './server/admin-list-users-handler.js'
import { handleAdminSetUserStatus } from './server/admin-set-user-status-handler.js'
import { handleAdminRetireClient, handleAdminRetireUser, handleAdminRestoreClient, handleAdminRestoreUser, handleAdminUserRetirementPreflight } from './server/admin-retirement-handler.js'
import { handleSellerOrderAction } from './server/seller-order-actions-handler.js'
import { handlePublicTracking } from './server/public-tracking-handler.js'
import {
  handleCompleteFileUpload,
  handleFileDownloadUrl,
  handleImportRemoteFile,
  handleInitiateFileUpload,
  handleResolveOrderAssetDownload,
} from './server/storage-gateway.js'

// Serves an /api path in development the way its Vercel Function does in production.
function createApiHandler(path, handler) {
  return {
    name: `api-handler-${path}`,
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), "");

      server.middlewares.use(path, (req, res, next) => {
        if (req.method !== "POST") return next();

        const reply = (status, body) => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(body));
        };

        let rawBody = "";
        let bodyTooLarge = false;
        req.on("data", (chunk) => {
          if (bodyTooLarge) return;
          rawBody += chunk;
          bodyTooLarge = rawBody.length > 1_000_000;
        });

        req.on("end", async () => {
          try {
            if (bodyTooLarge) {
              reply(413, { code: "PAYLOAD_TOO_LARGE", error: "La solicitud supera el limite permitido." });
              return;
            }
            // Dev only: slow connections to Supabase can stall a call for ~10-20s,
            // so give the handler room instead of failing a request that would finish.
            const HANDLER_TIMEOUT_MS = 60000;
            const startedAt = Date.now();
            const result = await Promise.race([
              handler(rawBody ? JSON.parse(rawBody) : {}, { ...env, authHeader: req.headers["authorization"] || "" }),
              new Promise((_, reject) =>
                setTimeout(() => reject(new Error("El servicio no respondio a tiempo.")), HANDLER_TIMEOUT_MS)
              ),
            ]);
            const elapsed = Date.now() - startedAt;
            if (elapsed > 3000) console.warn(`[api ${path}] was slow: ${elapsed}ms (status ${result.status})`);
            reply(result.status, result.body);
          } catch (error) {
            // Show the real cause in the dev terminal; the browser only gets a generic message.
            console.error(`[api ${path}] handler failed:`, error);
            reply(500, {
              code: "INTERNAL",
              error: "Ocurrió un problema interno. Inténtalo nuevamente en unos minutos.",
            });
          }
        });
      });
    },
  };
}

function createActionsHandler(path, actions) {
  return createApiHandler(path, async ({ action, ...payload }, env) => {
    const handler = actions[action];
    if (!handler) return { status: 400, body: { error: `Accion no valida: ${action}` } };
    return handler(payload, env);
  });
}

const ADMIN_ACTIONS = {
  "list-users": handleAdminListUsers,
  "create-user": handleAdminCreateUser,
  "update-user": handleAdminUpdateUser,
  "set-user-status": handleAdminSetUserStatus,
  "retirement-preflight": handleAdminUserRetirementPreflight,
  "retire-user": handleAdminRetireUser,
  "restore-user": handleAdminRestoreUser,
  "retire-client": handleAdminRetireClient,
  "restore-client": handleAdminRestoreClient,
};

const FILES_ACTIONS = {
  "initiate-upload": handleInitiateFileUpload,
  "import-url": handleImportRemoteFile,
  "download-url": handleFileDownloadUrl,
  "resolve-download": handleResolveOrderAssetDownload,
  "complete-upload": handleCompleteFileUpload,
};

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
return {
    plugins: [
      react(),
      tailwindcss(),
      createActionsHandler("/api/admin", ADMIN_ACTIONS),
      createActionsHandler("/api/files", FILES_ACTIONS),
      createApiHandler("/api/seller-orders", handleSellerOrderAction),
      createApiHandler("/api/tracking", handlePublicTracking),
    ],
    // Working copies and tool output hold tens of thousands of files; watching
    // them keeps the dev server from answering. Anchored to this folder so a
    // server started inside a working copy still watches its own source.
    server: {
      watch: { ignored: [".claude", ".opencode", "output", "dist"].map((dir) => `${process.cwd().replaceAll("\\", "/")}/${dir}/**`) },
    },
    // Production clients must not receive raw errors through browser console output.
    esbuild: mode === "production" ? { drop: ["console", "debugger"] } : undefined,
  };
})

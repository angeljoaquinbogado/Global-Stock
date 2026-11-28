import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import {
  decryptIntegrationCredentials,
  PlatformIntegrationError,
  type SupportedPlatform,
  syncPlatformCatalog
} from "@/lib/integration-platforms";
import { authorizeBusinessRequest } from "@/lib/server-auth";
import {
  guardApiRequest,
  noStoreHeaders,
  readJsonBody,
  securityErrorResponse
} from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SyncPayload = {
  businessId?: string;
  accountId?: string;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLATFORMS = new Set<SupportedPlatform>([
  "mercadolibre",
  "tiendanube",
  "shopify",
  "woocommerce"
]);

export async function POST(request: Request) {
  let body: SyncPayload;
  try {
    body = await readJsonBody<SyncPayload>(request, 4_000);
  } catch (error) {
    return (
      securityErrorResponse(error) ??
      NextResponse.json(
        { code: "INVALID_REQUEST", error: "Solicitud inválida." },
        { status: 400, headers: noStoreHeaders() }
      )
    );
  }

  const businessId = typeof body.businessId === "string" ? body.businessId.trim() : "";
  const accountId = typeof body.accountId === "string" ? body.accountId.trim() : "";

  if (!UUID_PATTERN.test(businessId) || !UUID_PATTERN.test(accountId)) {
    return NextResponse.json(
      { code: "INVALID_TARGET", error: "Cuenta o negocio inválido." },
      { status: 400, headers: noStoreHeaders() }
    );
  }

  const auth = await authorizeBusinessRequest(request, businessId, [
    "owner",
    "admin",
    "manager",
    "inventory"
  ]);
  if (!auth.ok) {
    return NextResponse.json(
      { code: auth.code, error: "Sin permisos para sincronizar este negocio." },
      { status: auth.status, headers: noStoreHeaders() }
    );
  }

  try {
    guardApiRequest(request, {
      scope: "integration-sync",
      limit: 30,
      identity: auth.userId
    });
  } catch (error) {
    return (
      securityErrorResponse(error) ??
      NextResponse.json(
        { code: "REQUEST_BLOCKED", error: "Demasiadas sincronizaciones seguidas." },
        { status: 429, headers: noStoreHeaders() }
      )
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const bearer = request.headers.get("authorization")?.trim() ?? "";
  if (!supabaseUrl || !anonKey || !bearer.startsWith("Bearer ")) {
    return NextResponse.json(
      { code: "AUTH_NOT_CONFIGURED", error: "Autenticación no configurada." },
      { status: 503, headers: noStoreHeaders() }
    );
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: bearer } }
  });

  const { data: rows, error: lookupError } = await userClient.rpc(
    "global_stock_read_integration_secret_for_sync",
    {
      target_business_id: businessId,
      target_account_id: accountId
    }
  );

  const account = Array.isArray(rows) ? rows[0] : rows;
  if (lookupError || !account?.account_id) {
    return NextResponse.json(
      { code: "ACCOUNT_NOT_FOUND", error: "No encontramos la cuenta solicitada en este negocio." },
      { status: 404, headers: noStoreHeaders() }
    );
  }

  const provider = String(account.provider || "").toLowerCase();
  if (!PLATFORMS.has(provider as SupportedPlatform)) {
    return NextResponse.json(
      {
        code: "UNSUPPORTED_SYNC",
        error: "Usá el conector de sitio propio para sincronizar esta tienda."
      },
      { status: 400, headers: noStoreHeaders() }
    );
  }

  const credentials = account.encrypted_access_token
    ? decryptIntegrationCredentials(String(account.encrypted_access_token))
    : null;

  if (!credentials) {
    await userClient.rpc("global_stock_record_integration_sync", {
      target_business_id: businessId,
      target_account_id: accountId,
      target_status: "pending_credentials",
      target_last_error: "Faltan credenciales válidas para sincronizar."
    });
    return NextResponse.json(
      {
        code: "PENDING_CREDENTIALS",
        status: "pending_credentials",
        error: "Esta tienda está pendiente de credenciales. Volvé a cargarle su token."
      },
      { status: 400, headers: noStoreHeaders() }
    );
  }

  try {
    const products = await syncPlatformCatalog(
      provider as SupportedPlatform,
      credentials,
      String(account.external_account_id || "")
    );
    const syncedAt = new Date().toISOString();

    await userClient.rpc("global_stock_record_integration_sync", {
      target_business_id: businessId,
      target_account_id: accountId,
      target_status: "connected",
      target_last_error: null
    });

    const metadata =
      account.metadata && typeof account.metadata === "object"
        ? (account.metadata as { storeUrl?: string; currency?: string })
        : {};

    return NextResponse.json(
      {
        ok: true,
        status: "connected",
        syncedAt,
        store: {
          id: String(account.account_id),
          name: String(account.display_name || provider),
          url: String(metadata.storeUrl || ""),
          currency: String(metadata.currency || "ARS"),
          platform: provider
        },
        products
      },
      { headers: noStoreHeaders() }
    );
  } catch (error) {
    const errorMessage =
      error instanceof PlatformIntegrationError
        ? error.message
        : "Error al sincronizar el catálogo de la plataforma.";

    await userClient.rpc("global_stock_record_integration_sync", {
      target_business_id: businessId,
      target_account_id: accountId,
      target_status: "error",
      target_last_error: errorMessage
    });

    return NextResponse.json(
      {
        code: error instanceof PlatformIntegrationError ? error.code : "SYNC_ERROR",
        status: "error",
        error: errorMessage
      },
      {
        status: error instanceof PlatformIntegrationError ? error.status : 502,
        headers: noStoreHeaders()
      }
    );
  }
}

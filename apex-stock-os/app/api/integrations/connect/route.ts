import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import {
  encryptIntegrationCredentials,
  PlatformIntegrationError,
  type PlatformCredentials,
  type SupportedPlatform,
  verifyPlatformCredentials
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

type ConnectPayload = {
  businessId?: string;
  provider?: string;
  displayName?: string;
  credentials?: PlatformCredentials;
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
  let body: ConnectPayload;
  try {
    body = await readJsonBody<ConnectPayload>(request, 12_000);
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
  const providerRaw = typeof body.provider === "string" ? body.provider.trim().toLowerCase() : "";

  if (!UUID_PATTERN.test(businessId)) {
    return NextResponse.json(
      { code: "INVALID_BUSINESS", error: "Negocio inválido." },
      { status: 400, headers: noStoreHeaders() }
    );
  }

  if (!PLATFORMS.has(providerRaw as SupportedPlatform)) {
    return NextResponse.json(
      { code: "INVALID_PROVIDER", error: "Plataforma no soportada." },
      { status: 400, headers: noStoreHeaders() }
    );
  }
  const provider = providerRaw as SupportedPlatform;

  const auth = await authorizeBusinessRequest(request, businessId, ["owner", "admin"]);
  if (!auth.ok) {
    return NextResponse.json(
      { code: auth.code, error: "Solo propietarios o administradores pueden conectar tiendas." },
      { status: auth.status, headers: noStoreHeaders() }
    );
  }

  try {
    guardApiRequest(request, {
      scope: "integration-connect",
      limit: 20,
      identity: auth.userId
    });
  } catch (error) {
    return (
      securityErrorResponse(error) ??
      NextResponse.json(
        { code: "REQUEST_BLOCKED", error: "Demasiados intentos. Esperá un momento." },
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

  try {
    const verified = await verifyPlatformCredentials(provider, body.credentials ?? {});
    const encrypted = encryptIntegrationCredentials(verified.sanitizedCredentials);
    const displayName =
      typeof body.displayName === "string" && body.displayName.trim().length >= 2
        ? body.displayName.trim().slice(0, 120)
        : verified.defaultDisplayName;

    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: bearer } }
    });

    const { data: accountId, error: rpcError } = await userClient.rpc(
      "global_stock_upsert_integration_connection",
      {
        target_business_id: businessId,
        target_provider: provider,
        target_external_account_id: verified.externalAccountId,
        target_display_name: displayName,
        target_status: "connected",
        target_scopes: verified.scopes,
        target_metadata: {
          platform: provider,
          storeUrl: verified.storeUrl,
          currency: verified.currency
        },
        target_encrypted_access_token: encrypted,
        target_encrypted_refresh_token: null,
        target_last_error: null
      }
    );

    if (rpcError || !accountId) {
      return NextResponse.json(
        {
          code: "SAVE_FAILED",
          error: "Las credenciales son válidas pero no pudimos guardar la conexión en la base de datos."
        },
        { status: 500, headers: noStoreHeaders() }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        accountId,
        provider,
        displayName,
        status: "connected",
        storeUrl: verified.storeUrl,
        currency: verified.currency
      },
      { headers: noStoreHeaders() }
    );
  } catch (error) {
    if (error instanceof PlatformIntegrationError) {
      return NextResponse.json(
        { code: error.code, error: error.message },
        { status: error.status, headers: noStoreHeaders() }
      );
    }
    return NextResponse.json(
      { code: "CONNECT_ERROR", error: "No pudimos completar la conexión con la plataforma." },
      { status: 500, headers: noStoreHeaders() }
    );
  }
}

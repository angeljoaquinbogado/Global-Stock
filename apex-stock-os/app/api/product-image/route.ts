import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import {
  generateProductImageAnswer,
  IntelligenceNotConfiguredError,
  IntelligenceProviderError,
  isIntelligenceConfigured
} from "@/lib/ai-provider";
import {
  authorizeApiRequest,
  authorizeBusinessRequest
} from "@/lib/server-auth";
import {
  guardApiRequest,
  noStoreHeaders,
  readJsonBody,
  securityErrorResponse
} from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ProductImageRequest = {
  businessId?: string;
  name?: string;
  category?: string;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  if (!isIntelligenceConfigured()) {
    return NextResponse.json(
      { code: "AI_NOT_CONNECTED", configured: false },
      { status: 503, headers: noStoreHeaders() }
    );
  }

  const authorization = await authorizeApiRequest(request);
  if (!authorization.ok) {
    return NextResponse.json(
      { code: authorization.code, configured: false },
      { status: authorization.status, headers: noStoreHeaders() }
    );
  }

  try {
    guardApiRequest(request, {
      scope: "product-image",
      limit: 15,
      identity: authorization.userId
    });
  } catch (error) {
    return (
      securityErrorResponse(error) ??
      NextResponse.json(
        { code: "REQUEST_BLOCKED" },
        { status: 403, headers: noStoreHeaders() }
      )
    );
  }

  let body: ProductImageRequest;
  try {
    body = await readJsonBody<ProductImageRequest>(request, 4_000);
  } catch (error) {
    return (
      securityErrorResponse(error) ??
      NextResponse.json(
        { code: "INVALID_REQUEST" },
        { status: 400, headers: noStoreHeaders() }
      )
    );
  }

  const businessId = typeof body.businessId === "string" ? body.businessId.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim() : "";

  if (!UUID_PATTERN.test(businessId)) {
    return NextResponse.json(
      { code: "INVALID_BUSINESS" },
      { status: 400, headers: noStoreHeaders() }
    );
  }

  if (!name || name.length > 120 || category.length > 80) {
    return NextResponse.json(
      { code: "INVALID_PRODUCT_INPUT" },
      { status: 400, headers: noStoreHeaders() }
    );
  }

  const businessAuth = await authorizeBusinessRequest(request, businessId);
  if (!businessAuth.ok) {
    return NextResponse.json(
      { code: businessAuth.code },
      { status: businessAuth.status, headers: noStoreHeaders() }
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const bearerToken = request.headers.get("authorization")?.trim();
  if (!supabaseUrl || !publishableKey || !bearerToken?.startsWith("Bearer ")) {
    return NextResponse.json(
      { code: "AUTH_NOT_CONFIGURED" },
      { status: 503, headers: noStoreHeaders() }
    );
  }

  const merchantClient = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: bearerToken } }
  });

  const { data: consent, error: consentError } = await merchantClient
    .from("global_stock_ai_data_consents")
    .select("approved")
    .eq("user_id", authorization.userId)
    .eq("business_id", businessId)
    .maybeSingle();

  if (consentError || consent?.approved !== true) {
    return NextResponse.json(
      { code: "AI_CONSENT_REQUIRED" },
      { status: 403, headers: noStoreHeaders() }
    );
  }

  const { data: quota, error: quotaError } = await merchantClient.rpc(
    "global_stock_ai_allow_request"
  );
  if (quotaError || !quota || typeof quota !== "object") {
    return NextResponse.json(
      { code: "AI_USAGE_PROTECTION_UNAVAILABLE" },
      { status: 503, headers: noStoreHeaders() }
    );
  }

  const quotaState = quota as { allowed?: boolean; retryAfter?: number };
  if (quotaState.allowed !== true) {
    const retryAfter = Math.max(
      1,
      Math.min(86400, Math.trunc(Number(quotaState.retryAfter) || 60))
    );
    return NextResponse.json(
      { code: "AI_RATE_LIMIT", retryAfter },
      {
        status: 429,
        headers: { ...noStoreHeaders(), "Retry-After": String(retryAfter) }
      }
    );
  }

  try {
    const generated = await generateProductImageAnswer({ name, category });
    return NextResponse.json(
      {
        mimeType: generated.mimeType,
        base64: generated.base64,
        configured: true
      },
      { headers: noStoreHeaders() }
    );
  } catch (error) {
    if (error instanceof IntelligenceNotConfiguredError) {
      return NextResponse.json(
        { code: "AI_NOT_CONNECTED", configured: false },
        { status: 503, headers: noStoreHeaders() }
      );
    }

    const status =
      error instanceof IntelligenceProviderError ? error.status : undefined;
    const code =
      status === 429
        ? "AI_PROVIDER_RATE_LIMIT"
        : status === 401 || status === 403
          ? "AI_PROVIDER_AUTH"
          : status === 404
            ? "AI_PROVIDER_MODEL_UNAVAILABLE"
            : status !== undefined && status >= 500
              ? "AI_PROVIDER_UPSTREAM"
              : error instanceof Error && error.name === "AbortError"
                ? "AI_PROVIDER_TIMEOUT"
                : "AI_IMAGE_UNAVAILABLE";

    console.error("[Product Image AI] provider failure", {
      code,
      status: status ?? null
    });

    return NextResponse.json(
      { code, configured: true },
      {
        status: code === "AI_PROVIDER_RATE_LIMIT" ? 503 : 502,
        headers: noStoreHeaders()
      }
    );
  }
}

import crypto from "node:crypto";

import { assertPublicStoreUrl } from "@/lib/remote-store";

export type SupportedPlatform =
  | "mercadolibre"
  | "tiendanube"
  | "shopify"
  | "woocommerce";

export type PlatformCredentials = {
  accessToken?: string;
  storeId?: string;
  storeUrl?: string;
  consumerKey?: string;
  consumerSecret?: string;
};

export type NormalizedCatalogProduct = {
  externalId: string;
  name: string;
  description?: string;
  price: number;
  stock: number;
  cost: number | null;
  category?: string;
  barcode?: string;
  image?: string;
  images?: string[];
  active?: boolean;
};

function secretKey() {
  const configured =
    process.env.GLOBAL_STOCK_CONNECTOR_SECRET?.trim() ||
    process.env.GLOBAL_STOCK_INTEGRATION_SECRET?.trim();

  if (configured && configured.length >= 32) {
    return crypto.createHash("sha256").update(configured).digest();
  }

  if (process.env.NODE_ENV !== "production") {
    return crypto
      .createHash("sha256")
      .update("global-stock-local-dev-integration-secret-2026")
      .digest();
  }

  throw new Error("INTEGRATION_SECRET_NOT_CONFIGURED");
}

export function encryptIntegrationCredentials(credentials: PlatformCredentials) {
  const key = secretKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(credentials), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    "v1",
    iv.toString("base64url"),
    ciphertext.toString("base64url"),
    tag.toString("base64url")
  ].join(".");
}

export function decryptIntegrationCredentials(
  payload: string
): PlatformCredentials | null {
  try {
    const [version, ivRaw, cipherRaw, tagRaw] = payload.split(".");
    if (version !== "v1" || !ivRaw || !cipherRaw || !tagRaw) return null;
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      secretKey(),
      Buffer.from(ivRaw, "base64url")
    );
    decipher.setAuthTag(Buffer.from(tagRaw, "base64url"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(cipherRaw, "base64url")),
      decipher.final()
    ]).toString("utf8");
    const parsed = JSON.parse(plaintext) as PlatformCredentials;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 10_000
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      cache: "no-store",
      redirect: "manual",
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

export class PlatformIntegrationError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = "PlatformIntegrationError";
  }
}

export async function verifyPlatformCredentials(
  provider: SupportedPlatform,
  raw: PlatformCredentials
): Promise<{
  externalAccountId: string;
  defaultDisplayName: string;
  storeUrl: string | null;
  currency: string;
  scopes: string[];
  sanitizedCredentials: PlatformCredentials;
}> {
  if (provider === "mercadolibre") {
    const accessToken = raw.accessToken?.trim() ?? "";
    if (accessToken.length < 16 || accessToken.length > 600) {
      throw new PlatformIntegrationError(
        "MISSING_CREDENTIALS",
        400,
        "Ingresá un Access Token válido de Mercado Libre."
      );
    }

    let response: Response;
    try {
      response = await fetchWithTimeout("https://api.mercadolibre.com/users/me", {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${accessToken}`
        }
      });
    } catch {
      throw new PlatformIntegrationError(
        "PLATFORM_UNREACHABLE",
        502,
        "No se pudo contactar a Mercado Libre para validar el token."
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new PlatformIntegrationError(
        "INVALID_CREDENTIALS",
        401,
        "Mercado Libre rechazó el Access Token ingresado."
      );
    }
    if (!response.ok) {
      throw new PlatformIntegrationError(
        "PLATFORM_ERROR",
        502,
        `Mercado Libre devolvió HTTP ${response.status}.`
      );
    }

    const me = (await response.json().catch(() => ({}))) as {
      id?: number | string;
      nickname?: string;
      permalink?: string;
      site_id?: string;
    };

    if (!me?.id) {
      throw new PlatformIntegrationError(
        "INVALID_PLATFORM_RESPONSE",
        502,
        "Mercado Libre no devolvió el identificador de la cuenta."
      );
    }

    return {
      externalAccountId: String(me.id),
      defaultDisplayName: me.nickname || `Mercado Libre ${me.id}`,
      storeUrl: me.permalink || "https://www.mercadolibre.com.ar",
      currency: me.site_id === "MLB" ? "BRL" : "ARS",
      scopes: ["catalog:read", "inventory:read", "orders:read"],
      sanitizedCredentials: { accessToken, storeId: String(me.id) }
    };
  }

  if (provider === "tiendanube") {
    const storeId = raw.storeId?.trim() ?? "";
    const accessToken = raw.accessToken?.trim() ?? "";
    if (!/^\d{2,20}$/.test(storeId) || accessToken.length < 16 || accessToken.length > 600) {
      throw new PlatformIntegrationError(
        "MISSING_CREDENTIALS",
        400,
        "Ingresá el ID numérico de tienda y el Access Token de Tiendanube."
      );
    }

    let response: Response;
    try {
      response = await fetchWithTimeout(
        `https://api.tiendanube.com/v1/${encodeURIComponent(storeId)}/store`,
        {
          headers: {
            Accept: "application/json",
            Authentication: `bearer ${accessToken}`,
            "User-Agent": "GlobalStock/1.0 (integraciones@globalstock.app)"
          }
        }
      );
    } catch {
      throw new PlatformIntegrationError(
        "PLATFORM_UNREACHABLE",
        502,
        "No se pudo contactar a Tiendanube para validar las credenciales."
      );
    }

    if (response.status === 401 || response.status === 403 || response.status === 404) {
      throw new PlatformIntegrationError(
        "INVALID_CREDENTIALS",
        401,
        "Tiendanube rechazó el ID de tienda o el Access Token."
      );
    }
    if (!response.ok) {
      throw new PlatformIntegrationError(
        "PLATFORM_ERROR",
        502,
        `Tiendanube devolvió HTTP ${response.status}.`
      );
    }

    const shop = (await response.json().catch(() => ({}))) as {
      id?: number | string;
      name?: Record<string, string> | string;
      original_domain?: string;
      main_currency?: string;
    };

    const resolvedName =
      typeof shop.name === "string"
        ? shop.name
        : shop.name?.es || shop.name?.pt || shop.name?.en || `Tiendanube ${storeId}`;

    const domain = shop.original_domain
      ? `https://${shop.original_domain.replace(/^https?:\/\//i, "")}`
      : null;

    return {
      externalAccountId: String(shop.id || storeId),
      defaultDisplayName: resolvedName,
      storeUrl: domain,
      currency: shop.main_currency || "ARS",
      scopes: ["catalog:read", "inventory:read", "orders:read"],
      sanitizedCredentials: { storeId, accessToken }
    };
  }

  if (provider === "shopify") {
    const rawUrl = raw.storeUrl?.trim() ?? "";
    const accessToken = raw.accessToken?.trim() ?? "";
    if (!rawUrl || accessToken.length < 16 || accessToken.length > 600) {
      throw new PlatformIntegrationError(
        "MISSING_CREDENTIALS",
        400,
        "Ingresá la URL de tu tienda Shopify y el Admin API Access Token."
      );
    }

    const publicUrl = await assertPublicStoreUrl(rawUrl).catch(() => {
      throw new PlatformIntegrationError(
        "INVALID_STORE_URL",
        400,
        "La URL de la tienda debe ser pública y comenzar con https://."
      );
    });

    let response: Response;
    try {
      response = await fetchWithTimeout(
        `${publicUrl.origin}/admin/api/2024-10/shop.json`,
        {
          headers: {
            Accept: "application/json",
            "X-Shopify-Access-Token": accessToken
          }
        }
      );
    } catch {
      throw new PlatformIntegrationError(
        "PLATFORM_UNREACHABLE",
        502,
        "No se pudo contactar a la tienda Shopify."
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new PlatformIntegrationError(
        "INVALID_CREDENTIALS",
        401,
        "Shopify rechazó el Access Token ingresado."
      );
    }
    if (!response.ok) {
      throw new PlatformIntegrationError(
        "PLATFORM_ERROR",
        502,
        `Shopify devolvió HTTP ${response.status}.`
      );
    }

    const payload = (await response.json().catch(() => ({}))) as {
      shop?: { id?: number | string; name?: string; currency?: string; domain?: string };
    };
    if (!payload.shop?.id) {
      throw new PlatformIntegrationError(
        "INVALID_PLATFORM_RESPONSE",
        502,
        "Shopify no devolvió los datos de la tienda."
      );
    }

    return {
      externalAccountId: String(payload.shop.id),
      defaultDisplayName: payload.shop.name || publicUrl.hostname,
      storeUrl: publicUrl.origin,
      currency: payload.shop.currency || "USD",
      scopes: ["catalog:read", "inventory:read"],
      sanitizedCredentials: { storeUrl: publicUrl.origin, accessToken }
    };
  }

  // WooCommerce
  const rawUrl = raw.storeUrl?.trim() ?? "";
  const consumerKey = raw.consumerKey?.trim() ?? "";
  const consumerSecret = raw.consumerSecret?.trim() ?? "";
  if (
    !rawUrl ||
    consumerKey.length < 10 ||
    consumerKey.length > 200 ||
    consumerSecret.length < 10 ||
    consumerSecret.length > 200
  ) {
    throw new PlatformIntegrationError(
      "MISSING_CREDENTIALS",
      400,
      "Ingresá la URL de WooCommerce, Consumer Key y Consumer Secret."
    );
  }

  const publicUrl = await assertPublicStoreUrl(rawUrl).catch(() => {
    throw new PlatformIntegrationError(
      "INVALID_STORE_URL",
      400,
      "La URL de WooCommerce debe ser pública y comenzar con https://."
    );
  });

  const authHeader =
    "Basic " + Buffer.from(`${consumerKey}:${consumerSecret}`, "utf8").toString("base64");

  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${publicUrl.origin}/wp-json/wc/v3/products?per_page=1`,
      {
        headers: {
          Accept: "application/json",
          Authorization: authHeader
        }
      }
    );
  } catch {
    throw new PlatformIntegrationError(
      "PLATFORM_UNREACHABLE",
      502,
      "No se pudo contactar a la API REST de WooCommerce."
    );
  }

  if (response.status === 401 || response.status === 403) {
    throw new PlatformIntegrationError(
      "INVALID_CREDENTIALS",
      401,
      "WooCommerce rechazó las claves Consumer Key / Consumer Secret."
    );
  }
  if (!response.ok) {
    throw new PlatformIntegrationError(
      "PLATFORM_ERROR",
      502,
      `WooCommerce devolvió HTTP ${response.status}.`
    );
  }

  return {
    externalAccountId: publicUrl.hostname,
    defaultDisplayName: publicUrl.hostname,
    storeUrl: publicUrl.origin,
    currency: "ARS",
    scopes: ["catalog:read", "inventory:read"],
    sanitizedCredentials: {
      storeUrl: publicUrl.origin,
      consumerKey,
      consumerSecret
    }
  };
}

export async function syncPlatformCatalog(
  provider: SupportedPlatform,
  credentials: PlatformCredentials,
  externalAccountId: string
): Promise<NormalizedCatalogProduct[]> {
  if (provider === "mercadolibre") {
    const token = credentials.accessToken?.trim() ?? "";
    const sellerId = credentials.storeId?.trim() || externalAccountId;
    if (!token || !sellerId) {
      throw new PlatformIntegrationError("MISSING_CREDENTIALS", 401, "Faltan credenciales.");
    }

    const searchRes = await fetchWithTimeout(
      `https://api.mercadolibre.com/users/${encodeURIComponent(sellerId)}/items/search?limit=40`,
      { headers: { Accept: "application/json", Authorization: `Bearer ${token}` } }
    );
    if (!searchRes.ok) {
      throw new PlatformIntegrationError(
        "SYNC_FAILED",
        searchRes.status === 401 ? 401 : 502,
        `Mercado Libre devolvió HTTP ${searchRes.status} al leer publicaciones.`
      );
    }
    const searchJson = (await searchRes.json().catch(() => ({}))) as { results?: string[] };
    const ids = (searchJson.results ?? []).slice(0, 40);
    if (!ids.length) return [];

    const collected: NormalizedCatalogProduct[] = [];
    for (let i = 0; i < ids.length; i += 20) {
      const batch = ids.slice(i, i + 20).join(",");
      const itemsRes = await fetchWithTimeout(
        `https://api.mercadolibre.com/items?ids=${encodeURIComponent(batch)}`,
        { headers: { Accept: "application/json", Authorization: `Bearer ${token}` } }
      );
      if (!itemsRes.ok) continue;
      const itemsJson = (await itemsRes.json().catch(() => [])) as Array<{
        code?: number;
        body?: {
          id?: string;
          title?: string;
          price?: number;
          available_quantity?: number;
          category_id?: string;
          thumbnail?: string;
          secure_thumbnail?: string;
          status?: string;
        };
      }>;
      for (const entry of itemsJson) {
        const b = entry?.body;
        if (entry?.code !== 200 || !b?.id || !b?.title) continue;
        const img = b.secure_thumbnail || b.thumbnail || undefined;
        collected.push({
          externalId: String(b.id),
          name: String(b.title).slice(0, 180),
          price: Math.max(0, Number(b.price) || 0),
          stock: Math.max(0, Math.round(Number(b.available_quantity) || 0)),
          cost: null,
          category: b.category_id || "Mercado Libre",
          image: img,
          images: img ? [img] : [],
          active: b.status === "active"
        });
      }
    }
    return collected;
  }

  if (provider === "tiendanube") {
    const storeId = credentials.storeId?.trim() || externalAccountId;
    const token = credentials.accessToken?.trim() ?? "";
    const res = await fetchWithTimeout(
      `https://api.tiendanube.com/v1/${encodeURIComponent(storeId)}/products?per_page=50`,
      {
        headers: {
          Accept: "application/json",
          Authentication: `bearer ${token}`,
          "User-Agent": "GlobalStock/1.0 (integraciones@globalstock.app)"
        }
      }
    );
    if (!res.ok) {
      throw new PlatformIntegrationError(
        "SYNC_FAILED",
        res.status === 401 ? 401 : 502,
        `Tiendanube devolvió HTTP ${res.status} al sincronizar productos.`
      );
    }
    const list = (await res.json().catch(() => [])) as Array<{
      id?: number | string;
      name?: Record<string, string> | string;
      published?: boolean;
      categories?: Array<{ name?: Record<string, string> | string }>;
      images?: Array<{ src?: string }>;
      variants?: Array<{
        price?: string | number;
        stock?: number | null;
        sku?: string | null;
        barcode?: string | null;
      }>;
    }>;

    return list
      .filter((item) => item?.id)
      .map((item) => {
        const variant = item.variants?.[0];
        const title =
          typeof item.name === "string"
            ? item.name
            : item.name?.es || item.name?.pt || item.name?.en || `Producto ${item.id}`;
        const rawCat = item.categories?.[0]?.name;
        const category =
          typeof rawCat === "string"
            ? rawCat
            : rawCat?.es || rawCat?.pt || rawCat?.en || "Tiendanube";
        const img = item.images?.[0]?.src;
        return {
          externalId: String(item.id),
          name: String(title).slice(0, 180),
          price: Math.max(0, Number(variant?.price) || 0),
          stock: Math.max(0, Math.round(Number(variant?.stock) || 0)),
          cost: null,
          category,
          barcode: variant?.barcode || variant?.sku || undefined,
          image: img,
          images: img ? [img] : [],
          active: item.published !== false
        };
      });
  }

  if (provider === "shopify") {
    const publicUrl = await assertPublicStoreUrl(credentials.storeUrl ?? "");
    const token = credentials.accessToken?.trim() ?? "";
    const res = await fetchWithTimeout(
      `${publicUrl.origin}/admin/api/2024-10/products.json?limit=50`,
      {
        headers: {
          Accept: "application/json",
          "X-Shopify-Access-Token": token
        }
      }
    );
    if (!res.ok) {
      throw new PlatformIntegrationError(
        "SYNC_FAILED",
        res.status === 401 ? 401 : 502,
        `Shopify devolvió HTTP ${res.status} al sincronizar productos.`
      );
    }
    const payload = (await res.json().catch(() => ({}))) as {
      products?: Array<{
        id?: number | string;
        title?: string;
        product_type?: string;
        status?: string;
        image?: { src?: string };
        variants?: Array<{
          price?: string | number;
          inventory_quantity?: number;
          sku?: string | null;
          barcode?: string | null;
        }>;
      }>;
    };
    return (payload.products ?? [])
      .filter((item) => item?.id && item?.title)
      .map((item) => {
        const variant = item.variants?.[0];
        const img = item.image?.src;
        return {
          externalId: String(item.id),
          name: String(item.title).slice(0, 180),
          price: Math.max(0, Number(variant?.price) || 0),
          stock: Math.max(0, Math.round(Number(variant?.inventory_quantity) || 0)),
          cost: null,
          category: item.product_type || "Shopify",
          barcode: variant?.barcode || variant?.sku || undefined,
          image: img,
          images: img ? [img] : [],
          active: item.status !== "archived"
        };
      });
  }

  // WooCommerce
  const publicUrl = await assertPublicStoreUrl(credentials.storeUrl ?? "");
  const authHeader =
    "Basic " +
    Buffer.from(
      `${credentials.consumerKey ?? ""}:${credentials.consumerSecret ?? ""}`,
      "utf8"
    ).toString("base64");
  const res = await fetchWithTimeout(
    `${publicUrl.origin}/wp-json/wc/v3/products?per_page=50`,
    { headers: { Accept: "application/json", Authorization: authHeader } }
  );
  if (!res.ok) {
    throw new PlatformIntegrationError(
      "SYNC_FAILED",
      res.status === 401 ? 401 : 502,
      `WooCommerce devolvió HTTP ${res.status} al sincronizar productos.`
    );
  }
  const list = (await res.json().catch(() => [])) as Array<{
    id?: number | string;
    name?: string;
    price?: string | number;
    stock_quantity?: number | null;
    sku?: string;
    status?: string;
    categories?: Array<{ name?: string }>;
    images?: Array<{ src?: string }>;
  }>;
  return list
    .filter((item) => item?.id && item?.name)
    .map((item) => {
      const img = item.images?.[0]?.src;
      return {
        externalId: String(item.id),
        name: String(item.name).slice(0, 180),
        price: Math.max(0, Number(item.price) || 0),
        stock: Math.max(0, Math.round(Number(item.stock_quantity) || 0)),
        cost: null,
        category: item.categories?.[0]?.name || "WooCommerce",
        barcode: item.sku || undefined,
        image: img,
        images: img ? [img] : [],
        active: item.status === "publish"
      };
    });
}

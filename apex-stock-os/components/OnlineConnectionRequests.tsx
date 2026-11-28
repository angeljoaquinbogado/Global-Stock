"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Pencil, RefreshCw, Trash2, Unplug } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import type { ConnectedCatalogPayload, ConnectedStore } from "./ConnectedCommerceHub";

type Request = { id:string; provider:string; display_name:string|null; store_url:string|null; status:string; created_at:string };
type Account = { id:string; provider:string; display_name:string|null; status:string; last_synced_at:string|null; last_error?:string|null };
const btn="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[var(--apex-border)] px-3 text-xs font-semibold hover:bg-[var(--apex-surface-strong)] disabled:opacity-40";
const input="apex-input min-h-11 w-full rounded-xl px-3 py-2 text-xs";
const providers:Record<string,string>={mercadolibre:"Mercado Libre",shopify:"Shopify",tiendanube:"Tiendanube",woocommerce:"WooCommerce",custom:"Sitio propio",other:"Otra plataforma"};

function statusInfo(status: string) {
  const s = (status || "").toLowerCase();
  if (s === "connected" || s === "verified") {
    return { label: "Conectada", badge: "border-emerald-500/25 bg-emerald-500/10 text-emerald-600" };
  }
  if (s === "error" || s === "sync_error" || s === "rejected") {
    return { label: "Error de sincronización", badge: "border-red-500/25 bg-red-500/10 text-red-500" };
  }
  if (s === "requested" || s === "pending" || s === "pending_credentials") {
    return { label: "Pendiente de credenciales", badge: "border-amber-500/25 bg-amber-500/10 text-amber-600" };
  }
  return { label: "Desconectada", badge: "border-[var(--apex-border)] bg-[var(--apex-bg)] text-[var(--apex-muted)]" };
}

function normalizePublicUrl(raw:string) {
  if (!raw.trim()) return null;
  const url=new URL(raw.trim());
  if(url.protocol!=="https:") throw new Error("La URL debe comenzar con https://.");
  if(url.username||url.password||url.port) throw new Error("No ingreses credenciales ni puertos en la URL.");
  const host=url.hostname.toLowerCase();
  if(host==="localhost"||host.endsWith(".localhost")||host.endsWith(".local")||
      host.endsWith(".internal")||host.endsWith(".invalid")||host.endsWith(".test")||
      /^[0-9.]+$/.test(host)||host.includes(":")||host.length>253)
    throw new Error("Ingresá el dominio público de la tienda.");
  return url.origin;
}
export function OnlineConnectionRequests({
  businessId,
  onCatalogSync
}:{
  businessId:string;
  onCatalogSync?:(store:ConnectedStore,catalog:ConnectedCatalogPayload)=>void;
}) {
  const [requests,setRequests]=useState<Request[]>([]);
  const [accounts,setAccounts]=useState<Account[]>([]);
  const [canEdit,setCanEdit]=useState(false);
  const [canSync,setCanSync]=useState(false);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [syncingId,setSyncingId]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");
  const [editing,setEditing]=useState<string|null>(null);
  const [editName,setEditName]=useState("");
  const [editUrl,setEditUrl]=useState("");
  const [version,setVersion]=useState(0);

  const reload=useCallback(async()=>{
    const client=getSupabaseBrowserClient();
    if(!client)throw new Error("Iniciá sesión para administrar las conexiones.");
    const {data:auth,error:authError}=await client.auth.getUser();
    if(authError||!auth.user)throw new Error("Tu sesión venció.");
    const [role,req,acc]=await Promise.all([
      client.from("global_stock_members").select("role")
        .eq("business_id",businessId).eq("user_id",auth.user.id).eq("active",true).maybeSingle(),
      client.from("global_stock_integration_requests")
        .select("id,provider,display_name,store_url,status,created_at")
        .eq("business_id",businessId).order("created_at",{ascending:false}).limit(50),
      client.from("global_stock_integration_accounts")
        .select("id,provider,display_name,status,last_synced_at,last_error")
        .eq("business_id",businessId).limit(50)
    ]);
    if(role.error||req.error||acc.error)throw (role.error||req.error||acc.error);
    const currentRole = String(role.data?.role || "");
    const granted=currentRole==="owner"||currentRole==="admin";
    setCanEdit(granted);
    setCanSync(granted||currentRole==="manager"||currentRole==="inventory");
    setRequests((req.data??[]) as Request[]);
    setAccounts((acc.data??[]) as Account[]);
  },[businessId]);

  useEffect(()=>{
    let live=true;
    setLoading(true);
    void reload().catch(e=>{if(live)setError(e instanceof Error?e.message:"No pudimos consultar las conexiones.");})
      .finally(()=>{if(live)setLoading(false);});
    return()=>{live=false;};
  },[reload,version]);

  async function modify(actionName:string,fn:()=>Promise<void>) {
    if(busy||!canEdit)return;
    setBusy(true);setError("");setSuccess("");
    try { await fn();setSuccess(actionName);setEditing(null);setVersion(x=>x+1); }
    catch(e) { setError(e instanceof Error?e.message:"No pudimos guardar el cambio."); }
    finally { setBusy(false); }
  }
  async function syncAccount(account: Account) {
    if (busy || syncingId || !canSync) return;
    setSyncingId(account.id);
    setError("");
    setSuccess("");
    try {
      const client = getSupabaseBrowserClient();
      const session = client ? (await client.auth.getSession()).data.session : null;
      if (!session?.access_token) throw new Error("Tu sesión venció.");

      const response = await fetch("/api/integrations/sync", {
        method: "POST",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`
        },
        body: JSON.stringify({ businessId, accountId: account.id })
      });
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        syncedAt?: string;
        store?: ConnectedStore;
        products?: ConnectedCatalogPayload["products"];
      };

      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "No pudimos sincronizar esta cuenta.");
      }

      if (onCatalogSync && payload.store && Array.isArray(payload.products)) {
        onCatalogSync(payload.store, {
          verified: true,
          source: account.provider,
          currency: payload.store.currency || "ARS",
          products: payload.products,
          syncedAt: payload.syncedAt || new Date().toISOString()
        });
      }
      const count = Array.isArray(payload.products) ? payload.products.length : 0;
      setSuccess(`Tienda sincronizada (${count} productos leídos).`);
      setVersion((x) => x + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de sincronización.");
      setVersion((x) => x + 1);
    } finally {
      setSyncingId(null);
    }
  }
  function beginEdit(req:Request) {
    setEditing(req.id);setEditName(req.display_name||providers[req.provider]||req.provider);
    setEditUrl(req.store_url||"");setError("");
  }
  function saveRequest(req:Request) {
    if(!canEdit)return;
    void modify("Solicitud actualizada.",async()=>{
      if(editName.trim().length<2||editName.trim().length>120)
        throw new Error("Elegí un nombre de 2 a 120 caracteres.");
      const storeUrl=normalizePublicUrl(editUrl);
      if(!storeUrl&&["custom","other"].includes(req.provider))throw new Error("Ingresá la URL pública de tu tienda.");
      const client=getSupabaseBrowserClient();
      if(!client)throw new Error("Iniciá sesión.");
      const {error:rpcError}=await client.rpc("global_stock_manage_integration_request",{
        target_business_id:businessId,target_request_id:req.id,
        action:"edit",new_display_name:editName.trim(),new_store_url:storeUrl
      });
      if(rpcError)throw rpcError;
    });
  }
  function removeRequest(req:Request) {
    if(!canEdit||!window.confirm("¿Eliminar la solicitud pendiente? No borra productos ni pedidos."))return;
    void modify("Solicitud eliminada.",async()=>{
      const client=getSupabaseBrowserClient();
      if(!client)throw new Error("Iniciá sesión.");
      const {error:rpcError}=await client.rpc("global_stock_manage_integration_request",{
        target_business_id:businessId,target_request_id:req.id,action:"delete"
      });
      if(rpcError)throw rpcError;
    });
  }
  function disconnect(account:Account) {
    if(!canEdit||!window.confirm("¿Desconectar únicamente esta tienda de "+(providers[account.provider]||account.provider)+"? Las demás conexiones se conservan. Revocá su acceso también en la plataforma."))return;
    void modify("Tienda desconectada; las demás siguen activas.",async()=>{
      const client=getSupabaseBrowserClient();
      if(!client)throw new Error("Iniciá sesión.");
      const {error:rpcError}=await client.rpc("global_stock_disconnect_integration_account",{
        target_business_id:businessId,target_account_id:account.id
      });
      if(rpcError)throw rpcError;
    });
  }
  function renameAccount(acc:Account) {
    if(!canEdit)return;
    void modify("Nombre de la conexión actualizado.",async()=>{
      const name=editName.trim();
      if(name.length<2||name.length>120)throw new Error("Ingresá un nombre válido.");
      const client=getSupabaseBrowserClient();
      if(!client)throw new Error("Iniciá sesión.");
      const {data,error:updateError}=await client.from("global_stock_integration_accounts")
        .update({display_name:name}).eq("business_id",businessId).eq("id",acc.id)
        .select("id");
      if(updateError)throw updateError;
      if(!data?.length)throw new Error("No tenés permiso para editar esta conexión.");
    });
  }

  return <section className="apex-card p-5 sm:p-6" aria-label="Administrar conexiones online">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 className="text-base font-semibold">Administrar conexiones</h3>
        <p className="mt-1 text-xs text-[var(--apex-muted)]">Sincronizá, renombrá o desconectá cada tienda de forma individual. El inventario y las ventas se conservan.</p>
      </div>
      <button type="button" className={btn} disabled={busy||loading} onClick={()=>setVersion(x=>x+1)}>
        <RefreshCw size={15}/>Actualizar
      </button>
    </div>
    {loading&&<p role="status" className="mt-3 text-xs text-[var(--apex-muted)]">Cargando conexiones…</p>}
    {error&&<p role="alert" className="mt-3 rounded-xl border border-red-500/25 p-3 text-xs text-red-500">{error}</p>}
    {success&&<p role="status" className="mt-3 flex items-center gap-2 text-xs text-emerald-600"><Check size={15}/>{success}</p>}
    <div className="mt-4 grid gap-3 lg:grid-cols-2">
      {accounts.map(acc=>{
        const st = statusInfo(acc.status);
        const canDirectSync = canSync && ["mercadolibre","tiendanube","shopify","woocommerce"].includes(acc.provider);
        return <div key={acc.id} className="rounded-xl border border-[var(--apex-border)] p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{acc.display_name||providers[acc.provider]||acc.provider}</p>
              <p className="mt-0.5 text-xs text-[var(--apex-muted)]">
                {providers[acc.provider]||acc.provider}
                {acc.last_synced_at ? ` · Última sinc.: ${new Date(acc.last_synced_at).toLocaleString("es-AR")}` : ""}
              </p>
            </div>
            <span className={"shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold "+st.badge}>{st.label}</span>
          </div>
          {acc.last_error && acc.status === "error" && (
            <p className="mt-2 text-[11px] text-red-500">{acc.last_error}</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {canDirectSync && (
              <button type="button" className={btn} disabled={busy||syncingId===acc.id} onClick={()=>void syncAccount(acc)}>
                <RefreshCw size={14} className={syncingId===acc.id?"animate-spin":""}/>
                {syncingId===acc.id?"Sincronizando…":"Sincronizar"}
              </button>
            )}
            {canEdit && <>
              <button type="button" className={btn} onClick={()=>{setEditing("account:"+acc.id);setEditName(acc.display_name||providers[acc.provider]||acc.provider);}}><Pencil size={14}/>Renombrar</button>
              <button type="button" className={btn} disabled={busy} onClick={()=>disconnect(acc)}><Unplug size={14}/>Desconectar</button>
            </>}
          </div>
          {editing==="account:"+acc.id&&canEdit&&<div className="mt-3 flex flex-wrap gap-2">
            <input className={input} maxLength={120} aria-label="Nombre de la conexión" value={editName}
              onChange={e=>setEditName(e.target.value)}/>
            <button className={btn} type="button" disabled={busy} onClick={()=>renameAccount(acc)}>Guardar</button>
            <button className={btn} type="button" onClick={()=>setEditing(null)}>Cancelar</button>
          </div>}
        </div>;
      })}
      {requests.map(req=>{
        const st = statusInfo(req.status);
        return <div key={req.id} className="rounded-xl border border-[var(--apex-border)] p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{req.display_name||providers[req.provider]||req.provider}</p>
              <p className="mt-0.5 truncate text-xs text-[var(--apex-muted)]">{providers[req.provider]||req.provider} · {req.store_url||"Sin URL"}</p>
            </div>
            <span className={"shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold "+st.badge}>{st.label}</span>
          </div>
          {canEdit&&<div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={btn} onClick={()=>beginEdit(req)}><Pencil size={14}/>Editar</button>
            <button type="button" className={btn} disabled={busy} onClick={()=>removeRequest(req)}><Trash2 size={14}/>Eliminar solicitud</button>
          </div>}
          {editing===req.id&&canEdit&&<div className="mt-3 space-y-2">
            <input className={input} value={editName} onChange={e=>setEditName(e.target.value)} maxLength={120} aria-label="Nombre de la solicitud"/>
            <input className={input} value={editUrl} onChange={e=>setEditUrl(e.target.value)} maxLength={300} aria-label="URL de la tienda" placeholder="https://mitienda.com"/>
            <div className="flex gap-2"><button className={btn} type="button" disabled={busy} onClick={()=>saveRequest(req)}>Guardar</button>
            <button className={btn} type="button" onClick={()=>setEditing(null)}>Cancelar</button></div>
          </div>}
        </div>;
      })}
    </div>
    {!loading&&!accounts.length&&!requests.length&&<p className="mt-4 text-xs text-[var(--apex-muted)]">No hay conexiones ni solicitudes guardadas para este negocio.</p>}
    {!canEdit&&!loading&&<p className="mt-3 text-xs text-[var(--apex-muted)]">Solo propietarios o administradores pueden modificar conexiones.</p>}
  </section>;
}

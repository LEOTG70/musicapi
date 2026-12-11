import fs from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

let cachedHtml: string | null = null;

function readIndexHtml(): string {
  if (process.env.NODE_ENV === "production" && cachedHtml) {
    return cachedHtml;
  }
  const filePath = path.join(process.cwd(), "templates", "index.html");
  const html = fs.readFileSync(filePath, "utf-8");
  cachedHtml = html;
  return html;
}

function getApiBase(): string {
  const raw = (process.env.NEXT_PUBLIC_API_URL || process.env.API_BACKEND_URL || "")
    .trim()
    .replace(/\/+$/, "");
  if (!raw) return "";
  if (!/^https?:\/\//i.test(raw)) return "";
  return raw;
}

function buildApiBridgeScript(apiBase: string): string {
  const safeBase = JSON.stringify(apiBase).replace(/</g, "\\u003c");
  return `<script>(function(){var B=${safeBase};window.__API_BASE__=B;function rw(u){if(typeof u==='string'){if(u.indexOf('/api/')===0&&u.indexOf('/api/ui')!==0)return B+u;var p=location.origin+'/api/';if(u.indexOf(p)===0&&u.indexOf(location.origin+'/api/ui')!==0)return B+u.slice(location.origin.length);return u;}if(typeof URL!=='undefined'&&u instanceof URL){if(u.origin===location.origin&&u.pathname.indexOf('/api/')===0&&u.pathname.indexOf('/api/ui')!==0)return B+u.pathname+u.search+u.hash;}return u;}var of=window.fetch;if(typeof of==='function'){window.fetch=function(i,n){if(typeof i==='string'||(typeof URL!=='undefined'&&i instanceof URL)){return of.call(this,rw(i),n);}if(typeof Request!=='undefined'&&i instanceof Request){var nu=rw(i.url);if(nu!==i.url)return of.call(this,new Request(nu,i),n);}return of.call(this,i,n);};}var ox=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){var a=Array.prototype.slice.call(arguments);a[1]=rw(u);return ox.apply(this,a);};function patchProp(proto,prop){if(!proto)return;var d=Object.getOwnPropertyDescriptor(proto,prop);if(!d||!d.set)return;Object.defineProperty(proto,prop,{configurable:true,enumerable:d.enumerable,get:d.get,set:function(v){return d.set.call(this,rw(v));}});}patchProp(HTMLMediaElement.prototype,'src');patchProp(HTMLSourceElement.prototype,'src');patchProp(HTMLAnchorElement.prototype,'href');var osa=Element.prototype.setAttribute;Element.prototype.setAttribute=function(k,v){var kl=String(k||'').toLowerCase();if(kl==='src'||kl==='href')v=rw(v);return osa.call(this,k,v);};})();</script>`;
}

export async function GET() {
  let html = readIndexHtml()
    .replace('src="/static/js/app.js"', 'src="/static/js/app.js?v=3.6.1"')
    .replace('src="/static/js/comments.js"', 'src="/static/js/comments.js?v=3.6.1"');
  const apiBase = getApiBase();
  if (apiBase) {
    const bridge = buildApiBridgeScript(apiBase);
    html = html.includes("<head>") ? html.replace("<head>", `<head>\n${bridge}`) : `${bridge}\n${html}`;
  }
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
}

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

export async function GET() {
  const html = readIndexHtml();
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
}

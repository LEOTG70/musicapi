export function getCorsHeaders(requestOrigin?: string | null): Record<string, string> {
  const configured = (process.env.CORS_ORIGIN || "*").trim();
  let allowOrigin = "*";

  if (configured && configured !== "*") {
    const allowed = configured
      .split(",")
      .map((s) => s.trim().replace(/\/+$/, ""))
      .filter(Boolean);
    const normalizedReq = (requestOrigin || "").trim().replace(/\/+$/, "");
    if (normalizedReq && allowed.includes(normalizedReq)) {
      allowOrigin = normalizedReq;
    } else if (allowed.length > 0) {
      allowOrigin = allowed[0];
    }
  }

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    ...(allowOrigin !== "*" ? { Vary: "Origin" } : {}),
  };
}

export function handleCorsPreflight(req: Request): Response {
  return new Response(null, {
    status: 204,
    headers: {
      ...getCorsHeaders(req.headers.get("origin")),
      "Access-Control-Max-Age": "86400",
    },
  });
}

export function withCors(response: Response, requestOrigin?: string | null): Response {
  const cors = getCorsHeaders(requestOrigin);
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(cors)) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

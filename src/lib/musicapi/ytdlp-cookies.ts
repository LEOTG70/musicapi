import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * YouTube increasingly rejects datacenter IPs with "Sign in to confirm you're not a bot".
 * Export cookies from a logged-in browser (Netscape cookies.txt format), base64 them and
 * set YTDLP_COOKIES_B64 on the API host. The file is written once per process.
 */
const COOKIE_PATH = path.join(os.tmpdir(), "musicapi-yt-cookies.txt");
let written = false;

export function ytdlpCookieArgs(): string[] {
  const b64 = (process.env.YTDLP_COOKIES_B64 || "").trim();
  const file = (process.env.YTDLP_COOKIES_FILE || "").trim();
  if (file) return ["--cookies", file];
  if (!b64) return [];
  try {
    if (!written) {
      fs.writeFileSync(COOKIE_PATH, Buffer.from(b64, "base64").toString("utf8"), { mode: 0o600 });
      written = true;
    }
    return ["--cookies", COOKIE_PATH];
  } catch {
    return [];
  }
}

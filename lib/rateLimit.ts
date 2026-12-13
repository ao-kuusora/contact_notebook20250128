import { createHash } from "crypto";

type Hit = { count: number; resetAt: number };
const hits = new Map<string, Hit>();
let warnedAboutLocalFallback = false;

const REDIS_SCRIPT = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
return count
`;

/** 許可なら true、上限超過なら false。Upstash Redis が設定されていれば全インスタンスで共有する。 */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (redisUrl && redisToken) {
    const redisKey = `rate-limit:${createHash("sha256").update(key).digest("hex")}`;
    try {
      const response = await fetch(`${redisUrl.replace(/\/$/, "")}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${redisToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(["EVAL", REDIS_SCRIPT, "1", redisKey, String(windowMs)]),
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`Upstash returned HTTP ${response.status}`);
      const payload = (await response.json()) as { result?: unknown; error?: string };
      if (payload.error || typeof payload.result !== "number") {
        throw new Error(payload.error || "Invalid Upstash response");
      }
      return payload.result <= limit;
    } catch (error) {
      // Redis が設定されているのに利用できない場合は fail closed。
      console.error("Rate limiter unavailable:", error);
      return false;
    }
  }

  // 開発環境向けフォールバック。複数サーバーレスインスタンス間では共有されない。
  if (process.env.NODE_ENV === "production" && !warnedAboutLocalFallback) {
    warnedAboutLocalFallback = true;
    console.error("UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN が未設定です。分散レート制限は無効です。");
  }

  const now = Date.now();
  if (hits.size > 5000) {
    hits.forEach((value, storedKey) => {
      if (value.resetAt <= now) hits.delete(storedKey);
    });
  }

  const hit = hits.get(key);
  if (!hit || hit.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  hit.count += 1;
  return hit.count <= limit;
}

export function clientIp(req: Request): string {
  // Vercel では x-real-ip がプラットフォームにより設定される。
  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}

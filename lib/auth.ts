import jwt from "jsonwebtoken";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7日

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET は32文字以上のランダムな値を設定してください");
  }
  return secret;
}

/** セッション Cookie の共通オプション */
export function sessionCookieOptions(maxAge: number = SESSION_MAX_AGE) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export function signSession(userId: string, tokenVersion = 0): string {
  return jwt.sign({ userId, tokenVersion }, getJwtSecret(), {
    expiresIn: SESSION_MAX_AGE,
    issuer: "contact-notebook",
    audience: "contact-notebook-web",
  });
}

function getSessionClaims(): { userId: string; tokenVersion: number } | null {
  const token = cookies().get("session")?.value;
  if (!token) return null;

  try {
    const payload = jwt.verify(token, getJwtSecret(), {
      issuer: "contact-notebook",
      audience: "contact-notebook-web",
      algorithms: ["HS256"],
    });
    if (
      typeof payload === "string" ||
      typeof payload.userId !== "string" ||
      !Number.isInteger(payload.tokenVersion) ||
      (payload.tokenVersion as number) < 0
    ) {
      return null;
    }
    return { userId: payload.userId, tokenVersion: payload.tokenVersion as number };
  } catch {
    return null;
  }
}

/** 署名・有効期限を検証して userId を返す。DB による失効確認は getCurrentUser で行う。 */
export function getSessionUserId(): string | null {
  return getSessionClaims()?.userId ?? null;
}

/**
 * トークンの tokenVersion と DB の値を照合する。
 * ログアウト・パスワード変更で tokenVersion を増やすと既存 JWT はすべて無効になる。
 */
export async function getCurrentUser() {
  const claims = getSessionClaims();
  if (!claims) return null;

  try {
    const user = await prisma.user.findUnique({
      where: { id: claims.userId },
      select: {
        id: true,
        email: true,
        displayName: true,
        iconUrl: true,
        coupleId: true,
        tokenVersion: true,
      },
    });
    if (!user || user.tokenVersion !== claims.tokenVersion) return null;

    const { tokenVersion: _tokenVersion, ...safeUser } = user;
    return safeUser;
  } catch {
    return null;
  }
}

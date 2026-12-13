import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUserId, sessionCookieOptions } from "@/lib/auth";

export async function POST() {
  const userId = getSessionUserId();
  if (userId) {
    try {
      await prisma.user.update({
        where: { id: userId },
        data: { tokenVersion: { increment: 1 } },
      });
    } catch {
      // DB 更新に失敗した場合も Cookie は削除する。
      // サーバー側の失効が完了しないため、ログに記録して運用で検知する。
      console.error("Failed to revoke session during logout");
    }
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set("session", "", sessionCookieOptions(0));
  return res;
}

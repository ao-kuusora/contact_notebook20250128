import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { sessionCookieOptions, signSession } from "@/lib/auth";
import { clientIp, rateLimit } from "@/lib/rateLimit";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = body?.password;

    if (!email || email.length > 254 || typeof password !== "string" || password.length === 0 || password.length > 72) {
      return NextResponse.json({ error: "認証に失敗しました" }, { status: 401 });
    }

    const ip = clientIp(req);
    // アカウント単位と IP 単位の両方で制限し、複数メールアドレスへの総当たりも抑制する。
    const [accountAllowed, ipAllowed] = await Promise.all([
      rateLimit(`login:account:${ip}:${email}`, 10, 15 * 60 * 1000),
      rateLimit(`login:ip:${ip}`, 50, 15 * 60 * 1000),
    ]);
    if (!accountAllowed || !ipAllowed) {
      return NextResponse.json(
        { error: "試行回数が多すぎます。しばらくしてからお試しください" },
        { status: 429 }
      );
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return NextResponse.json({ error: "認証に失敗しました" }, { status: 401 });
    }

    const res = NextResponse.json({
      user: { id: user.id, email: user.email, displayName: user.displayName },
    });
    res.cookies.set("session", signSession(user.id, user.tokenVersion), sessionCookieOptions());
    return res;
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "サーバーエラー" }, { status: 500 });
  }
}

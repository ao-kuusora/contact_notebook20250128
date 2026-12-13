import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
const JST = "+09:00";
function parseDateTime(date: unknown, time: unknown) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (time === "" || time == null) return new Date(`${date}T00:00:00.000${JST}`);
  if (typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const value = new Date(`${date}T${time}:00.000${JST}`);
  return Number.isNaN(value.getTime()) ? null : value;
}
function dto(event: any, viewerId: string) {
  return { id: event.id, title: event.title, startAt: event.startAt, endAt: event.endAt, memo: event.memo,
    isShared: event.isShared, hasTime: event.hasTime, userId: event.userId, isMine: event.userId === viewerId,
    authorName: event.user.displayName, authorIconUrl: event.user.iconUrl ?? null };
}
export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "ログインしてください" }, { status: 401 });
    if (!user.coupleId) return NextResponse.json({ events: [] });
    const { searchParams } = new URL(req.url);
    const from = new Date(searchParams.get("from") || "");
    const to = new Date(searchParams.get("to") || "");
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return NextResponse.json({ error: "期間を指定してください" }, { status: 400 });
    const events = await prisma.calendarEvent.findMany({
      where: { coupleId: user.coupleId, startAt: { gte: from, lt: to } },
      orderBy: { startAt: "asc" }, include: { user: { select: { displayName: true, iconUrl: true } } },
    });
    return NextResponse.json({ events: events.map((event) => dto(event, user.id)) });
  } catch (error) { console.error("calendar list error:", error); return NextResponse.json({ error: "予定を読み込めませんでした" }, { status: 500 }); }
}
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "ログインしてください" }, { status: 401 });
    if (!user.coupleId) return NextResponse.json({ error: "2人の連絡帳に参加してください" }, { status: 403 });
    const body = await req.json();
    if (typeof body.title !== "string" || !body.title.trim() || body.title.length > 120) return NextResponse.json({ error: "予定名を1〜120文字で入力してください" }, { status: 400 });
    const startAt = parseDateTime(body.date, body.startTime);
    const endAt = body.endTime ? parseDateTime(body.date, body.endTime) : null;
    if (!startAt || (body.endTime && !endAt) || (endAt && endAt <= startAt)) return NextResponse.json({ error: "日時を正しく入力してください" }, { status: 400 });
    const event = await prisma.calendarEvent.create({ data: { title: body.title.trim(), startAt, endAt, memo: typeof body.memo === "string" ? body.memo.trim().slice(0, 2000) : null, isShared: body.isShared === true, hasTime: typeof body.startTime === "string" && body.startTime.length > 0, userId: user.id, coupleId: user.coupleId }, include: { user: { select: { displayName: true, iconUrl: true } } } });
    return NextResponse.json({ event: dto(event, user.id) }, { status: 201 });
  } catch (error) { console.error("calendar create error:", error); return NextResponse.json({ error: "予定を登録できませんでした" }, { status: 500 }); }
}

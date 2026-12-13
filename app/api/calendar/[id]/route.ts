import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
const JST = "+09:00";
function parseDateTime(date: unknown, time: unknown) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (!time) return new Date(`${date}T00:00:00.000${JST}`);
  if (typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const result = new Date(`${date}T${time}:00.000${JST}`);
  return Number.isNaN(result.getTime()) ? null : result;
}
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "ログインしてください" }, { status: 401 });
    const existing = await prisma.calendarEvent.findFirst({ where: { id: params.id, coupleId: user.coupleId || "" } });
    if (!existing) return NextResponse.json({ error: "予定が見つかりません" }, { status: 404 });
    if (existing.userId !== user.id) return NextResponse.json({ error: "登録した本人だけが編集できます" }, { status: 403 });
    const body = await req.json();
    if (typeof body.title !== "string" || !body.title.trim() || body.title.length > 120) return NextResponse.json({ error: "予定名を1〜120文字で入力してください" }, { status: 400 });
    const startAt = parseDateTime(body.date, body.startTime);
    const endAt = body.endTime ? parseDateTime(body.date, body.endTime) : null;
    if (!startAt || (body.endTime && !endAt) || (endAt && endAt <= startAt)) return NextResponse.json({ error: "日時を正しく入力してください" }, { status: 400 });
    const event = await prisma.calendarEvent.update({ where: { id: existing.id }, data: { title: body.title.trim(), startAt, endAt, memo: typeof body.memo === "string" ? body.memo.trim().slice(0, 2000) : null, isShared: body.isShared === true, hasTime: typeof body.startTime === "string" && body.startTime.length > 0 } });
    return NextResponse.json({ event });
  } catch (error) { console.error("calendar update error:", error); return NextResponse.json({ error: "予定を更新できませんでした" }, { status: 500 }); }
}
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "ログインしてください" }, { status: 401 });
    const existing = await prisma.calendarEvent.findFirst({ where: { id: params.id, coupleId: user.coupleId || "" }, select: { id: true, userId: true } });
    if (!existing) return NextResponse.json({ error: "予定が見つかりません" }, { status: 404 });
    if (existing.userId !== user.id) return NextResponse.json({ error: "登録した本人だけが削除できます" }, { status: 403 });
    await prisma.calendarEvent.delete({ where: { id: existing.id } });
    return NextResponse.json({ success: true });
  } catch (error) { console.error("calendar delete error:", error); return NextResponse.json({ error: "予定を削除できませんでした" }, { status: 500 }); }
}

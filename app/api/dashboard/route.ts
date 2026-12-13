import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUserId } from "@/lib/auth";
import { readRepo } from "@/lib/repo/prismaRepo";
import { cleanupDailyEntries } from "@/lib/cleanupDailyEntries";

// cookies を使うため、ビルド時に静的生成せず毎回リクエスト時に実行する
export const dynamic = "force-dynamic";

const NO_UNREAD = { chores: false, errands: false, workload: false, diary: false };

// ダッシュボードに必要なデータを 1 リクエストにまとめて返す。
export async function GET() {
  try {
    const userId = getSessionUserId();
    if (!userId) return NextResponse.json({ user: null });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        displayName: true,
        iconUrl: true,
        coupleId: true,
        createdAt: true,
        couple: {
          select: {
            id: true,
            inviteCode: true,
            users: { select: { id: true, displayName: true, iconUrl: true } },
          },
        },
      },
    });
    if (!user) return NextResponse.json({ user: null });

    if (!user.coupleId) {
      return NextResponse.json({
        user,
        unread: NO_UNREAD,
        latestChore: null,
        urgentErrand: null,
        todayWorkload: null,
        latestDiary: null,
        latestTask: null,
        latestHealth: null,
        latestByPerson: [],
        todayEvents: [],
      });
    }

    const coupleId = user.coupleId;
    // 日付が変わった後、表示前に期限切れの記録をDBから整理する。
    const { midnight: jstMidnight, healthSince } = await cleanupDailyEntries(coupleId);

    // 完了済みタスクはダッシュボード表示前にもDBから整理する。
    const completedTasks = await prisma.entry.findMany({
      where: { coupleId, type: "TASK", done: true },
      select: { id: true },
    });
    if (completedTasks.length > 0) {
      const ids = completedTasks.map((entry) => entry.id);
      await prisma.$transaction([
        prisma.readStatus.deleteMany({ where: { entryId: { in: ids } } }),
        prisma.entry.deleteMany({ where: { id: { in: ids }, coupleId, type: "TASK", done: true } }),
      ]);
    }

    const latestOf = (type: string, extraWhere: Record<string, unknown> = {}) =>
      prisma.entry.findFirst({
        where: { coupleId, type, ...extraWhere },
        orderBy: { createdAt: "desc" },
        include: { user: { select: { displayName: true, iconUrl: true } } },
      });

    const latestPersonEntriesRaw = await prisma.entry.findMany({
      where: {
        coupleId,
        type: { in: ["CHORE", "ERRAND", "TASK", "DIARY", "HEALTH", "WORKLOAD"] },
        OR: [
          { type: { not: "HEALTH" } },
          { type: "HEALTH", createdAt: { gte: healthSince } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { user: { select: { displayName: true, iconUrl: true } } },
    });

    const latestByPersonMap = new Map<string, (typeof latestPersonEntriesRaw)[number]>();
    for (const entry of latestPersonEntriesRaw) {
      const key = `${entry.type}:${entry.userId}`;
      if (!latestByPersonMap.has(key)) latestByPersonMap.set(key, entry);
    }
    const latestByPerson = [...latestByPersonMap.values()].map((entry) => ({
      ...entry,
      authorName: entry.user.displayName,
      authorIconUrl: entry.user.iconUrl,
      isMine: entry.userId === user.id,
    }));

    const todayEventsPromise = prisma.calendarEvent.findMany({
      where: { coupleId, startAt: { gte: jstMidnight, lt: new Date(jstMidnight.getTime() + 24 * 60 * 60 * 1000) } },
      orderBy: { startAt: "asc" }, include: { user: { select: { displayName: true } } },
    });

    const [unread, latestChore, nearestDueErrand, latestUndatedErrand, todayWorkload, latestDiary, latestTask, latestHealth, todayEvents] =
      await Promise.all([
        readRepo.unreadByType(user.id, coupleId),
        latestOf("CHORE", { createdAt: { gte: jstMidnight } }),
        prisma.entry.findFirst({
          where: { coupleId, type: "ERRAND", done: false, dueDate: { not: null } },
          orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
          include: { user: { select: { displayName: true, iconUrl: true } } },
        }),
        prisma.entry.findFirst({
          where: { coupleId, type: "ERRAND", done: false, dueDate: null },
          orderBy: { createdAt: "desc" },
          include: { user: { select: { displayName: true, iconUrl: true } } },
        }),
        latestOf("WORKLOAD", { createdAt: { gte: jstMidnight } }),
        latestOf("DIARY"),
        latestOf("TASK", { done: false }),
        latestOf("HEALTH", { createdAt: { gte: healthSince } }),
        todayEventsPromise,
      ]);

    // 明示的な戻り値型を付け、各クエリの Prisma 推論型の差でビルドが止まらないようにする。
    const shape = (e: any): any =>
      e
        ? {
            ...e,
            isMine: e.userId === user.id,
            authorName: e.user.displayName,
            authorIconUrl: e.user.iconUrl ?? null,
          }
        : null;

    return NextResponse.json({
      user,
      unread: {
        chores: !!unread.CHORE,
        errands: !!unread.ERRAND,
        workload: !!unread.WORKLOAD,
        diary: !!unread.DIARY,
      },
      latestChore: shape(latestChore),
      urgentErrand: shape(nearestDueErrand ?? latestUndatedErrand),
      todayWorkload: shape(todayWorkload),
      latestDiary: shape(latestDiary),
      latestTask: shape(latestTask),
      latestHealth: shape(latestHealth),
      latestByPerson,
      todayEvents: todayEvents.map((event) => ({ id: event.id, title: event.title, startAt: event.startAt, hasTime: event.hasTime, isShared: event.isShared, isMine: event.userId === user.id })),
    });
  } catch (e) {
    console.error("dashboard error:", e);
    return NextResponse.json({ error: "取得に失敗しました" }, { status: 500 });
  }
}

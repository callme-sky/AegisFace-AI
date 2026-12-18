import { NextRequest } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { getAppUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await getAppUser();
  if (!session) {
    return new Response(JSON.stringify({ error: "Authentication required." }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const userId = session.appUser.id;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;

      const sendSnapshot = async () => {
        if (closed) return;
        try {
          const [countRow] = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(notifications)
            .where(
              and(
                eq(notifications.recipientUserId, userId),
                eq(notifications.isRead, false)
              )
            );

          const latest = await db
            .select({
              id: notifications.id,
              title: notifications.title,
              message: notifications.message,
              createdAt: notifications.createdAt,
            })
            .from(notifications)
            .where(
              and(
                eq(notifications.recipientUserId, userId),
                eq(notifications.isRead, false)
              )
            )
            .orderBy(desc(notifications.createdAt))
            .limit(1);

          const payload = JSON.stringify({
            unreadCount: countRow?.count ?? 0,
            latest: latest[0] ?? null,
          });
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
        } catch {
          // Keep stream alive across transient DB hiccups
        }
      };

      await sendSnapshot();
      const interval = setInterval(() => {
        void sendSnapshot();
      }, 5000);

      request.signal.addEventListener("abort", () => {
        closed = true;
        clearInterval(interval);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}


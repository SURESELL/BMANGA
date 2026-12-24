import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

// Le bandeau de notifications (components/layout/header.tsx) affichait
// jusqu'ici une pastille rouge fixe et un bouton sans action — les lignes
// Notification créées par d'autres parcours (ex : demande de consultation)
// n'étaient jamais consultables nulle part dans l'interface. Ces routes et
// ces tests vérifient le point qui compte le plus : qu'un utilisateur ne
// peut jamais lire ni marquer comme lue la notification d'un autre, puisque
// userId vient strictement de la session, jamais d'un paramètre client.

type SessionUser = { id: string };
const session = vi.hoisted(() => ({ user: null as null | object }));
vi.mock("@/lib/auth", () => ({ auth: async () => (session.user ? { user: session.user } : null) }));

import { GET as listNotifications } from "@/app/api/notifications/route";
import { PATCH as markOneRead } from "@/app/api/notifications/[id]/read/route";
import { PATCH as markAllRead } from "@/app/api/notifications/read-all/route";

const suffix = `test-${Date.now()}`;
let userA: { id: string };
let userB: { id: string };
let notificationA1: { id: string };
let notificationA2: { id: string };

function setSession(user: SessionUser | null) {
  session.user = user;
}

beforeAll(async () => {
  const org = await db.organization.create({ data: { name: `Notif Org ${suffix}`, slug: `notif-org-${suffix}` } });
  userA = await db.user.create({ data: { email: `notif-user-a-${suffix}@preuvia.test`, organizationId: org.id, role: "EMPLOYEE" } });
  userB = await db.user.create({ data: { email: `notif-user-b-${suffix}@preuvia.test`, organizationId: org.id, role: "EMPLOYEE" } });

  notificationA1 = await db.notification.create({
    data: { userId: userA.id, type: "TEST", title: "Première notification", message: "Contenu A1", link: "/dashboard" },
  });
  notificationA2 = await db.notification.create({
    data: { userId: userA.id, type: "TEST", title: "Deuxième notification", message: "Contenu A2" },
  });
  await db.notification.create({
    data: { userId: userB.id, type: "TEST", title: "Notification de B", message: "Contenu B" },
  });
});

afterAll(async () => {
  await db.notification.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } });
  const orgId = (await db.user.findUniqueOrThrow({ where: { id: userA.id } })).organizationId!;
  await db.user.deleteMany({ where: { id: { in: [userA.id, userB.id] } } });
  await db.organization.deleteMany({ where: { id: orgId } });
  await db.$disconnect();
});

describe("GET /api/notifications", () => {
  it("ne renvoie jamais sans session", async () => {
    setSession(null);
    const res = await listNotifications();
    expect(res.status).toBe(401);
  });

  it("ne renvoie que les notifications de l'utilisateur connecté", async () => {
    setSession({ id: userA.id });
    const res = await listNotifications();
    const body = await res.json();
    expect(body.notifications).toHaveLength(2);
    expect(body.notifications.every((n: { title: string }) => n.title !== "Notification de B")).toBe(true);
    expect(body.unreadCount).toBe(2);
  });
});

describe("PATCH /api/notifications/[id]/read", () => {
  it("marque sa propre notification comme lue", async () => {
    setSession({ id: userA.id });
    const res = await markOneRead(new NextRequest("http://localhost/api/notifications/x/read", { method: "PATCH" }), {
      params: Promise.resolve({ id: notificationA1.id }),
    });
    expect(res.status).toBe(200);

    const updated = await db.notification.findUniqueOrThrow({ where: { id: notificationA1.id } });
    expect(updated.readAt).not.toBeNull();
  });

  it("refuse de marquer comme lue la notification d'un autre utilisateur (404, pas de fuite d'existence)", async () => {
    setSession({ id: userB.id });
    const res = await markOneRead(new NextRequest("http://localhost/api/notifications/x/read", { method: "PATCH" }), {
      params: Promise.resolve({ id: notificationA2.id }),
    });
    expect(res.status).toBe(404);

    const untouched = await db.notification.findUniqueOrThrow({ where: { id: notificationA2.id } });
    expect(untouched.readAt).toBeNull();
  });
});

describe("PATCH /api/notifications/read-all", () => {
  it("ne marque comme lues que les notifications de l'appelant", async () => {
    setSession({ id: userA.id });
    await markAllRead();

    const remaining = await db.notification.findMany({ where: { userId: userA.id, readAt: null } });
    expect(remaining).toHaveLength(0);

    const bNotification = await db.notification.findFirst({ where: { userId: userB.id } });
    expect(bNotification?.readAt).toBeNull();
  });
});

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json([]);

  const { searchParams } = new URL(req.url);
  const key = searchParams.get("key");

  if (key) {
    const snapshots = await db.metricSnapshot.findMany({
      where: { organizationId: orgId, metricDefinition: { key } },
      orderBy: { periodStart: "asc" },
      include: { metricDefinition: { select: { key: true, name: true, unit: true } } },
    });
    return NextResponse.json(snapshots);
  }

  // Sans clé : le dernier instantané connu de chaque métrique active.
  const definitions = await db.metricDefinition.findMany({
    where: { organizationId: orgId, isActive: true },
    include: { snapshots: { orderBy: { periodStart: "desc" }, take: 1 } },
  });

  const latest = definitions.map((d) => ({
    key: d.key,
    name: d.name,
    unit: d.unit,
    minSampleSize: d.minSampleSize,
    snapshot: d.snapshots[0] ?? null,
  }));

  return NextResponse.json(latest);
}

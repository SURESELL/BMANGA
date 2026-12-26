import { describe, expect, it } from "vitest";
import { DEFAULT_NOTIFICATION_PREFERENCES, resolveNotificationPreferences } from "@/lib/notification-preferences";

describe("resolveNotificationPreferences", () => {
  it("retombe sur les valeurs par défaut quand rien n'est stocké", () => {
    expect(resolveNotificationPreferences(null)).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
    expect(resolveNotificationPreferences(undefined)).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
  });

  it("applique les valeurs stockées quand elles sont valides", () => {
    const stored = { email: { incidents: false, risks: true, deadlines: true, reports: true }, inapp: { incidents: true, risks: true, deadlines: false, reports: false } };
    expect(resolveNotificationPreferences(stored)).toEqual(stored);
  });

  it("comble les catégories manquantes avec leur défaut plutôt que d'échouer", () => {
    const partial = { email: { incidents: false } };
    const resolved = resolveNotificationPreferences(partial);
    expect(resolved.email.incidents).toBe(false);
    expect(resolved.email.risks).toBe(DEFAULT_NOTIFICATION_PREFERENCES.email.risks);
    expect(resolved.inapp).toEqual(DEFAULT_NOTIFICATION_PREFERENCES.inapp);
  });

  it("ignore une valeur mal typée (pas un booléen) et retombe sur le défaut", () => {
    const corrupted = { email: { incidents: "yes" } };
    expect(resolveNotificationPreferences(corrupted).email.incidents).toBe(DEFAULT_NOTIFICATION_PREFERENCES.email.incidents);
  });

  it("ne plante pas sur un objet complètement inattendu", () => {
    expect(resolveNotificationPreferences("not an object")).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
    expect(resolveNotificationPreferences(42)).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
  });
});

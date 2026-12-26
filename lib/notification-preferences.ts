export type NotificationCategory = "incidents" | "risks" | "deadlines" | "reports";

export interface NotificationPreferences {
  email: Record<NotificationCategory, boolean>;
  inapp: Record<NotificationCategory, boolean>;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  email: { incidents: true, risks: true, deadlines: true, reports: false },
  inapp: { incidents: true, risks: false, deadlines: true, reports: false },
};

const CATEGORIES: NotificationCategory[] = ["incidents", "risks", "deadlines", "reports"];

/**
 * Fusionne la valeur stockée (JSON libre, potentiellement partielle ou
 * invalide si modifiée hors de l'API) avec les valeurs par défaut — une
 * préférence manquante ou mal typée retombe sur son défaut plutôt que de
 * faire échouer la lecture.
 */
export function resolveNotificationPreferences(stored: unknown): NotificationPreferences {
  const raw = (stored && typeof stored === "object" ? stored : {}) as Partial<{
    email: Partial<Record<string, unknown>>;
    inapp: Partial<Record<string, unknown>>;
  }>;

  const resolveChannel = (channel: "email" | "inapp"): Record<NotificationCategory, boolean> => {
    const storedChannel = raw[channel];
    const result = { ...DEFAULT_NOTIFICATION_PREFERENCES[channel] };
    for (const category of CATEGORIES) {
      const value = storedChannel?.[category];
      if (typeof value === "boolean") result[category] = value;
    }
    return result;
  };

  return { email: resolveChannel("email"), inapp: resolveChannel("inapp") };
}

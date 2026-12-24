import { defineConfig, devices } from "@playwright/test";

/**
 * Suite E2E automatisée et versionnée (CORE-40 du CDC PREUVIA 360) : fait
 * tourner un vrai Chromium contre l'application réellement buildée
 * (`next start`), à la différence des vérifications ad hoc non conservées
 * dans le dépôt. `webServer` démarre et arrête le serveur automatiquement,
 * localement comme en CI.
 */
const PORT = 3012;
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [["github"], ["list"], ["html", { open: "never" }]] : [["list"]],
  timeout: 30_000,
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
          ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } }
          : {}),
      },
    },
  ],
  webServer: process.env.PLAYWRIGHT_SKIP_WEBSERVER
    ? undefined
    : {
        command: `npx next start -p ${PORT}`,
        url: `${BASE_URL}/login`,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
        // next-auth réécrit systématiquement l'URL de la requête avec
        // NEXTAUTH_URL (voir reqWithEnvURL dans next-auth/lib/env.js),
        // indépendamment de trustHost. Si .env.local pointe encore vers le
        // port 3000 du serveur de dev, les redirections internes (ex :
        // /change-password imposé après une invitation) partent vers un
        // port mort et échouent en ERR_CONNECTION_REFUSED. On force ici la
        // valeur exacte utilisée par cette suite.
        // 0 : chaque requête authentifiée revérifie le compte contre la base
        // (voir lib/auth.ts) plutôt que d'attendre l'intervalle de
        // production — rend le comportement de révocation déterministe et
        // testable sans devoir simuler l'écoulement du temps.
        env: { NEXTAUTH_URL: BASE_URL, SESSION_REVALIDATE_INTERVAL_MS: "0" },
      },
});

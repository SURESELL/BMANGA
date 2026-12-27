import { EventEmitter } from "node:events";
import { describe, expect, it, vi, beforeEach } from "vitest";

const lookupMock = vi.fn();
vi.mock("node:dns/promises", () => ({
  default: { lookup: (...args: unknown[]) => lookupMock(...args) },
}));

// Simule node:http/node:https sans jamais ouvrir de vraie connexion réseau :
// capture les options passées à `request()` (notamment `hostname`, pour
// prouver que la connexion réelle cible bien l'IP épinglée, jamais le nom
// d'hôte) et répond via un faux IncomingMessage piloté par le test.
function makeFakeRequest() {
  const req = new EventEmitter() as EventEmitter & { end: () => void; destroy: () => void };
  req.end = vi.fn();
  req.destroy = vi.fn();
  return req;
}

const httpRequestMock = vi.fn();
const httpsRequestMock = vi.fn();
vi.mock("node:http", () => ({
  default: { request: (...args: unknown[]) => httpRequestMock(...args) },
}));
vi.mock("node:https", () => ({
  default: { request: (...args: unknown[]) => httpsRequestMock(...args) },
}));

import { checkUrlSafety, safeFetchUrl } from "@/lib/ssrf-guard";

describe("checkUrlSafety", () => {
  beforeEach(() => {
    lookupMock.mockReset();
  });

  it("refuse un schéma autre que http/https", async () => {
    const result = await checkUrlSafety("file:///etc/passwd");
    expect(result.safe).toBe(false);
  });

  it("refuse une URL invalide", async () => {
    const result = await checkUrlSafety("pas une url");
    expect(result.safe).toBe(false);
  });

  it("refuse localhost explicitement", async () => {
    const result = await checkUrlSafety("http://localhost/secret");
    expect(result.safe).toBe(false);
  });

  it.each([
    "http://127.0.0.1/",
    "http://10.0.0.5/",
    "http://172.16.0.1/",
    "http://172.31.255.255/",
    "http://192.168.1.1/",
    "http://169.254.169.254/latest/meta-data/", // métadonnées cloud
    "http://100.64.0.1/",
    "http://[::1]/",
    "http://[fe80::1]/",
    "http://[fc00::1]/",
  ])("refuse une IP littérale privée/réservée (%s)", async (url) => {
    const result = await checkUrlSafety(url);
    expect(result.safe).toBe(false);
  });

  it("accepte une IP littérale publique", async () => {
    const result = await checkUrlSafety("http://93.184.216.34/");
    expect(result.safe).toBe(true);
  });

  // Trouvaille Vercel "IPv6 literal normalization enables private-network
  // SSRF through mapped addresses" (2026-12-27) : une IPv4 privée/réservée
  // mappée en IPv6 a plusieurs écritures équivalentes (pointillée ou
  // hexadécimale, "::" compressé ou non) — l'ancienne implémentation ne
  // reconnaissait que la forme "::ffff:a.b.c.d" et laissait passer les
  // autres comme publiques.
  it.each([
    ["http://[::ffff:127.0.0.1]/", "127.0.0.1 mappée, notation pointillée"],
    ["http://[::ffff:7f00:1]/", "127.0.0.1 mappée, notation hexadécimale"],
    ["http://[::ffff:a9fe:a9fe]/", "169.254.169.254 (métadonnées cloud) mappée, notation hexadécimale"],
    ["http://[0:0:0:0:0:ffff:a9fe:a9fe]/", "même adresse, forme non compressée"],
    ["http://[::1]/", "loopback, forme compressée"],
    ["http://[0:0:0:0:0:0:0:1]/", "loopback, forme non compressée"],
    ["http://[0000:0000:0000:0000:0000:0000:0000:0001]/", "loopback, forme non compressée avec zéros de tête"],
  ])("refuse %s (%s)", async (url) => {
    const result = await checkUrlSafety(url);
    expect(result.safe).toBe(false);
  });

  it("accepte une adresse IPv6 publique non mappée, quelle que soit sa forme", async () => {
    const compressed = await checkUrlSafety("http://[2001:4860:4860::8888]/");
    expect(compressed.safe).toBe(true);
    const expanded = await checkUrlSafety("http://[2001:4860:4860:0:0:0:0:8888]/");
    expect(expanded.safe).toBe(true);
  });

  it("refuse un nom d'hôte qui résout vers une IP privée (DNS rebinding)", async () => {
    lookupMock.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
    const result = await checkUrlSafety("https://exemple-interne.test/");
    expect(result.safe).toBe(false);
    expect(result.reason).toMatch(/interne/i);
  });

  it("accepte un nom d'hôte qui résout vers une IP publique", async () => {
    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    const result = await checkUrlSafety("https://exemple-externe.test/");
    expect(result.safe).toBe(true);
    expect(result.resolvedIp).toBe("93.184.216.34");
  });

  it("retourne l'IP littérale dans resolvedIp sans jamais appeler dns.lookup", async () => {
    const result = await checkUrlSafety("http://93.184.216.34/");
    expect(result.safe).toBe(true);
    expect(result.resolvedIp).toBe("93.184.216.34");
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it("refuse une IPv6 littérale privée entre crochets sans jamais appeler dns.lookup (et non par accident)", async () => {
    const result = await checkUrlSafety("http://[::1]/");
    expect(result.safe).toBe(false);
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it("refuse si la résolution DNS échoue", async () => {
    lookupMock.mockRejectedValue(new Error("ENOTFOUND"));
    const result = await checkUrlSafety("https://introuvable.test/");
    expect(result.safe).toBe(false);
  });

  it("refuse si une seule des adresses résolues est privée", async () => {
    lookupMock.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.1", family: 4 },
    ]);
    const result = await checkUrlSafety("https://multi-adresses.test/");
    expect(result.safe).toBe(false);
  });
});

type FakeRes = EventEmitter & { statusCode: number; headers: Record<string, string> };
type RequestMock = typeof httpsRequestMock;

function mockOneResponse(mock: RequestMock, statusCode: number, headers: Record<string, string>, bodyChunks: Buffer[] = []) {
  mock.mockImplementationOnce((_options: unknown, callback: (res: FakeRes) => void) => {
    const req = makeFakeRequest();
    const res = new EventEmitter() as FakeRes;
    res.statusCode = statusCode;
    res.headers = headers;
    queueMicrotask(() => {
      callback(res);
      queueMicrotask(() => {
        for (const chunk of bodyChunks) res.emit("data", chunk);
        res.emit("end");
      });
    });
    return req;
  });
}

describe("safeFetchUrl", () => {
  beforeEach(() => {
    lookupMock.mockReset();
    httpRequestMock.mockReset();
    httpsRequestMock.mockReset();
  });

  it("se connecte à l'IP déjà validée, jamais au nom d'hôte (anti DNS rebinding)", async () => {
    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    mockOneResponse(httpsRequestMock, 200, { "content-type": "text/plain" }, [Buffer.from("ok")]);

    const result = await safeFetchUrl("https://exemple-externe.test/page");

    expect(result.ok).toBe(true);
    expect(lookupMock).toHaveBeenCalledTimes(1); // une seule résolution DNS, jamais une seconde au moment de la connexion
    const options = httpsRequestMock.mock.calls[0][0];
    expect(options.hostname).toBe("93.184.216.34"); // connexion réelle sur l'IP épinglée...
    expect(options.headers.Host).toBe("exemple-externe.test"); // ...mais Host et SNI conservent le vrai nom d'hôte
    expect(options.servername).toBe("exemple-externe.test");
  });

  it("ne fixe pas de servername quand la cible est une IP littérale", async () => {
    mockOneResponse(httpRequestMock, 200, {}, [Buffer.from("ok")]);
    await safeFetchUrl("http://93.184.216.34/");
    const options = httpRequestMock.mock.calls[0][0];
    expect(options.hostname).toBe("93.184.216.34");
    expect(options.servername).toBeUndefined();
  });

  it("revalide la sécurité à chaque redirection et refuse une redirection vers un réseau interne", async () => {
    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    mockOneResponse(httpsRequestMock, 302, { location: "http://169.254.169.254/latest/meta-data/" });

    const result = await safeFetchUrl("https://exemple-externe.test/");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/interne|autorisée/i);
    // La redirection ne doit jamais être suivie réellement vers la cible interne.
    expect(httpRequestMock).not.toHaveBeenCalled();
  });

  it("coupe la connexion et refuse une réponse dépassant la taille maximale", async () => {
    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    const oversized = Buffer.alloc(20 * 1024 * 1024 + 1);
    let destroyed = false;
    httpsRequestMock.mockImplementationOnce((_options: unknown, callback: (res: FakeRes) => void) => {
      const req = makeFakeRequest();
      req.destroy = vi.fn(() => {
        destroyed = true;
      });
      const res = new EventEmitter() as FakeRes;
      res.statusCode = 200;
      res.headers = {};
      queueMicrotask(() => {
        callback(res);
        queueMicrotask(() => res.emit("data", oversized));
      });
      return req;
    });

    const result = await safeFetchUrl("https://exemple-externe.test/");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/volumineux/i);
    expect(destroyed).toBe(true);
  });
});

import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

const createMock = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: (...args: unknown[]) => createMock(...args) };
  },
}));

const extractRawTextMock = vi.fn();
vi.mock("mammoth", () => ({
  default: { extractRawText: (...args: unknown[]) => extractRawTextMock(...args) },
  extractRawText: (...args: unknown[]) => extractRawTextMock(...args),
}));

import { readSourceContent } from "@/lib/ai-document-reader";

function toolUseResponse(input: unknown) {
  return { content: [{ type: "tool_use", name: "report_extraction", id: "t1", input }] };
}

describe("readSourceContent", () => {
  beforeEach(() => {
    createMock.mockReset();
    extractRawTextMock.mockReset();
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test-key");
    vi.stubEnv("DATA_AI_READING_MODEL", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("refuse sans clé API configurée", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const result = await readSourceContent({ bytes: new TextEncoder().encode("abc"), mimeType: "text/plain", label: "test.txt" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/clé api/i);
    expect(createMock).not.toHaveBeenCalled();
  });

  it("refuse un format non pris en charge", async () => {
    const result = await readSourceContent({ bytes: new Uint8Array([1, 2, 3]), mimeType: "application/zip", label: "test.zip" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/non pris en charge/i);
  });

  it("lit un PDF et renvoie le contenu structuré", async () => {
    createMock.mockResolvedValue(
      toolUseResponse({ rawContent: "Texte extrait", propositions: [{ targetField: "Obligation.description", newValue: "X" }] }),
    );
    const result = await readSourceContent({ bytes: new Uint8Array([1, 2, 3]), mimeType: "application/pdf", label: "doc.pdf" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.result.rawContent).toBe("Texte extrait");
      expect(result.result.propositions).toHaveLength(1);
      expect(result.model).toBe("claude-sonnet-5-6");
    }
    const call = createMock.mock.calls[0][0];
    const userContent = call.messages[0].content;
    expect(userContent[1].type).toBe("document");
    expect(userContent[1].source.media_type).toBe("application/pdf");
    // "auto", pas "tool" : l'API Anthropic refuse le forçage "tool"/"any"
    // pour certains modèles (voir le commentaire dans lib/ai-document-reader.ts).
    expect(call.tool_choice).toEqual({ type: "auto" });
  });

  it("lit une image en tant que bloc image", async () => {
    createMock.mockResolvedValue(toolUseResponse({ rawContent: "", propositions: [] }));
    await readSourceContent({ bytes: new Uint8Array([1]), mimeType: "image/png", label: "photo.png" });
    const call = createMock.mock.calls[0][0];
    expect(call.messages[0].content[1].type).toBe("image");
    expect(call.messages[0].content[1].source.media_type).toBe("image/png");
  });

  it("nettoie le HTML avant de l'envoyer en texte", async () => {
    createMock.mockResolvedValue(toolUseResponse({ rawContent: "", propositions: [] }));
    const html = "<html><body><script>alert(1)</script><p>Bonjour <b>monde</b></p></body></html>";
    await readSourceContent({ bytes: new TextEncoder().encode(html), mimeType: "text/html", label: "page.html" });
    const call = createMock.mock.calls[0][0];
    const textBlock = call.messages[0].content[1];
    expect(textBlock.type).toBe("text");
    expect(textBlock.text).not.toContain("<script>");
    expect(textBlock.text).not.toContain("alert(1)");
    expect(textBlock.text).toContain("Bonjour");
    expect(textBlock.text).toContain("monde");
  });

  it("extrait le texte d'un .docx via mammoth", async () => {
    extractRawTextMock.mockResolvedValue({ value: "Contenu Word extrait" });
    createMock.mockResolvedValue(toolUseResponse({ rawContent: "", propositions: [] }));
    await readSourceContent({
      bytes: new Uint8Array([1, 2]),
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      label: "doc.docx",
    });
    expect(extractRawTextMock).toHaveBeenCalled();
    const call = createMock.mock.calls[0][0];
    expect(call.messages[0].content[1].text).toBe("Contenu Word extrait");
  });

  it("renvoie une erreur si l'extraction .docx échoue", async () => {
    extractRawTextMock.mockRejectedValue(new Error("corrupt"));
    const result = await readSourceContent({
      bytes: new Uint8Array([1, 2]),
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      label: "doc.docx",
    });
    expect(result.ok).toBe(false);
    expect(createMock).not.toHaveBeenCalled();
  });

  it("refuse si le modèle ne renvoie pas d'appel d'outil", async () => {
    createMock.mockResolvedValue({ content: [{ type: "text", text: "je préfère répondre en texte libre" }] });
    const result = await readSourceContent({ bytes: new TextEncoder().encode("a"), mimeType: "text/plain", label: "a.txt" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/structuré/i);
  });

  it("refuse si le résultat de l'outil ne respecte pas le schéma", async () => {
    createMock.mockResolvedValue(toolUseResponse({ rawContent: 12345, propositions: "pas un tableau" }));
    const result = await readSourceContent({ bytes: new TextEncoder().encode("a"), mimeType: "text/plain", label: "a.txt" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/format attendu/i);
  });

  it("refuse proprement si l'appel au modèle échoue", async () => {
    createMock.mockRejectedValue(new Error("rate limited"));
    const result = await readSourceContent({ bytes: new TextEncoder().encode("a"), mimeType: "text/plain", label: "a.txt" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/rate limited/);
  });

  it("utilise le modèle configuré via DATA_AI_READING_MODEL", async () => {
    vi.stubEnv("DATA_AI_READING_MODEL", "claude-haiku-5-5");
    createMock.mockResolvedValue(toolUseResponse({ rawContent: "", propositions: [] }));
    const result = await readSourceContent({ bytes: new TextEncoder().encode("a"), mimeType: "text/plain", label: "a.txt" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.model).toBe("claude-haiku-5-5");
  });
});

const KNOWN_ACRONYMS: Record<string, string> = {
  id: "ID",
  ids: "IDs",
  uuid: "UUID",
  uuids: "UUIDs",
  url: "URL",
  urls: "URLs",
  uri: "URI",
  uris: "URIs",
  api: "API",
  apis: "APIs",
  ui: "UI",
  ux: "UX",
  html: "HTML",
  css: "CSS",
  json: "JSON",
  yaml: "YAML",
  xml: "XML",
  sql: "SQL",
  svg: "SVG",
  http: "HTTP",
  https: "HTTPS",
  cli: "CLI",
  sdk: "SDK",
};

/**
 * Converts a schema property key (snake_case, kebab-case, camelCase, PascalCase,
 * SCREAMING_SNAKE_CASE, dot.case, etc.) into a human-readable Title Case label.
 * If an explicit non-empty JSON Schema `title` is provided, it is returned as-is.
 */
export function formatFieldTitle(key: string, explicitTitle?: unknown): string {
  if (typeof explicitTitle === "string" && explicitTitle.trim()) {
    return explicitTitle.trim();
  }

  const trimmed = key.trim();
  if (!trimmed) return "";

  const isAllUpper = /[A-Z]/.test(trimmed) && !/[a-z]/.test(trimmed);

  // Replace common key separators and split camelCase / PascalCase / acronym boundaries
  // while keeping pluralized acronyms intact (e.g. "userIDs" -> "user IDs", "HTTPResponse" -> "HTTP Response").
  const spaced = trimmed
    .replace(/[_\-./]+/g, " ")
    .replace(/([A-Z]+)([A-Z](?:[a-rt-z]|s[a-z]))/g, "$1 $2")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();

  if (!spaced) return trimmed;

  return spaced
    .split(" ")
    .map((word) => {
      const lower = word.toLowerCase();
      if (KNOWN_ACRONYMS[lower]) {
        return KNOWN_ACRONYMS[lower];
      }
      if (
        !isAllUpper &&
        /[A-Z]/.test(word) &&
        ((word.length >= 2 && /^[A-Z0-9]+$/.test(word)) ||
          /^[A-Z0-9]{2,}s$/.test(word))
      ) {
        return word;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

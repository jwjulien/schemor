import { describe, it, expect } from "vitest";
import { formatFieldTitle } from "../utils/formatFieldTitle";

describe("formatFieldTitle", () => {
  it("formats snake_case and SCREAMING_SNAKE_CASE keys", () => {
    expect(formatFieldTitle("depends_on")).toBe("Depends On");
    expect(formatFieldTitle("depends_on_components")).toBe(
      "Depends On Components"
    );
    expect(formatFieldTitle("SCREAMING_SNAKE_CASE")).toBe(
      "Screaming Snake Case"
    );
    expect(formatFieldTitle("API_ENDPOINT_URL")).toBe("API Endpoint URL");
  });

  it("formats kebab-case and dot.case keys", () => {
    expect(formatFieldTitle("decision-status")).toBe("Decision Status");
    expect(formatFieldTitle("target-url")).toBe("Target URL");
    expect(formatFieldTitle("user.first_name")).toBe("User First Name");
  });

  it("formats camelCase, PascalCase, and acronym boundaries", () => {
    expect(formatFieldTitle("firstName")).toBe("First Name");
    expect(formatFieldTitle("PascalCaseKey")).toBe("Pascal Case Key");
    expect(formatFieldTitle("HTTPResponseCode")).toBe("HTTP Response Code");
    expect(formatFieldTitle("getHTTPResponse")).toBe("Get HTTP Response");
    expect(formatFieldTitle("userID")).toBe("User ID");
    expect(formatFieldTitle("userIDs")).toBe("User IDs");
    expect(formatFieldTitle("featureIDsList")).toBe("Feature IDs List");
    expect(formatFieldTitle("userDTOs")).toBe("User DTOs");
    expect(formatFieldTitle("DNSRecord")).toBe("DNS Record");
    expect(formatFieldTitle("v2Schema")).toBe("V2 Schema");
  });

  it("formats known technical acronyms in lowercase keys", () => {
    expect(formatFieldTitle("feature_id")).toBe("Feature ID");
    expect(formatFieldTitle("related_ids")).toBe("Related IDs");
    expect(formatFieldTitle("doc_uuid")).toBe("Doc UUID");
    expect(formatFieldTitle("ui_mode")).toBe("UI Mode");
  });

  it("handles edge cases and explicit schema titles", () => {
    expect(formatFieldTitle("status")).toBe("Status");
    expect(formatFieldTitle("__private_key__")).toBe("Private Key");
    expect(formatFieldTitle("")).toBe("");
    expect(formatFieldTitle("depends_on", "Upstream Dependencies")).toBe(
      "Upstream Dependencies"
    );
  });
});

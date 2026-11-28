import { describe, it, expect } from "vitest";
import {
  canNavigateBack,
  canNavigateForward,
  createHistoryState,
  pruneHistory,
  pushHistoryLocation,
  renameDocumentInHistory,
  renameTableInHistory,
  stepHistoryBack,
  stepHistoryForward,
} from "../utils/navigationHistory";

describe("navigationHistory", () => {
  it("pushes unique consecutive locations, navigates back/forward, and truncates forward stack on new branch", () => {
    let h = createHistoryState();
    expect(canNavigateBack(h)).toBe(false);
    expect(canNavigateForward(h)).toBe(false);

    h = pushHistoryLocation(h, { model: "features", filename: "a.md" });
    h = pushHistoryLocation(h, { model: "features", filename: "a.md" }); // duplicate no-op
    expect(h.entries).toHaveLength(1);
    expect(canNavigateBack(h)).toBe(false);

    h = pushHistoryLocation(h, { model: "features", filename: "b.md" });
    h = pushHistoryLocation(h, { model: "requirements", filename: "c.md" });
    expect(h.entries).toHaveLength(3);
    expect(canNavigateBack(h)).toBe(true);
    expect(canNavigateForward(h)).toBe(false);

    const back1 = stepHistoryBack(h);
    expect(back1.target).toEqual({ model: "features", filename: "b.md" });
    h = back1.state;
    expect(canNavigateBack(h)).toBe(true);
    expect(canNavigateForward(h)).toBe(true);

    const fwd1 = stepHistoryForward(h);
    expect(fwd1.target).toEqual({ model: "requirements", filename: "c.md" });
    h = fwd1.state;
    expect(canNavigateForward(h)).toBe(false);

    // Go back twice and push a new document -> truncates forward history
    h = stepHistoryBack(h).state;
    h = stepHistoryBack(h).state;
    h = pushHistoryLocation(h, { model: "features", filename: "d.md" });
    expect(h.entries).toEqual([
      { model: "features", filename: "a.md" },
      { model: "features", filename: "d.md" },
    ]);
    expect(canNavigateForward(h)).toBe(false);
  });

  it("updates history on document/table rename and prunes deleted documents cleanly", () => {
    let h = createHistoryState();
    h = pushHistoryLocation(h, { model: "features", filename: "a.md" });
    h = pushHistoryLocation(h, { model: "features", filename: "b.md" });
    h = pushHistoryLocation(h, { model: "features", filename: "a.md" });

    h = renameDocumentInHistory(h, "features", "a.md", "alpha.md");
    expect(h.entries[0].filename).toBe("alpha.md");
    expect(h.entries[2].filename).toBe("alpha.md");

    h = renameTableInHistory(h, "features", "capabilities");
    expect(h.entries.every((e) => e.model === "capabilities")).toBe(true);

    // Deleting b.md collapses consecutive duplicate alpha.md entries cleanly
    const pruned = pruneHistory(h, new Set(["capabilities::alpha.md"]));
    expect(pruned.entries).toEqual([
      { model: "capabilities", filename: "alpha.md" },
    ]);
    expect(pruned.index).toBe(0);
  });
});

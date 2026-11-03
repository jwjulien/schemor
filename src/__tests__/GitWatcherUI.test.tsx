import { render, screen, waitFor } from "@solidjs/testing-library";
import { describe, it, expect, vi } from "vitest";
import App from "../App";
import { api } from "../api";
import {
  mockFeaturesTable,
  mockProjectConfig,
  mockRequirementsTable,
} from "./fixtures";
import type { ProjectSnapshot } from "../types";

let capturedFileWatcherCallback: (() => Promise<void>) | null = null;

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (eventName: string, handler: () => Promise<void>) => {
    if (eventName === "project:files-changed") {
      capturedFileWatcherCallback = handler;
    }
    return () => { };
  }),
}));

describe("Git Reversion -> File Watcher -> UI Update Integration", () => {
  it("reverts displayed documents and shows sync badge when git revert/checkout triggers project:files-changed", async () => {
    // 1. Pre-revert state (has modified body + an extra uncommitted document)
    const preRevertTable = JSON.parse(JSON.stringify(mockFeaturesTable));
    preRevertTable.documents[0].title = "Modified Title Before Git Revert";
    preRevertTable.documents[0].data.title = "Modified Title Before Git Revert";
    preRevertTable.documents[0].data.body =
      "# Modified Body\nThis change will be reverted by git.";

    const preRevertSnapshot: ProjectSnapshot = {
      root_path: "/repo/docs",
      config: mockProjectConfig,
      tables: [preRevertTable, mockRequirementsTable],
      issues: [],
      orphaned_images: [],
    };

    // 2. Post-revert state (after `git revert` or `git checkout -- .` on disk)
    const postRevertTable = JSON.parse(JSON.stringify(mockFeaturesTable));
    postRevertTable.documents = [postRevertTable.documents[0]]; // second doc removed by revert
    postRevertTable.documents[0].title = "Restored Original Committed Title";
    postRevertTable.documents[0].data.title =
      "Restored Original Committed Title";
    postRevertTable.documents[0].data.body =
      "# Restored Body\nReverted cleanly to HEAD.";

    const postRevertSnapshot: ProjectSnapshot = {
      root_path: "/repo/docs",
      config: mockProjectConfig,
      tables: [postRevertTable, mockRequirementsTable],
      issues: [],
      orphaned_images: [],
    };

    vi.spyOn(api, "getUserSettings").mockResolvedValue({
      author: "jared",
      recent_projects: ["/repo/docs"],
      theme: "dark",
    });
    const openSpy = vi
      .spyOn(api, "openProject")
      .mockResolvedValue(preRevertSnapshot);
    const reloadSpy = vi
      .spyOn(api, "reloadProject")
      .mockResolvedValue(postRevertSnapshot);

    render(() => <App />);

    // Verify initial pre-revert state is rendered
    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith("/repo/docs");
      expect(
        screen.getByDisplayValue("Modified Title Before Git Revert")
      ).toBeInTheDocument();
      expect(screen.getByText("Markdown Rendering")).toBeInTheDocument();
      expect(capturedFileWatcherCallback).not.toBeNull();
    });

    // Simulate Rust notify watcher firing `project:files-changed` after `git revert` / `git reset`
    await capturedFileWatcherCallback!();

    // Verify UI automatically reloads from disk and reverts the document title, body, and list
    await waitFor(() => {
      expect(reloadSpy).toHaveBeenCalledWith("/repo/docs");
      expect(
        screen.getByText(/Synced external disk changes/i)
      ).toBeInTheDocument();
      expect(
        screen.getByDisplayValue("Restored Original Committed Title")
      ).toBeInTheDocument();
      expect(screen.getByText(/Reverted cleanly to HEAD/i)).toBeInTheDocument();
      expect(
        screen.queryByText("Markdown Rendering")
      ).not.toBeInTheDocument();
    });
  });
});
import { render, screen, fireEvent, waitFor } from "@solidjs/testing-library";
import { describe, it, expect, vi, afterEach } from "vitest";
import App from "../App";
import { api } from "../api";
import {
  mockFeaturesTable,
  mockProjectConfig,
  mockRequirementsTable,
} from "./fixtures";
import type { ProjectSnapshot } from "../types";

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async () => () => {}),
}));

describe("Document Back/Forward Navigation History (UI, Keyboard, Mouse & Dirty Guard)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("navigates back and forward via toolbar buttons, Alt+Left/Right, mouse side buttons, and guards dirty edits", async () => {
    const snapshot: ProjectSnapshot = {
      root_path: "/project",
      config: mockProjectConfig,
      tables: [
        JSON.parse(JSON.stringify(mockFeaturesTable)),
        JSON.parse(JSON.stringify(mockRequirementsTable)),
      ],
      issues: [],
      orphaned_images: [],
    };

    vi.spyOn(api, "getUserSettings").mockResolvedValue({
      author: "jared",
      recent_projects: ["/project"],
      theme: "dark",
    });
    vi.spyOn(api, "openProject").mockResolvedValue(snapshot);

    render(() => <App />);

    // Initial doc: features/schema-editor.md
    await waitFor(() => {
      expect(screen.getByDisplayValue("Schema Editor")).toBeInTheDocument();
    });

    const backBtn = screen.getByRole("button", { name: /^Back$/i });
    const forwardBtn = screen.getByRole("button", { name: /^Forward$/i });
    expect(backBtn).toHaveAttribute("title", "Back (Alt+Left)");
    expect(forwardBtn).toHaveAttribute("title", "Forward (Alt+Right)");
    expect(backBtn).toBeDisabled();
    expect(forwardBtn).toBeDisabled();

    // 1. Navigate to another document in the same table
    await fireEvent.click(screen.getByText("Markdown Rendering"));
    await waitFor(() => {
      expect(
        screen.getByDisplayValue("Markdown Rendering")
      ).toBeInTheDocument();
    });
    expect(backBtn).toBeEnabled();
    expect(forwardBtn).toBeDisabled();

    // 2. Click Back toolbar button -> returns to Schema Editor
    await fireEvent.click(backBtn);
    await waitFor(() => {
      expect(screen.getByDisplayValue("Schema Editor")).toBeInTheDocument();
    });
    expect(backBtn).toBeDisabled();
    expect(forwardBtn).toBeEnabled();

    // 3. Follow an incoming reference link to requirements/property-rename-migration.md
    await fireEvent.click(screen.getByText("Property Rename Migration"));
    await waitFor(() => {
      expect(
        screen.getByDisplayValue("Property Rename Migration")
      ).toBeInTheDocument();
    });
    // Forward stack truncated on new branch
    expect(backBtn).toBeEnabled();
    expect(forwardBtn).toBeDisabled();

    // 4. Alt+ArrowLeft goes back across tables to Schema Editor
    await fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });
    await waitFor(() => {
      expect(screen.getByDisplayValue("Schema Editor")).toBeInTheDocument();
    });
    expect(forwardBtn).toBeEnabled();

    // 5. Alt+ArrowRight goes forward back to Property Rename Migration
    await fireEvent.keyDown(window, { key: "ArrowRight", altKey: true });
    await waitFor(() => {
      expect(
        screen.getByDisplayValue("Property Rename Migration")
      ).toBeInTheDocument();
    });

    // 6. Mouse Back (button 3) and Mouse Forward (button 4)
    await fireEvent.mouseUp(window, { button: 3 });
    await waitFor(() => {
      expect(screen.getByDisplayValue("Schema Editor")).toBeInTheDocument();
    });

    await fireEvent.mouseUp(window, { button: 4 });
    await waitFor(() => {
      expect(
        screen.getByDisplayValue("Property Rename Migration")
      ).toBeInTheDocument();
    });

    // 7. Dirty document prompts Unsaved Changes modal before navigating back
    await fireEvent.input(screen.getByDisplayValue("Property Rename Migration"), {
      target: { value: "Edited Requirement" },
    });
    await fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Cancel keeps us on the dirty document without altering history
    await fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Edited Requirement")).toBeInTheDocument();
    expect(backBtn).toBeEnabled();
    expect(forwardBtn).toBeDisabled();

    // Discard navigates back to Schema Editor
    await fireEvent.click(backBtn);
    await fireEvent.click(screen.getByRole("button", { name: /^Discard$/i }));
    await waitFor(() => {
      expect(screen.getByDisplayValue("Schema Editor")).toBeInTheDocument();
    });
    expect(forwardBtn).toBeEnabled();
  });

  it("navigates back to the originating document after clicking '+ New <child>' from Referenced By (Discard and Save)", async () => {
    const snapshot: ProjectSnapshot = {
      root_path: "/project",
      config: mockProjectConfig,
      tables: [
        JSON.parse(JSON.stringify(mockFeaturesTable)),
        JSON.parse(JSON.stringify(mockRequirementsTable)),
      ],
      issues: [],
      orphaned_images: [],
    };

    vi.spyOn(api, "getUserSettings").mockResolvedValue({
      author: "jared",
      recent_projects: ["/project"],
      theme: "dark",
    });
    vi.spyOn(api, "openProject").mockResolvedValue(snapshot);

    const savedSnapshot: ProjectSnapshot = JSON.parse(JSON.stringify(snapshot));
    savedSnapshot.tables[1].documents.push({
      model: "requirements",
      filename: "new-linked-req.md",
      path: "/project/requirements/new-linked-req.md",
      format: "md",
      id: "44444444-4444-4444-8444-444444444444",
      title: "New Linked Req",
      expected_filename: "new-linked-req.md",
      data: {
        id: "44444444-4444-4444-8444-444444444444",
        title: "New Linked Req",
        feature_id: "11111111-1111-4111-8111-111111111111",
        created_by: "jared",
        created_on: "2026-11-28T12:00:00Z",
        modified_by: "jared",
        modified_on: "2026-11-28T12:00:00Z",
        body: "# Overview\n\n",
      },
      issues: [],
      referenced_by: [],
    });

    const saveSpy = vi.spyOn(api, "saveDocument").mockResolvedValue({
      saved_filename: "new-linked-req.md",
      snapshot: savedSnapshot,
    });

    render(() => <App />);

    // Starts on features/schema-editor.md (single history entry, Back disabled)
    await waitFor(() => {
      expect(screen.getByDisplayValue("Schema Editor")).toBeInTheDocument();
    });
    const backBtn = screen.getByRole("button", { name: /^Back$/i });
    const forwardBtn = screen.getByRole("button", { name: /^Forward$/i });
    expect(backBtn).toBeDisabled();

    // 1. Click "+ New requirements (feature_id)" from Referenced By card
    await fireEvent.click(
      screen.getByRole("button", { name: /New requirements \(feature_id\)/i })
    );

    // Editor opens a new untitled document in `requirements`, and Back is now enabled!
    await waitFor(() => {
      expect(screen.getByText("/requirements/untitled.md")).toBeInTheDocument();
    });
    expect(backBtn).toBeEnabled();

    // 2. Navigate back and Discard -> returns cleanly to features/schema-editor.md!
    await fireEvent.click(backBtn);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await fireEvent.click(screen.getByRole("button", { name: /^Discard$/i }));

    await waitFor(() => {
      expect(screen.getByDisplayValue("Schema Editor")).toBeInTheDocument();
    });
    expect(backBtn).toBeDisabled();
    expect(forwardBtn).toBeDisabled();

    // 3. Click "+ New requirements (feature_id)" again, enter title, navigate back and Save ->
    // saves new doc, returns to Schema Editor, and Forward goes to the newly saved doc!
    await fireEvent.click(
      screen.getByRole("button", { name: /New requirements \(feature_id\)/i })
    );
    await waitFor(() => {
      expect(screen.getByText("/requirements/untitled.md")).toBeInTheDocument();
    });

    const titleInput = screen.getByPlaceholderText(
      /Enter a unique document title/i
    );
    await fireEvent.input(titleInput, { target: { value: "New Linked Req" } });

    await fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await fireEvent.click(screen.getByRole("button", { name: /^Save$/i }));

    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByDisplayValue("Schema Editor")).toBeInTheDocument();
    });
    expect(forwardBtn).toBeEnabled();

    // Forward takes us to the newly saved linked requirement
    await fireEvent.click(forwardBtn);
    await waitFor(() => {
      expect(screen.getByDisplayValue("New Linked Req")).toBeInTheDocument();
    });
  });
});

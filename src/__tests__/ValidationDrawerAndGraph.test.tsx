import { render, screen, fireEvent, waitFor } from "@solidjs/testing-library";
import { describe, it, expect, vi } from "vitest";
import { ValidationDrawer } from "../components/ValidationDrawer";
import { RelationshipGraphView } from "../components/RelationshipGraphView";
import { MarkdownRenderer } from "../components/MarkdownRenderer";
import { NewTableModal, SettingsModal } from "../components/Modals";
import {
  mockFeaturesTable,
  mockProjectConfig,
  mockRequirementsTable,
  mockSnapshotWithIssues,
} from "./fixtures";

describe("ValidationDrawer (Project Health & Guided Remediation)", () => {
  it("surfaces External Drift, Schema Violations, Dangling References, and Orphaned Images", async () => {
    const onAdoptAll = vi.fn(async () => {});
    const onStartRemediationQueue = vi.fn();
    const onResolveDanglingRef = vi.fn(async () => {});
    const onDeleteOrphanedImages = vi.fn(async () => {});

    render(() => (
      <ValidationDrawer
        open={true}
        snapshot={mockSnapshotWithIssues}
        onClose={vi.fn()}
        onAdoptAll={onAdoptAll}
        onAdoptSingle={vi.fn(async () => {})}
        onStartRemediationQueue={onStartRemediationQueue}
        onJumpToDocument={vi.fn()}
        onResolveDanglingRef={onResolveDanglingRef}
        onDeleteOrphanedImages={onDeleteOrphanedImages}
      />
    ));

    // 1. External File Drift section
    expect(
      screen.getByText(/External \/ Hand-Edited File Drift/i)
    ).toBeInTheDocument();
    await fireEvent.click(
      screen.getByRole("button", { name: /Adopt & Normalize All Files/i })
    );
    expect(onAdoptAll).toHaveBeenCalledTimes(1);

    // 2. Schema Validation Violations section
    expect(
      screen.getByText(/Schema Validation Violations/i)
    ).toBeInTheDocument();
    await fireEvent.click(
      screen.getByRole("button", { name: /Start "Fix Next" Queue/i })
    );
    expect(onStartRemediationQueue).toHaveBeenCalledWith(
      "features",
      "markdown-rendering.md"
    );

    // 3. Dangling UUID References section
    expect(screen.getByText(/Dangling UUID References/i)).toBeInTheDocument();
    await fireEvent.click(
      screen.getByRole("button", { name: /Remove Broken Ref/i })
    );
    expect(onResolveDanglingRef).toHaveBeenCalledWith(
      "requirements",
      "broken-req.md",
      "feature_id",
      "99999999-9999-4999-8999-999999999999",
      null
    );

    // 4. Orphaned Images section
    expect(screen.getByText(/Orphaned Images/i)).toBeInTheDocument();
    await fireEvent.click(
      screen.getByRole("button", { name: /Delete All Orphans/i })
    );
    expect(onDeleteOrphanedImages).toHaveBeenCalledWith([
      "/project/features/images/unused-screenshot.png",
    ]);
  });
});

describe("RelationshipGraphView (Schema ER & Document Dependency Graphs)", () => {
  it("renders Schema ER Diagram and switches to Document Dependency Graph", async () => {
    const onOpenTableSchema = vi.fn();
    const onOpenDocument = vi.fn();

    render(() => (
      <RelationshipGraphView
        tables={[mockFeaturesTable, mockRequirementsTable]}
        onOpenTableSchema={onOpenTableSchema}
        onOpenDocument={onOpenDocument}
      />
    ));

    // Schema ER Diagram renders table nodes and x-schemor-ref edges
    expect(screen.getByText("features")).toBeInTheDocument();
    expect(screen.getByText("requirements")).toBeInTheDocument();
    await fireEvent.click(screen.getByText("features"));
    expect(onOpenTableSchema).toHaveBeenCalledWith("features");

    // Switch to Document Dependency Graph
    await fireEvent.click(
      screen.getByRole("button", { name: /Document Dependency Graph/i })
    );
    expect(screen.getByText("Schema Editor")).toBeInTheDocument();
    await fireEvent.click(screen.getByText("Schema Editor"));
    expect(onOpenDocument).toHaveBeenCalledWith(
      "features",
      "schema-editor.md"
    );
  });
});

describe("MarkdownRenderer & Modals", () => {
  it("renders GFM alerts, tables, relative images, and Mermaid diagrams", async () => {
    render(() => (
      <MarkdownRenderer
        projectRoot="/project"
        model="features"
        markdown={
          "# Heading\n\n> [!IMPORTANT] Critical note\n\n![diagram](images/arch.png)\n\n```mermaid\nflowchart LR\n  A --> B\n```"
        }
      />
    ));

    expect(screen.getByText("Heading")).toBeInTheDocument();
    expect(screen.getByText("IMPORTANT")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId("mermaid-svg")).toBeInTheDocument();
    });
  });

  it("pre-selects default_on_new_tables shared properties in NewTableModal", async () => {
    const onCreate = vi.fn(async () => {});

    render(() => (
      <NewTableModal
        open={true}
        projectConfig={mockProjectConfig}
        onClose={vi.fn()}
        onCreate={onCreate}
      />
    ));

    const nameInput = screen.getByPlaceholderText(/milestones, tasks/i);
    await fireEvent.input(nameInput, { target: { value: "milestones" } });
    await fireEvent.click(screen.getByRole("button", { name: "Create Table" }));

    await waitFor(() => {
      expect(onCreate).toHaveBeenCalledWith("milestones", "md", ["status"]);
    });
  });

  it("updates Project Config shared properties and User Settings in SettingsModal", async () => {
    const onSaveProjectConfig = vi.fn(async () => {});
    const onSaveUserSettings = vi.fn(async () => {});

    render(() => (
      <SettingsModal
        open={true}
        projectConfig={mockProjectConfig}
        userSettings={{
          author: "jared",
          recent_projects: ["/project"],
          theme: "dark",
        }}
        onClose={vi.fn()}
        onSaveProjectConfig={onSaveProjectConfig}
        onSaveUserSettings={onSaveUserSettings}
      />
    ));

    await fireEvent.click(
      screen.getByRole("button", { name: /Save Settings & Sync Schemas/i })
    );

    await waitFor(() => {
      expect(onSaveProjectConfig).toHaveBeenCalledTimes(1);
      expect(onSaveUserSettings).toHaveBeenCalledTimes(1);
    });
  });
});


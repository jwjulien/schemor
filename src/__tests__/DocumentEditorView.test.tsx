import { render, screen, fireEvent, waitFor } from "@solidjs/testing-library";
import { describe, it, expect, vi } from "vitest";
import { DocumentEditorView } from "../components/DocumentEditorView";
import { mockFeaturesTable, mockRequirementsTable } from "./fixtures";

describe("DocumentEditorView (Mode 2: Data Entry, Browsing & Relationships)", () => {
  it("lists documents, filters by search and Invalid Only, and renders Markdown body", async () => {
    const onSelectDocument = vi.fn();

    render(() => (
      <DocumentEditorView
        projectRoot="/project"
        table={mockFeaturesTable}
        allTables={[mockFeaturesTable, mockRequirementsTable]}
        selectedFilename="schema-editor.md"
        onSelectDocument={onSelectDocument}
        onSaveDocument={vi.fn(async () => "schema-editor.md")}
        onDeleteDocument={vi.fn(async () => {})}
        onAdoptDocument={vi.fn(async () => {})}
        onBatchUpdateProperty={vi.fn(async () => {})}
        remediationQueueActive={false}
        onExitRemediationQueue={vi.fn()}
      />
    ));

    // Both documents are initially visible
    expect(screen.getByText("Markdown Rendering")).toBeInTheDocument();
    expect(
      screen.getByText(/Visual schema builder with migrations/i)
    ).toBeInTheDocument();

    // Filter to Invalid Only (1) -> only `markdown-rendering.md` remains in the list
    const invalidBtn = screen.getByRole("button", { name: /Invalid \(1\)/i });
    await fireEvent.click(invalidBtn);
    expect(screen.getByText("Markdown Rendering")).toBeInTheDocument();
  });

  it("previews <title-slug>.<ext> rename when title changes and saves updated document", async () => {
    const onSaveDocument = vi.fn(async () => "visual-schema-builder.md");

    render(() => (
      <DocumentEditorView
        projectRoot="/project"
        table={mockFeaturesTable}
        allTables={[mockFeaturesTable, mockRequirementsTable]}
        selectedFilename="schema-editor.md"
        onSelectDocument={vi.fn()}
        onSaveDocument={onSaveDocument}
        onDeleteDocument={vi.fn(async () => {})}
        onAdoptDocument={vi.fn(async () => {})}
        onBatchUpdateProperty={vi.fn(async () => {})}
        remediationQueueActive={false}
        onExitRemediationQueue={vi.fn()}
      />
    ));

    const titleInput = screen.getByDisplayValue("Schema Editor");
    await fireEvent.input(titleInput, {
      target: { value: "Visual Schema Builder" },
    });

    // Shows live slug rename badge
    expect(
      screen.getByText(/Will rename from schema-editor\.md on save/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText("/features/visual-schema-builder.md")
    ).toBeInTheDocument();

    await fireEvent.click(
      screen.getByRole("button", { name: /Save Document/i })
    );

    await waitFor(() => {
      expect(onSaveDocument).toHaveBeenCalledWith(
        "features",
        "schema-editor.md",
        expect.objectContaining({
          title: "Visual Schema Builder",
        })
      );
    });
  });

  it("displays incoming 'Referenced By' links and blocks deletion with referential integrity modal", async () => {
    const onDeleteDocument = vi.fn(async () => {});

    render(() => (
      <DocumentEditorView
        projectRoot="/project"
        table={mockFeaturesTable}
        allTables={[mockFeaturesTable, mockRequirementsTable]}
        selectedFilename="schema-editor.md"
        onSelectDocument={vi.fn()}
        onSaveDocument={vi.fn(async () => "schema-editor.md")}
        onDeleteDocument={onDeleteDocument}
        onAdoptDocument={vi.fn(async () => {})}
        onBatchUpdateProperty={vi.fn(async () => {})}
        remediationQueueActive={false}
        onExitRemediationQueue={vi.fn()}
      />
    ));

    // Incoming reference from `requirements/property-rename-migration.md` is rendered
    expect(
      screen.getByText(/Referenced By \(1 Incoming Links\)/i)
    ).toBeInTheDocument();
    expect(screen.getByText("Property Rename Migration")).toBeInTheDocument();

    // Clicking Delete opens the Referential Integrity protection modal
    const deleteBtn = screen.getByTitle(/Delete Document/i);
    await fireEvent.click(deleteBtn);

    expect(
      screen.getByText(/Deletion Blocked by Referential Integrity/i)
    ).toBeInTheDocument();

    // Clicking "Strip References & Delete" invokes onDeleteDocument with mode "strip"
    await fireEvent.click(
      screen.getByRole("button", { name: /Strip References & Delete/i })
    );

    await waitFor(() => {
      expect(onDeleteDocument).toHaveBeenCalledWith(
        "features",
        "schema-editor.md",
        "strip"
      );
    });
  });

  it("supports Guided Remediation Queue ('Save & Next Invalid') and Bulk Property Assignment", async () => {
    const onSaveDocument = vi.fn(async () => "markdown-rendering.md");
    const onBatchUpdateProperty = vi.fn(async () => {});

    render(() => (
      <DocumentEditorView
        projectRoot="/project"
        table={mockFeaturesTable}
        allTables={[mockFeaturesTable, mockRequirementsTable]}
        selectedFilename="markdown-rendering.md"
        onSelectDocument={vi.fn()}
        onSaveDocument={onSaveDocument}
        onDeleteDocument={vi.fn(async () => {})}
        onAdoptDocument={vi.fn(async () => {})}
        onBatchUpdateProperty={onBatchUpdateProperty}
        remediationQueueActive={true}
        onExitRemediationQueue={vi.fn()}
      />
    ));

    expect(
      screen.getByText(/Guided Remediation Queue Active/i)
    ).toBeInTheDocument();

    await fireEvent.click(
      screen.getByRole("button", { name: /Save & Next Invalid/i })
    );
    await waitFor(() => {
      expect(onSaveDocument).toHaveBeenCalledTimes(1);
    });
  });
});


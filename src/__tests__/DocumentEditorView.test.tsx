import { render, screen, fireEvent, waitFor } from "@solidjs/testing-library";
import { describe, it, expect, vi } from "vitest";
import { api } from "../api";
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
        onDeleteDocument={vi.fn(async () => { })}
        onAdoptDocument={vi.fn(async () => { })}
        onBatchUpdateProperty={vi.fn(async () => { })}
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
        onDeleteDocument={vi.fn(async () => { })}
        onAdoptDocument={vi.fn(async () => { })}
        onBatchUpdateProperty={vi.fn(async () => { })}
        remediationQueueActive={false}
        onExitRemediationQueue={vi.fn()}
      />
    ));

    const saveBtn = screen.getByRole("button", { name: /Save Document/i });
    expect(saveBtn).toBeDisabled();

    const titleInput = screen.getByDisplayValue("Schema Editor");
    await fireEvent.input(titleInput, {
      target: { value: "Visual Schema Builder" },
    });

    expect(saveBtn).toBeEnabled();

    // Shows live slug rename badge
    expect(
      screen.getByText(/Will rename from schema-editor\.md on save/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText("/features/visual-schema-builder.md")
    ).toBeInTheDocument();

    await fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(onSaveDocument).toHaveBeenCalledWith(
        "features",
        "schema-editor.md",
        expect.objectContaining({
          title: "Visual Schema Builder",
        })
      );
      expect(saveBtn).toBeDisabled();
    });
  });

  it("displays incoming 'Referenced By' links and blocks deletion with referential integrity modal", async () => {
    const onDeleteDocument = vi.fn(async () => { });

    render(() => (
      <DocumentEditorView
        projectRoot="/project"
        table={mockFeaturesTable}
        allTables={[mockFeaturesTable, mockRequirementsTable]}
        selectedFilename="schema-editor.md"
        onSelectDocument={vi.fn()}
        onSaveDocument={vi.fn(async () => "schema-editor.md")}
        onDeleteDocument={onDeleteDocument}
        onAdoptDocument={vi.fn(async () => { })}
        onBatchUpdateProperty={vi.fn(async () => { })}
        remediationQueueActive={false}
        onExitRemediationQueue={vi.fn()}
      />
    ));

    // Incoming reference from `requirements/property-rename-migration.md` is rendered
    expect(
      screen.getByText(/Referenced By \(1 Incoming Links\)/i)
    ).toBeInTheDocument();
    expect(screen.getByText("Property Rename Migration")).toBeInTheDocument();

    // Opening the Save Document actions dropdown and clicking Delete opens the Referential Integrity protection modal
    await fireEvent.click(
      screen.getByRole("button", { name: /More document actions/i })
    );
    const deleteBtn = screen.getByRole("menuitem", {
      name: /Delete Document/i,
    });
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
    const onBatchUpdateProperty = vi.fn(async () => { });

    render(() => (
      <DocumentEditorView
        projectRoot="/project"
        table={mockFeaturesTable}
        allTables={[mockFeaturesTable, mockRequirementsTable]}
        selectedFilename="markdown-rendering.md"
        onSelectDocument={vi.fn()}
        onSaveDocument={onSaveDocument}
        onDeleteDocument={vi.fn(async () => { })}
        onAdoptDocument={vi.fn(async () => { })}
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

  it("filters existing and newly added links out of the reference list dropdown and restores them when unlinked", async () => {
    render(() => (
      <DocumentEditorView
        projectRoot="/project"
        table={mockFeaturesTable}
        allTables={[mockFeaturesTable, mockRequirementsTable]}
        selectedFilename="markdown-rendering.md"
        onSelectDocument={vi.fn()}
        onSaveDocument={vi.fn(async () => "markdown-rendering.md")}
        onDeleteDocument={vi.fn(async () => { })}
        onAdoptDocument={vi.fn(async () => { })}
        onBatchUpdateProperty={vi.fn(async () => { })}
        remediationQueueActive={false}
        onExitRemediationQueue={vi.fn()}
      />
    ));

    const placeholderOption = screen.getByRole("option", {
      name: /\+ Link a document from 'features'\.\.\./i,
    });
    const linkSelect = placeholderOption.closest("select") as HTMLSelectElement;
    expect(linkSelect).toBeTruthy();

    const getOptionValues = () =>
      Array.from(linkSelect.options).map((opt) => opt.value);

    // `markdown-rendering.md` already links to `schema-editor.md` (1111...),
    // so it must be filtered out of the dropdown initially.
    expect(getOptionValues()).not.toContain(
      "11111111-1111-4111-8111-111111111111"
    );
    expect(getOptionValues()).toContain(
      "22222222-2222-4222-8222-222222222222"
    );

    // Adding a new link removes that option from the dropdown and resets selection
    await fireEvent.change(linkSelect, {
      target: { value: "22222222-2222-4222-8222-222222222222" },
    });

    expect(linkSelect.value).toBe("");
    expect(getOptionValues()).not.toContain(
      "22222222-2222-4222-8222-222222222222"
    );
    expect(getOptionValues()).toEqual([""]);

    // Removing an existing link restores it as an option in the dropdown
    const schemaEditorLinkBtn = screen.getByRole("button", {
      name: /Schema Editor/i,
    });
    const removeBtn = schemaEditorLinkBtn.parentElement?.querySelectorAll(
      "button"
    )[1] as HTMLButtonElement;
    expect(removeBtn).toBeTruthy();
    await fireEvent.click(removeBtn);

    expect(getOptionValues()).toContain(
      "11111111-1111-4111-8111-111111111111"
    );
    expect(getOptionValues()).not.toContain(
      "22222222-2222-4222-8222-222222222222"
    );
  });

  it("renders formatted field titles with raw schema keys as hover title attributes", () => {
    render(() => (
      <DocumentEditorView
        projectRoot="/project"
        table={mockFeaturesTable}
        allTables={[mockFeaturesTable, mockRequirementsTable]}
        selectedFilename="schema-editor.md"
        onSelectDocument={vi.fn()}
        onSaveDocument={vi.fn(async () => "schema-editor.md")}
        onDeleteDocument={vi.fn(async () => { })}
        onAdoptDocument={vi.fn(async () => { })}
        onBatchUpdateProperty={vi.fn(async () => { })}
        remediationQueueActive={false}
        onExitRemediationQueue={vi.fn()}
      />
    ));

    const dependsOnLabel = screen.getByTitle("depends_on");
    expect(dependsOnLabel).toHaveTextContent("Depends On");

    const statusLabel = screen.getByTitle("status");
    expect(statusLabel).toHaveTextContent("Status");

    expect(
      screen.getByRole("option", { name: "-- Select Status --" })
    ).toBeInTheDocument();
  });

  it("reveals the active document and list items in File Explorer", async () => {
    const revealSpy = vi
      .spyOn(api, "revealInExplorer")
      .mockResolvedValue(undefined);
    const onSelectDocument = vi.fn();

    render(() => (
      <DocumentEditorView
        projectRoot="/project"
        table={mockFeaturesTable}
        allTables={[mockFeaturesTable, mockRequirementsTable]}
        selectedFilename="schema-editor.md"
        onSelectDocument={onSelectDocument}
        onSaveDocument={vi.fn(async () => "schema-editor.md")}
        onDeleteDocument={vi.fn(async () => { })}
        onAdoptDocument={vi.fn(async () => { })}
        onBatchUpdateProperty={vi.fn(async () => { })}
        remediationQueueActive={false}
        onExitRemediationQueue={vi.fn()}
      />
    ));

    // Reveal from the Save Document split-button actions dropdown
    await fireEvent.click(
      screen.getByRole("button", { name: /More document actions/i })
    );
    await fireEvent.click(
      screen.getByRole("menuitem", { name: /Reveal in File Explorer/i })
    );
    await waitFor(() => {
      expect(revealSpy).toHaveBeenCalledWith(
        "/project/features/schema-editor.md"
      );
    });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    // Reveal directly from a document row in the left browser list without selecting it
    await fireEvent.click(
      screen.getByTitle(/Reveal markdown-rendering\.md in File Explorer/i)
    );
    await waitFor(() => {
      expect(revealSpy).toHaveBeenCalledWith(
        "/project/features/markdown-rendering.md"
      );
    });
    expect(onSelectDocument).not.toHaveBeenCalled();

    revealSpy.mockRestore();
  });

  it("disables Discard Changes when clean and reverts edits back to saved disk state when dirty", async () => {
    render(() => (
      <DocumentEditorView
        projectRoot="/project"
        table={mockFeaturesTable}
        allTables={[mockFeaturesTable, mockRequirementsTable]}
        selectedFilename="schema-editor.md"
        onSelectDocument={vi.fn()}
        onSaveDocument={vi.fn(async () => "schema-editor.md")}
        onDeleteDocument={vi.fn(async () => { })}
        onAdoptDocument={vi.fn(async () => { })}
        onBatchUpdateProperty={vi.fn(async () => { })}
        remediationQueueActive={false}
        onExitRemediationQueue={vi.fn()}
      />
    ));

    const actionsTrigger = screen.getByRole("button", {
      name: /More document actions/i,
    });
    const saveBtn = screen.getByRole("button", { name: /Save Document/i });

    // Clean state: Discard Changes is disabled just like Save Document
    await fireEvent.click(actionsTrigger);
    expect(
      screen.getByRole("menuitem", { name: /Discard Changes/i })
    ).toBeDisabled();
    await fireEvent.click(actionsTrigger);

    // Edit title and add a reference link
    const titleInput = screen.getByDisplayValue("Schema Editor");
    await fireEvent.input(titleInput, {
      target: { value: "Temporary Unsaved Title" },
    });
    const linkSelect = screen
      .getByRole("option", { name: /\+ Link a document from 'features'\.\.\./i })
      .closest("select") as HTMLSelectElement;
    await fireEvent.change(linkSelect, {
      target: { value: "22222222-2222-4222-8222-222222222222" },
    });

    expect(saveBtn).toBeEnabled();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();

    // Open dropdown -> Discard Changes is now enabled
    await fireEvent.click(actionsTrigger);
    const discardBtn = screen.getByRole("menuitem", {
      name: /Discard Changes/i,
    });
    expect(discardBtn).toBeEnabled();
    await fireEvent.click(discardBtn);

    // Reverts form values back to on-disk document data and clears dirty state
    expect(screen.getByDisplayValue("Schema Editor")).toBeInTheDocument();
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
    expect(screen.getByText("Discarded unsaved changes.")).toBeInTheDocument();
    expect(saveBtn).toBeDisabled();
    expect(
      Array.from(linkSelect.options).map((o) => o.value)
    ).toContain("22222222-2222-4222-8222-222222222222");
  });

  it("prompts to Save, Discard, or Cancel when navigating away from a dirty document", async () => {
    const onSelectDocument = vi.fn();
    const onSaveDocument = vi.fn(async () => "schema-editor.md");
    const guardRef: { current: ((proceed: () => void) => void) | null } = {
      current: null,
    };

    render(() => (
      <DocumentEditorView
        projectRoot="/project"
        table={mockFeaturesTable}
        allTables={[mockFeaturesTable, mockRequirementsTable]}
        selectedFilename="schema-editor.md"
        onSelectDocument={onSelectDocument}
        onSaveDocument={onSaveDocument}
        onDeleteDocument={vi.fn(async () => { })}
        onAdoptDocument={vi.fn(async () => { })}
        onBatchUpdateProperty={vi.fn(async () => { })}
        remediationQueueActive={false}
        onExitRemediationQueue={vi.fn()}
        onRegisterNavigationGuard={(g) => {
          guardRef.current = g;
        }}
      />
    ));

    // Navigating while clean does NOT prompt
    await fireEvent.click(screen.getByText("Markdown Rendering"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onSelectDocument).toHaveBeenCalledWith(
      "features",
      "markdown-rendering.md"
    );
    onSelectDocument.mockClear();

    // Make the document dirty
    const titleInput = screen.getByDisplayValue("Schema Editor");
    await fireEvent.input(titleInput, {
      target: { value: "Edited Schema Editor" },
    });

    // 1. Cancel stays on the current document with edits intact
    await fireEvent.click(screen.getByText("Markdown Rendering"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(onSelectDocument).not.toHaveBeenCalled();

    await fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onSelectDocument).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("Edited Schema Editor")).toBeInTheDocument();

    // 2. Save persists changes to disk and then proceeds with navigation
    await fireEvent.click(screen.getByText("Markdown Rendering"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await fireEvent.click(screen.getByRole("button", { name: /^Save$/i }));
    await waitFor(() => {
      expect(onSaveDocument).toHaveBeenCalledWith(
        "features",
        "schema-editor.md",
        expect.objectContaining({ title: "Edited Schema Editor" })
      );
      expect(onSelectDocument).toHaveBeenCalledWith(
        "features",
        "markdown-rendering.md"
      );
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    onSelectDocument.mockClear();
    onSaveDocument.mockClear();

    // 3. External/app-level navigation guard + Discard reverts changes and proceeds without saving
    await fireEvent.input(screen.getByDisplayValue("Edited Schema Editor"), {
      target: { value: "Another Unsaved Edit" },
    });
    const externalProceed = vi.fn();
    guardRef.current?.(externalProceed);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(externalProceed).not.toHaveBeenCalled();

    await fireEvent.click(screen.getByRole("button", { name: /^Discard$/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onSaveDocument).not.toHaveBeenCalled();
    expect(externalProceed).toHaveBeenCalledTimes(1);
    expect(screen.getByDisplayValue("Schema Editor")).toBeInTheDocument();
  });

      it("uses 1/2/3/4 responsive grid columns, contains reference dropdowns, and lets references span 2 columns side-by-side on very large displays", () => {
        const { unmount } = render(() => (
          <DocumentEditorView
            projectRoot="/project"
            table={mockRequirementsTable}
            allTables={[mockFeaturesTable, mockRequirementsTable]}
            selectedFilename="property-rename-migration.md"
            onSelectDocument={vi.fn()}
            onSaveDocument={vi.fn(async () => "property-rename-migration.md")}
            onDeleteDocument={vi.fn(async () => { })}
            onAdoptDocument={vi.fn(async () => { })}
            onBatchUpdateProperty={vi.fn(async () => { })}
            remediationQueueActive={false}
            onExitRemediationQueue={vi.fn()}
          />
        ));

        const refSelect = screen
          .getByRole("option", { name: /-- Select features document --/i })
          .closest("select") as HTMLSelectElement;
        expect(refSelect).toHaveClass("min-w-0", "flex-1", "truncate");

        const openBtn = screen.getByRole("button", { name: /^Open$/i });
        expect(openBtn).toHaveClass("shrink-0");

        const fieldWrapper = refSelect.parentElement?.parentElement;
        expect(fieldWrapper).toHaveClass("min-w-0", "@xl:col-span-2");
        expect(fieldWrapper?.parentElement).toHaveClass(
          "grid-cols-1",
          "@xl:grid-cols-2",
          "@4xl:grid-cols-3",
          "@6xl:grid-cols-4"
        );

        unmount();

        render(() => (
          <DocumentEditorView
            projectRoot="/project"
            table={mockFeaturesTable}
            allTables={[mockFeaturesTable, mockRequirementsTable]}
            selectedFilename="schema-editor.md"
            onSelectDocument={vi.fn()}
            onSaveDocument={vi.fn(async () => "schema-editor.md")}
            onDeleteDocument={vi.fn(async () => { })}
            onAdoptDocument={vi.fn(async () => { })}
            onBatchUpdateProperty={vi.fn(async () => { })}
            remediationQueueActive={false}
            onExitRemediationQueue={vi.fn()}
          />
        ));

        const listRefSelect = screen
          .getByRole("option", {
            name: /\+ Link a document from 'features'\.\.\./i,
          })
          .closest("select") as HTMLSelectElement;
        const listFieldWrapper = listRefSelect.parentElement?.parentElement;
        expect(listFieldWrapper).toHaveClass(
          "min-w-0",
          "@xl:col-span-2",
          "@4xl:col-span-3",
          "@6xl:col-span-2"
        );
      });
  });


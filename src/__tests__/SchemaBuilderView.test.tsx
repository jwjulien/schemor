import { render, screen, fireEvent, waitFor } from "@solidjs/testing-library";
import { describe, it, expect, vi } from "vitest";
import { SchemaBuilderView } from "../components/SchemaBuilderView";
import {
  mockFeaturesTable,
  mockProjectConfig,
  mockRequirementsTable,
} from "./fixtures";

describe("SchemaBuilderView (Mode 1: Schema / Model Definition)", () => {
  it("renders automatic system fields and existing custom properties", () => {
    render(() => (
      <SchemaBuilderView
        table={mockFeaturesTable}
        allTables={[mockFeaturesTable, mockRequirementsTable]}
        projectConfig={mockProjectConfig}
        onSaveSchema={vi.fn(async () => { })}
        onRenameTable={vi.fn(async () => { })}
        onDeleteTable={vi.fn(async () => { })}
        onPromoteSharedProperty={vi.fn(async () => { })}
      />
    ));

    expect(
      screen.getByText(/Automatic System Fields/i)
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue("status")).toBeInTheDocument();
    expect(screen.getByDisplayValue("depends_on")).toBeInTheDocument();
    expect(screen.getByText(/Shared: status/i)).toBeInTheDocument();
  });

  it("tracks property rename and emits a rename_property migration on save", async () => {
    const onSaveSchema = vi.fn(
      async (
        _model: string,
        _schema: Record<string, any>,
        _migrations: any[]
      ) => { }
    );

    render(() => (
      <SchemaBuilderView
        table={mockFeaturesTable}
        allTables={[mockFeaturesTable, mockRequirementsTable]}
        projectConfig={mockProjectConfig}
        onSaveSchema={onSaveSchema}
        onRenameTable={vi.fn(async () => { })}
        onDeleteTable={vi.fn(async () => { })}
        onPromoteSharedProperty={vi.fn(async () => { })}
      />
    ));

    const statusKeyInput = screen.getByDisplayValue("status");
    await fireEvent.input(statusKeyInput, {
      target: { value: "feature_state" },
    });

    // Verify migration banner appears immediately
    expect(
      screen.getByText(/Rename 'status' → 'feature_state'/i)
    ).toBeInTheDocument();

    const saveBtn = screen.getByRole("button", {
      name: /Save Schema & Migrate/i,
    });
    await fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(onSaveSchema).toHaveBeenCalledTimes(1);
    });

    const [modelArg, schemaArg, migrationsArg] = onSaveSchema.mock.calls[0];
    expect(modelArg).toBe("features");
    expect(schemaArg.properties.feature_state).toBeDefined();
    expect(schemaArg.properties.status).toBeUndefined();
    expect(migrationsArg).toEqual([
      { op: "rename_property", from: "status", to: "feature_state" },
    ]);
  });

  it("tracks property deletion and emits a delete_property migration on save", async () => {
    const onSaveSchema = vi.fn(
      async (
        _model: string,
        _schema: Record<string, any>,
        _migrations: any[]
      ) => { }
    );

    render(() => (
      <SchemaBuilderView
        table={mockFeaturesTable}
        allTables={[mockFeaturesTable, mockRequirementsTable]}
        projectConfig={mockProjectConfig}
        onSaveSchema={onSaveSchema}
        onRenameTable={vi.fn(async () => { })}
        onDeleteTable={vi.fn(async () => { })}
        onPromoteSharedProperty={vi.fn(async () => { })}
      />
    ));

    const deleteButtons = screen.getAllByTitle("Delete Property");
    await fireEvent.click(deleteButtons[0]); // Deletes `depends_on` or `status`

    await fireEvent.click(
      screen.getByRole("button", { name: /Save Schema & Migrate/i })
    );

    await waitFor(() => {
      expect(onSaveSchema).toHaveBeenCalledTimes(1);
    });

    const [, , migrationsArg] = onSaveSchema.mock.calls[0];
    expect(migrationsArg.length).toBe(1);
    expect(migrationsArg[0].op).toBe("delete_property");
  });

  it("inserts a shared project property from schemor.json and toggles raw JSON Schema preview", async () => {
    const onSaveSchema = vi.fn(async () => { });

    render(() => (
      <SchemaBuilderView
        table={mockFeaturesTable}
        allTables={[mockFeaturesTable, mockRequirementsTable]}
        projectConfig={mockProjectConfig}
        onSaveSchema={onSaveSchema}
        onRenameTable={vi.fn(async () => { })}
        onDeleteTable={vi.fn(async () => { })}
        onPromoteSharedProperty={vi.fn(async () => { })}
      />
    ));

    // Insert shared property `priority`
    const sharedSelect = screen.getByDisplayValue("+ Add Shared Property...");
    await fireEvent.change(sharedSelect, { target: { value: "priority" } });

    expect(screen.getByDisplayValue("priority")).toBeInTheDocument();
    expect(screen.getByText("Shared: priority")).toBeInTheDocument();

    // Switch format to .yaml and verify format conversion banner
    await fireEvent.click(screen.getByRole("button", { name: ".yaml" }));
    expect(screen.getByText(/Convert 2 file\(s\) from/i)).toBeInTheDocument();

    // Open Raw JSON Schema Preview
    await fireEvent.click(screen.getByRole("button", { name: /JSON Schema/i }));
    expect(
      screen.getByText(/features\.schema\.json Preview/i)
    ).toBeInTheDocument();
  });
});
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  ProjectConfig,
  ProjectSnapshot,
  PropertyMigrationOp,
  SaveDocResult,
  UserSettings,
} from "./types";

export const api = {
  getUserSettings: () => invoke<UserSettings>("get_user_settings"),

  updateUserSettings: (settings: UserSettings) =>
    invoke<UserSettings>("update_user_settings", { settings }),

  openProject: (path: string) =>
    invoke<ProjectSnapshot>("open_project", { path }),

  reloadProject: (path: string) =>
    invoke<ProjectSnapshot>("reload_project", { path }),

  saveProjectSettings: (path: string, config: ProjectConfig) =>
    invoke<ProjectSnapshot>("save_project_settings", { path, config }),

  createNewTable: (
    path: string,
    modelName: string,
    format: string,
    sharedProps: string[]
  ) =>
    invoke<ProjectSnapshot>("create_new_table", {
      path,
      modelName,
      format,
      sharedProps,
    }),

  saveSchemaWithMigrations: (
    path: string,
    model: string,
    schema: Record<string, any>,
    migrations: PropertyMigrationOp[]
  ) =>
    invoke<ProjectSnapshot>("save_schema_with_migrations", {
      path,
      model,
      schema,
      migrations,
    }),

  renameExistingTable: (path: string, oldModel: string, newModel: string) =>
    invoke<ProjectSnapshot>("rename_existing_table", {
      path,
      oldModel,
      newModel,
    }),

  deleteExistingTable: (path: string, model: string, force: boolean) =>
    invoke<ProjectSnapshot>("delete_existing_table", { path, model, force }),

  saveDocument: (
    path: string,
    model: string,
    originalFilename: string | null,
    data: Record<string, any>,
    author: string
  ) =>
    invoke<SaveDocResult>("save_document_cmd", {
      path,
      model,
      originalFilename,
      data,
      author,
    }),

  deleteDocument: (
    path: string,
    model: string,
    filename: string,
    mode: "strip" | "cascade" | null,
    author: string
  ) =>
    invoke<ProjectSnapshot>("delete_document_cmd", {
      path,
      model,
      filename,
      mode,
      author,
    }),

  adoptDocument: (
    path: string,
    model: string,
    filename: string,
    author: string
  ) =>
    invoke<ProjectSnapshot>("adopt_document_cmd", {
      path,
      model,
      filename,
      author,
    }),

  adoptAllDocuments: (path: string, author: string) =>
    invoke<ProjectSnapshot>("adopt_all_documents_cmd", { path, author }),

  batchUpdateProperty: (
    path: string,
    model: string,
    filenames: string[],
    property: string,
    value: any,
    author: string
  ) =>
    invoke<ProjectSnapshot>("batch_update_property_cmd", {
      path,
      model,
      filenames,
      property,
      value,
      author,
    }),

  resolveDanglingRef: (
    path: string,
    model: string,
    filename: string,
    property: string,
    targetUuid: string,
    replacementUuid: string | null,
    author: string
  ) =>
    invoke<ProjectSnapshot>("resolve_dangling_ref_cmd", {
      path,
      model,
      filename,
      property,
      targetUuid,
      replacementUuid,
      author,
    }),

  uploadModelImage: (
    path: string,
    model: string,
    suggestedName: string,
    extension: string,
    base64Data: string
  ) =>
    invoke<string>("upload_model_image_cmd", {
      path,
      model,
      suggestedName,
      extension,
      base64Data,
    }),

  deleteOrphanedImages: (path: string, absolutePaths: string[]) =>
    invoke<ProjectSnapshot>("delete_orphaned_images_cmd", {
      path,
      absolutePaths,
    }),

  revealInExplorer: (filePath: string) =>
    invoke<void>("reveal_in_explorer_cmd", { filePath }),

  pickProjectDirectory: async (): Promise<string | null> => {
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Select Schemor Project Directory",
    });
    return typeof selected === "string" ? selected : null;
  },

  resolveModelAssetUrl: (
    projectRoot: string,
    model: string,
    relativePath: string
  ): string => {
    if (
      relativePath.startsWith("http://") ||
      relativePath.startsWith("https://") ||
      relativePath.startsWith("data:")
    ) {
      return relativePath;
    }
    const cleanRoot = projectRoot.replace(/\\/g, "/").replace(/\/$/, "");
    const cleanRel = relativePath.replace(/\\/g, "/").replace(/^\.\//, "");
    const fullPath = `${cleanRoot}/${model}/${cleanRel}`;
    try {
      return convertFileSrc(fullPath);
    } catch {
      return fullPath;
    }
  },
};


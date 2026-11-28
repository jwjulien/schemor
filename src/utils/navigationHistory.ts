export interface DocumentLocation {
  model: string;
  filename: string;
}

export interface NavigationHistoryState {
  entries: DocumentLocation[];
  index: number;
}

const MAX_HISTORY_ENTRIES = 100;

export function createHistoryState(): NavigationHistoryState {
  return { entries: [], index: -1 };
}

export function locationsEqual(
  a: DocumentLocation | null | undefined,
  b: DocumentLocation | null | undefined
): boolean {
  if (!a || !b) return false;
  return a.model === b.model && a.filename === b.filename;
}

export function pushHistoryLocation(
  state: NavigationHistoryState,
  loc: DocumentLocation
): NavigationHistoryState {
  const current = state.index >= 0 ? state.entries[state.index] : null;
  if (locationsEqual(current, loc)) {
    return state;
  }
  const truncated = state.entries.slice(0, state.index + 1);
  truncated.push({ model: loc.model, filename: loc.filename });
  if (truncated.length > MAX_HISTORY_ENTRIES) {
    truncated.splice(0, truncated.length - MAX_HISTORY_ENTRIES);
  }
  return {
    entries: truncated,
    index: truncated.length - 1,
  };
}

export function canNavigateBack(state: NavigationHistoryState): boolean {
  return state.index > 0;
}

export function canNavigateForward(state: NavigationHistoryState): boolean {
  return state.index >= 0 && state.index < state.entries.length - 1;
}

export function stepHistoryBack(
  state: NavigationHistoryState
): { state: NavigationHistoryState; target: DocumentLocation | null } {
  if (!canNavigateBack(state)) {
    return { state, target: null };
  }
  const nextIndex = state.index - 1;
  return {
    state: { entries: state.entries, index: nextIndex },
    target: state.entries[nextIndex],
  };
}

export function stepHistoryForward(
  state: NavigationHistoryState
): { state: NavigationHistoryState; target: DocumentLocation | null } {
  if (!canNavigateForward(state)) {
    return { state, target: null };
  }
  const nextIndex = state.index + 1;
  return {
    state: { entries: state.entries, index: nextIndex },
    target: state.entries[nextIndex],
  };
}

export function renameDocumentInHistory(
  state: NavigationHistoryState,
  model: string,
  oldFilename: string,
  newFilename: string
): NavigationHistoryState {
  if (oldFilename === newFilename) return state;
  let changed = false;
  const entries = state.entries.map((entry) => {
    if (entry.model === model && entry.filename === oldFilename) {
      changed = true;
      return { model, filename: newFilename };
    }
    return entry;
  });
  return changed ? { entries, index: state.index } : state;
}

export function renameTableInHistory(
  state: NavigationHistoryState,
  oldModel: string,
  newModel: string
): NavigationHistoryState {
  if (oldModel === newModel) return state;
  let changed = false;
  const entries = state.entries.map((entry) => {
    if (entry.model === oldModel) {
      changed = true;
      return { model: newModel, filename: entry.filename };
    }
    return entry;
  });
  return changed ? { entries, index: state.index } : state;
}

export function pruneHistory(
  state: NavigationHistoryState,
  validKeys: Set<string>
): NavigationHistoryState {
  if (state.entries.length === 0) return state;
  const nextEntries: DocumentLocation[] = [];
  let nextIndex = -1;

  for (let i = 0; i < state.entries.length; i++) {
    const entry = state.entries[i];
    if (!validKeys.has(`${entry.model}::${entry.filename}`)) {
      continue;
    }
    const prev = nextEntries[nextEntries.length - 1];
    if (locationsEqual(prev, entry)) {
      if (i <= state.index) {
        nextIndex = nextEntries.length - 1;
      }
      continue;
    }
    nextEntries.push(entry);
    if (i <= state.index) {
      nextIndex = nextEntries.length - 1;
    }
  }

  if (nextEntries.length > 0 && nextIndex < 0) {
    nextIndex = 0;
  }

  return { entries: nextEntries, index: nextIndex };
}

import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";

// Mock mermaid so SVG rendering works deterministically in jsdom
vi.mock("mermaid", () => ({
  default: {
    initialize: vi.fn(),
    render: vi.fn(async (id: string, code: string) => ({
      svg: `<svg id="${id}" data-testid="mermaid-svg"><text>${code}</text></svg>`,
    })),
  },
}));

// Default window.confirm to true unless overridden in a test
Object.defineProperty(window, "confirm", {
  writable: true,
  value: vi.fn(() => true),
});

// Mock clipboard API
Object.defineProperty(navigator, "clipboard", {
  writable: true,
  value: {
    writeText: vi.fn(async () => {}),
  },
});


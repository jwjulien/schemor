import { createEffect, onMount } from "solid-js";
import { marked } from "marked";
import mermaid from "mermaid";
import { api } from "../api";

interface MarkdownRendererProps {
  markdown: string;
  projectRoot: string;
  model: string;
  class?: string;
}

let mermaidInitialized = false;
let mermaidCounter = 0;

export function MarkdownRenderer(props: MarkdownRendererProps) {
  let containerRef: HTMLDivElement | undefined;

  onMount(() => {
    if (!mermaidInitialized) {
      mermaid.initialize({
        startOnLoad: false,
        theme: "dark",
        securityLevel: "loose",
        fontFamily: "ui-sans-serif, system-ui, sans-serif",
      });
      mermaidInitialized = true;
    }
  });

  createEffect(() => {
    const md = props.markdown || "";
    const root = props.projectRoot;
    const model = props.model;
    if (!containerRef) return;

    const renderer = new marked.Renderer();

    // Render fenced `mermaid` code blocks into placeholder containers that mermaid.render populates
    renderer.code = ({ text, lang }) => {
      const language = (lang || "").trim().toLowerCase();
      if (language === "mermaid") {
        const escaped = text
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");
        return `<div class="mermaid-diagram my-4 flex justify-center rounded-lg border border-slate-800 bg-slate-900/80 p-4 overflow-x-auto" data-mermaid="${encodeURIComponent(
          text
        )}"><pre class="text-xs text-slate-400">${escaped}</pre></div>`;
      }
      const escapedCode = text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      return `<pre><code class="language-${language}">${escapedCode}</code></pre>`;
    };

    // Resolve relative image paths (`images/...`) to `/<model>/images/...`
    renderer.image = ({ href, title, text }) => {
      const resolvedSrc = api.resolveModelAssetUrl(root, model, href || "");
      const titleAttr = title ? ` title="${title}"` : "";
      return `<img src="${resolvedSrc}" alt="${text || ""}"${titleAttr} loading="lazy" />`;
    };

    // Support GitHub-style alerts `> [!NOTE]`, `> [!IMPORTANT]`, `> [!WARNING]`, `> [!TIP]`, `> [!CAUTION]`
    const rawHtml = marked.parse(md, {
      gfm: true,
      breaks: false,
      renderer,
    }) as string;

    const enhancedHtml = rawHtml.replace(
      /<blockquote>\s*<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/gi,
      (_, kind: string) => {
        const upper = kind.toUpperCase();
        const badgeClass =
          upper === "WARNING" || upper === "CAUTION"
            ? "text-amber-300 border-amber-500/50 bg-amber-950/30"
            : upper === "IMPORTANT"
            ? "text-indigo-300 border-indigo-500/50 bg-indigo-950/30"
            : "text-sky-300 border-sky-500/50 bg-sky-950/30";
        return `<blockquote class="border-l-4 ${badgeClass}"><p><strong class="uppercase tracking-wider text-xs block mb-1">${upper}</strong>`;
      }
    );

    containerRef.innerHTML = enhancedHtml;

    // Render any Mermaid diagrams asynchronously
    const diagramNodes = containerRef.querySelectorAll<HTMLElement>(
      ".mermaid-diagram[data-mermaid]"
    );
    diagramNodes.forEach(async (node) => {
      const rawCode = decodeURIComponent(
        node.getAttribute("data-mermaid") || ""
      );
      if (!rawCode.trim()) return;
      try {
        mermaidCounter += 1;
        const id = `schemor-mermaid-${Date.now()}-${mermaidCounter}`;
        const { svg } = await mermaid.render(id, rawCode);
        node.innerHTML = svg;
      } catch (err) {
        node.innerHTML = `<div class="w-full text-left text-xs text-rose-300 bg-rose-950/40 border border-rose-800/60 rounded p-3"><div class="font-semibold mb-1">Mermaid Syntax Error</div><pre class="whitespace-pre-wrap text-rose-200/80">${rawCode}</pre></div>`;
      }
    });
  });

  return (
    <div
      ref={containerRef}
      class={`schemor-prose ${props.class || ""}`}
    />
  );
}


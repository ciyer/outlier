import { useEffect, useRef } from "react";
import { Col, Row } from "reactstrap";
import ReactMarkdown from "react-markdown";
import vegaEmbed from "vega-embed";

import LoadingSpinner from "../LoadingSpinner";

import { useGetArticleNotebookQuery } from "./article.api";
import type { NotebookCell } from "./article.types";

import "./Article.css";

type ArticleNotebookCellProps = {
  cell: NotebookCell;
};
function ArticleNotebookCell({ cell }: ArticleNotebookCellProps) {
  if (cell.cell_type === "markdown") return <MarkdownCell cell={cell} />;
  if (cell.cell_type === "code" && cell.outputs.length > 0)
    return cell.outputs.map((o, i) => <CodeOutputCell output={o} key={i} />);
  return null;
}

type CodeOutputCellProps = {
  output: NotebookCell["outputs"][number];
};
function CodeOutputCell({ output }: CodeOutputCellProps) {
  if (output?.data == null) return null;
  const vegaLiteKey = Object.keys(output.data).find((k) =>
    /^application\/vnd\.vegalite\.v\d+\+json$/.test(k),
  );
  if (vegaLiteKey != null)
    return <VegaOutputCell spec={output.data[vegaLiteKey] as object} />;
  if (output.data["text/html"] != null) {
    const altairSpec = extractAltairHtmlSpec(
      output.data["text/html"] as string[] | string,
    );
    if (altairSpec != null) return <VegaOutputCell spec={altairSpec} />;
    return <HtmlOutputCell data={output.data["text/html"] as string[]} />;
  }
  if (output.data["text/markdown"] != null)
    return <HtmlOutputCell data={output.data["text/markdown"] as string[]} />;
  return null;
}

/**
 * Altair's default "html" renderer emits a <script> that calls vegaEmbed with
 * the spec inline. Scripts inserted via innerHTML never execute, so pull the
 * spec out and render it ourselves.
 */
function extractAltairHtmlSpec(data: string[] | string): object | null {
  const html = Array.isArray(data) ? data.join("") : data;
  if (!html.includes('id="altair-viz-')) return null;
  const marker = "})(";
  const start = html.lastIndexOf(marker);
  if (start < 0) return null;
  const tail = html.slice(start + marker.length);
  // The call is `})(<spec>, <embedOpt>);` -- find where the spec object ends
  // by tracking brace depth, ignoring braces inside JSON strings.
  let depth = 0;
  let inString = false;
  for (let i = 0; i < tail.length; i++) {
    const ch = tail[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(tail.slice(0, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function VegaOutputCell({ spec }: { spec: object }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current == null) return;
    // Ensure spec is extensible
    const mutableSpec = structuredClone(spec);
    const opts = {
      defaultStyle: false,
      actions: {
        export: false,
        source: false,
        compiled: false,
        editor: false,
      },
    };
    // Should be more careful about the async code in an effect, but for now...
    vegaEmbed(ref.current, mutableSpec, opts).catch((err) => {
      // eslint-disable-next-line no-console
      console.error("Error rendering Vega spec:", err);
    });
  }, [spec]);

  return <div ref={ref} />;
}

function HtmlOutputCell({ data }: { data: string[] }) {
  // Join the HTML strings into a single string
  const htmlContent = Array.isArray(data) ? data.join("") : data;
  // Use dangerouslySetInnerHTML to render the HTML content
  return <div dangerouslySetInnerHTML={{ __html: htmlContent }} />;
}

type MarkdownCellProps = {
  cell: NotebookCell;
};
function MarkdownCell({ cell }: MarkdownCellProps) {
  return (
    <Row>
      <Col md={10} lg={8}>
        <ReactMarkdown children={cell.source.join("")} />
      </Col>
    </Row>
  );
}

type ArticleNotebookProps = {
  path: string;
};

export default function ArticleNotebook({ path }: ArticleNotebookProps) {
  const { data: notebook, isLoading } = useGetArticleNotebookQuery({ path });
  if (isLoading) return <LoadingSpinner />;
  if (notebook == null)
    return (
      <Row>
        <Col>Notebook not found</Col>
      </Row>
    );
  return notebook.cells.map((c, i) => <ArticleNotebookCell cell={c} key={i} />);
}

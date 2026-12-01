import "katex/dist/katex.min.css"
import "highlight.js/styles/github-dark-dimmed.css"
import ReactMarkdown from "react-markdown"
import rehypeHighlight from "rehype-highlight"
import rehypeKatex from "rehype-katex"
import remarkGfm from "remark-gfm"
import remarkMath from "remark-math"

export function MarkdownView({ body }: { body: string }) {
  return (
    <div className="markdown-body">
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex, rehypeHighlight]}>
        {body || "_Nothing written yet._"}
      </ReactMarkdown>
    </div>
  )
}

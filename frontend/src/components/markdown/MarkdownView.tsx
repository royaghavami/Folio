import "katex/dist/katex.min.css"
import ReactMarkdown from "react-markdown"
import rehypeHighlight from "rehype-highlight"
import rehypeKatex from "rehype-katex"
import remarkGfm from "remark-gfm"
import remarkMath from "remark-math"

export function MarkdownView({ body }: { body: string }) {
  return (
    <div className="markdown-body">
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex, rehypeHighlight]} components={{ img: ({ node: _node, ...props }) => <img {...props} className="my-4 h-auto max-w-full rounded-lg" loading="lazy" /> }}>
        {body || "_Nothing written yet._"}
      </ReactMarkdown>
    </div>
  )
}

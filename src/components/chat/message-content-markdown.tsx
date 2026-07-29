import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"

interface MessageContentMarkdownProps {
  content: string
}

export function MessageContentMarkdown({ content }: MessageContentMarkdownProps) {
  return (
    <div
      className="text-sm leading-relaxed
        [&>*:first-child]:mt-0 [&>*:last-child]:mb-0
        [&_p]:my-2
        [&_h1]:mt-4 [&_h1]:mb-2 [&_h1]:text-xl [&_h1]:font-bold [&_h1]:border-b [&_h1]:pb-2
        [&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:border-b [&_h2]:pb-2
        [&_h3]:mt-3 [&_h3]:mb-1.5 [&_h3]:text-base [&_h3]:font-semibold
        [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5
        [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5
        [&_li]:my-0.5
        [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[0.85em]
        [&_strong]:font-semibold"
    >
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
    </div>
  )
}

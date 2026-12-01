import { memo } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

const remarkPlugins = [remarkGfm]
const components: Components = {
  a: ({ href, title, children }) => href
    ? <a href={href} title={title} target="_blank" rel="noopener noreferrer">{children}</a>
    : <span>{children}</span>,
  img: ({ alt }) => alt ? <span>{alt}</span> : null,
  table: ({ children }) => <div className="agent-markdown-table"><table>{children}</table></div>,
}

const AgentMarkdown = memo(function AgentMarkdown({ text }: { text: string }) {
  return (
    <div className="agent-markdown">
      <Markdown remarkPlugins={remarkPlugins} components={components} skipHtml>{text}</Markdown>
    </div>
  )
})

export default AgentMarkdown

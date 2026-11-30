import type { Components } from 'react-markdown';

// Estilos de Markdown compartidos por MessageBubble y StreamingMessageBubble.
// `node` se extrae para que react-markdown no lo pase como atributo al DOM.
export const markdownComponents: Components = {
  p: ({ node: _node, ...props }) => <p className="mb-3 last:mb-0" {...props} />,
  em: ({ node: _node, ...props }) => <em className="text-bronze/90 italic" {...props} />,
  strong: ({ node: _node, ...props }) => <strong className="font-bold text-bronze-light" {...props} />,
  ul: ({ node: _node, ...props }) => <ul className="list-disc pl-5 mb-3" {...props} />,
  ol: ({ node: _node, ...props }) => <ol className="list-decimal pl-5 mb-3" {...props} />,
  li: ({ node: _node, ...props }) => <li className="mb-1" {...props} />,
  a: ({ node: _node, ...props }) => <a className="text-bronze underline hover:text-bronze-light" {...props} />,
  // react-markdown v10 ya no pasa `inline`: el bloque se estiliza en <pre> y el
  // código en línea en <code>. Dentro de un <pre> se anula el fondo y el padding del <code>.
  pre: ({ node: _node, ...props }) => (
    <pre className="bg-white/5 p-3 rounded my-3 overflow-x-auto [&>code]:bg-transparent [&>code]:p-0" {...props} />
  ),
  code: ({ node: _node, ...props }) => (
    <code className="bg-white/5 rounded px-1.5 py-0.5 font-mono text-sm" {...props} />
  ),
};

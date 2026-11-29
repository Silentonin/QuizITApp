import type { ReactNode } from 'react';

interface MathTextProps {
  text: string;
  className?: string;
}

function renderSuperscriptsAndSubscripts(segment: string, keyPrefix: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  // Matches ^{...}, ^x, _{...}, _x safely without dangerouslySetInnerHTML
  const regex = /(\^\{[^}]+\}|\^[a-zA-Z0-9+\-*/()]+|_\{[^}]+\}|_[a-zA-Z0-9]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(segment)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(segment.slice(lastIndex, match.index));
    }
    const raw = match[0];
    const isSup = raw.startsWith('^');
    const inner = raw.slice(1).replace(/^\{|\}$/g, '');
    if (isSup) {
      tokens.push(
        <sup key={`${keyPrefix}-sup-${idx++}`} className="text-[0.74em] leading-none font-mono">
          {inner}
        </sup>
      );
    } else {
      tokens.push(
        <sub key={`${keyPrefix}-sub-${idx++}`} className="text-[0.74em] leading-none font-mono">
          {inner}
        </sub>
      );
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < segment.length) {
    tokens.push(segment.slice(lastIndex));
  }

  return tokens;
}

function normalizeLatexTokens(raw: string): string {
  return raw
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
    .replace(/\\sqrt\{([^{}]+)\}/g, '√($1)')
    .replace(/\\cdot/g, '·')
    .replace(/\\times/g, '×')
    .replace(/\\le/g, '≤')
    .replace(/\\ge/g, '≥')
    .replace(/\\ne/g, '≠')
    .replace(/\\approx/g, '≈')
    .replace(/\\infty/g, '∞')
    .replace(/\\int/g, '∫')
    .replace(/\\sum/g, '∑')
    .replace(/\\partial/g, '∂')
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\theta/g, 'θ')
    .replace(/\\pi/g, 'π')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\eta/g, 'η')
    .replace(/\\pm/g, '±')
    .replace(/\\to/g, '→')
    .replace(/\\Rightarrow/g, '⇒');
}

export function MathText({ text, className = '' }: MathTextProps) {
  if (!text) return null;

  const cleaned = normalizeLatexTokens(text);
  // Split inline $...$ blocks if present
  const parts = cleaned.split(/(\$\$[^$]+\$\$|\$[^$]+\$)/g);

  return (
    <span className={className}>
      {parts.map((part, index) => {
        if ((part.startsWith('$$') && part.endsWith('$$')) || (part.startsWith('$') && part.endsWith('$'))) {
          const inner = part.replace(/^\$\$?|\$\$?$/g, '').trim();
          return (
            <span
              key={`math-${index}`}
              className="font-mono text-[0.94em] text-[#0F172A] bg-[#F1F5F9] px-1.5 py-0.5 rounded mx-0.5 inline-block"
            >
              {renderSuperscriptsAndSubscripts(inner, `m-${index}`)}
            </span>
          );
        }
        return (
          <span key={`txt-${index}`}>
            {renderSuperscriptsAndSubscripts(part, `t-${index}`)}
          </span>
        );
      })}
    </span>
  );
}

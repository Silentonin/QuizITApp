export type AppView = 'studio' | 'quiz' | 'summary' | 'schema';

interface TopNavProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  hasQuiz: boolean;
  quizCompleted: boolean;
  onResetSession: () => void;
}

export function TopNav({
  activeView,
  onSelectView,
  hasQuiz,
  quizCompleted,
  onResetSession,
}: TopNavProps) {
  const navItems: Array<{ id: AppView; label: string; enabled: boolean }> = [
    { id: 'studio', label: 'Study Studio', enabled: true },
    { id: 'quiz', label: 'Active Quiz', enabled: hasQuiz },
    { id: 'summary', label: 'Results', enabled: hasQuiz && quizCompleted },
    { id: 'schema', label: 'JSON & Audit', enabled: hasQuiz },
  ];

  return (
    <header className="sticky top-0 z-30 bg-[#FFFFFF]/95 backdrop-blur-sm border-b border-[#E2E8F0]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectView('studio')}
          className="text-xl font-bold tracking-tight text-[#0F172A] font-display whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0284C7]"
        >
          QuizIT
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={!item.enabled}
                onClick={() => item.enabled && onSelectView(item.id)}
                className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0284C7] ${
                  isActive
                    ? 'text-[#0F172A] border-[#0284C7]'
                    : item.enabled
                    ? 'text-[#475569] border-transparent hover:text-[#0F172A] hover:border-[#CBD5E1] cursor-pointer'
                    : 'text-[#94A3B8] border-transparent cursor-not-allowed'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onResetSession}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0284C7]"
          >
            New Session
          </button>
        </div>
      </div>

      {/* Responsive secondary nav row for small mobile screens */}
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center gap-4 px-4 py-2 border-t border-[#F1F5F9] overflow-x-auto"
      >
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={!item.enabled}
              onClick={() => item.enabled && onSelectView(item.id)}
              className={`py-1 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 ${
                isActive
                  ? 'text-[#0F172A] border-[#0284C7]'
                  : item.enabled
                  ? 'text-[#475569] border-transparent'
                  : 'text-[#94A3B8] border-transparent'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}

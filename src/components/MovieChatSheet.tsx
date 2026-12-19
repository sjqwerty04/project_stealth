import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { X, Send, Sparkles } from 'lucide-react';
import SelectsChaseLoader from './ui/SelectsChaseLoader';
import StarterPrompts from './StarterPrompts';
import { useMovieChat, type ChatMovie } from '../hooks/useMovieChat';
import { parseChatMarkdown } from '../lib/chatMarkdown';
import type { MovieSnippet } from '../hooks/useMovieInsights';

type MovieChatSheetProps = {
  open: boolean;
  onClose: () => void;
  movie: ChatMovie;
  snippets: MovieSnippet[];
  taste?: string;
  // A question to auto-send when the sheet opens (from a starter prompt).
  seedQuestion?: string | null;
  onSeedConsumed?: () => void;
  suggestedQuestions?: string[];
};

const tmdbImg = (path: string | null) => (path ? `https://image.tmdb.org/t/p/w185${path}` : null);

function ChatText({ text }: { text: string }) {
  return (
    <>
      {parseChatMarkdown(text).map((part, i) => {
        if (part.t === 'bold') return <strong key={i}>{part.v}</strong>;
        if (part.t === 'italic') return <em key={i}>{part.v}</em>;
        if (part.t === 'code') {
          return (
            <code key={i} className="rounded bg-black/30 px-1 py-0.5 font-spec text-[11px]">
              {part.v}
            </code>
          );
        }
        return <span key={i}>{part.v}</span>;
      })}
    </>
  );
}

function keyboardInset(): number {
  const vv = window.visualViewport;
  if (!vv) return 0;
  const inset = window.innerHeight - vv.height - vv.offsetTop;
  // Ignore sub-pixel chrome; only lift for a real software keyboard.
  return inset > 80 ? inset : 0;
}

// Movie-scoped chat that slides up from the bottom. Generic over `movie` so it can
// be mounted on any screen. Portaled to document.body so the phone tab bar (z-index
// 50, later in AppShell) cannot paint over the composer.
export default function MovieChatSheet({
  open,
  onClose,
  movie,
  snippets,
  taste,
  seedQuestion,
  onSeedConsumed,
  suggestedQuestions = [],
}: MovieChatSheetProps) {
  const navigate = useNavigate();
  const { messages, isThinking, send } = useMovieChat(movie, snippets, taste);
  const [input, setInput] = useState('');
  const [kbInset, setKbInset] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const seededRef = useRef<string | null>(null);
  const skipFocusRef = useRef(false);

  // Auto-send a starter-prompt question when opened with one.
  useEffect(() => {
    if (!open) {
      seededRef.current = null;
      skipFocusRef.current = false;
      return;
    }
    if (!seedQuestion || seededRef.current === seedQuestion) return;
    seededRef.current = seedQuestion;
    skipFocusRef.current = true;
    send(seedQuestion);
    onSeedConsumed?.();
    // send/onSeedConsumed identities change as the transcript updates; seed is consumed once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, seedQuestion]);

  // Keep the transcript pinned to the latest message.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, isThinking]);

  // Sit above the software keyboard on iOS (visualViewport shrinks; layout viewport does not).
  useEffect(() => {
    if (!open) {
      setKbInset(0);
      return;
    }
    const sync = () => setKbInset(keyboardInset());
    const vv = window.visualViewport;
    vv?.addEventListener('resize', sync);
    vv?.addEventListener('scroll', sync);
    window.addEventListener('resize', sync);
    sync();
    return () => {
      vv?.removeEventListener('resize', sync);
      vv?.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  useEffect(() => {
    if (!open || skipFocusRef.current) return;
    inputRef.current?.focus({ preventScroll: true });
  }, [open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    send(input);
    setInput('');
  };

  const asked = new Set(messages.filter((m) => m.role === 'user').map((m) => m.content));
  const unusedQuestions = suggestedQuestions.filter((q) => !asked.has(q));
  const showStarters = unusedQuestions.length > 0 && !isThinking;

  const layer = (
    <>
      <div
        className={`movie-chat-overlay bg-black/60 backdrop-blur-sm transition-opacity duration-300 ${
          open ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onClose}
        aria-hidden={!open}
      />

      <div
        className={`movie-chat-sheet ${open ? 'is-open' : 'is-closed'}`}
        style={{ '--movie-chat-kb': `${kbInset}px` } as React.CSSProperties}
        role="dialog"
        aria-modal={open}
        aria-labelledby="movie-chat-title"
        aria-hidden={!open}
        data-testid="movie-chat-sheet"
        data-open={open ? 'true' : 'false'}
      >
        <div className="movie-chat-header">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles size={16} className="shrink-0 text-purple-400" />
            <span id="movie-chat-title" className="truncate font-semibold">
              Ask about {movie.title}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 rounded-full p-2 transition-colors hover:bg-gray-800"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div ref={scrollRef} className="movie-chat-transcript">
          {messages.length === 0 && !isThinking && (
            <p className="py-8 text-center text-sm text-gray-500">
              Ask anything about <span className="text-gray-300">{movie.title}</span> — plot, trivia, theories, or
              &quot;show me more like this but…&quot;
            </p>
          )}

          {messages.map((m, i) => (
            <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
              <div className={m.role === 'user' ? 'max-w-[85%]' : 'w-full max-w-[90%]'}>
                <div
                  className={`whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'rounded-br-md bg-purple-600 text-white'
                      : 'rounded-bl-md bg-gray-800 text-gray-100'
                  }`}
                  data-testid={m.role === 'assistant' ? 'movie-chat-reply' : 'movie-chat-user'}
                >
                  <ChatText text={m.content} />
                </div>

                {m.recommendations && m.recommendations.length > 0 && (
                  <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto pb-1">
                    {m.recommendations.map((rec) => (
                      <button
                        type="button"
                        key={rec.id}
                        onClick={() => {
                          onClose();
                          navigate(`/movie/${rec.id}?type=movie`);
                        }}
                        className="group w-24 shrink-0 text-left"
                      >
                        <div className="aspect-[2/3] overflow-hidden rounded-lg bg-gray-800 ring-purple-500 transition-all group-hover:ring-2">
                          {tmdbImg(rec.posterPath) ? (
                            <img src={tmdbImg(rec.posterPath)!} alt={rec.title} className="h-full w-full object-cover" />
                          ) : (
                            <div className="h-full w-full" />
                          )}
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs leading-tight text-gray-200">{rec.title}</p>
                        {rec.year && <p className="text-[10px] text-gray-500">{rec.year}</p>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

          {isThinking && (
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-bl-md bg-gray-800 px-4 py-2.5 text-gray-400">
                <SelectsChaseLoader size="xs" />
              </div>
            </div>
          )}
        </div>

        <div className="movie-chat-footer">
          {showStarters && (
            <div data-testid="movie-chat-starters">
              <StarterPrompts questions={unusedQuestions} onAsk={send} visible embedded />
            </div>
          )}
          <form onSubmit={handleSubmit} className="movie-chat-composer" data-testid="movie-chat-composer">
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask about ${movie.title}…`}
              aria-label={`Ask about ${movie.title}`}
              data-testid="movie-chat-input"
              className="min-h-11 flex-1 rounded-full border border-gray-700 bg-gray-800 px-4 py-2.5 text-sm text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || isThinking}
              aria-label="Send"
              data-testid="movie-chat-send"
              className="min-h-11 min-w-11 rounded-full bg-purple-600 p-2.5 text-white transition-colors hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send size={18} />
            </button>
          </form>
        </div>
      </div>
    </>
  );

  if (typeof document === 'undefined') return layer;
  return createPortal(layer, document.body);
}

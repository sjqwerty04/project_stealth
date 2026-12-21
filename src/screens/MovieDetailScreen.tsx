import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { ArrowLeft, ChevronDown, ChevronUp, Orbit, X, Check, Plus, Volume2, VolumeX, Sparkles } from 'lucide-react';
import YouTubeCover from '../components/YouTubeCover';
import FilmLogo from '../components/FilmLogo';
import SelectsChaseLoader from '../components/ui/SelectsChaseLoader';
import { useMovieDetails } from '../hooks/useMovieDetails';
import { useWatchlist } from '../hooks/useWatchlist';
import { useCalendarLogs } from '../hooks/useCalendarLogs';
import { useExploration } from '../contexts/ExplorationContext';
import MovieActions from '../components/MovieActions';
import SimilarFilms from '../components/SimilarFilms';
import PatternAssistant from '../components/PatternAssistant';
import SelectScore from '../components/SelectScore';
import WhereToWatch from '../components/WhereToWatch';
import TechBadges from '../components/TechBadges';
import StarterPrompts from '../components/StarterPrompts';
import MovieChatSheet from '../components/MovieChatSheet';
import { useMovieInsights } from '../hooks/useMovieInsights';
import { useMovieKnownFor } from '../hooks/useMovieKnownFor';
import { recordTasteEvent, useTaste } from '../lib/taste';
import { useAuth } from '../hooks/useAuth';
import VerdictPicker, { VerdictBadge } from '../components/VerdictPicker';
import { setVerdict as setLedgerVerdict, useLibraryFilm, type Verdict } from '../lib/library';
import { localDayKey } from '../lib/stripDays';
import { CraftGraphView } from '../components/CraftWheel';
import { useProfileFilms } from '../hooks/useProfileFilms';

const buildImageUrl = (path: string | null, size: 'w200' | 'w500' | 'w780' | 'original' = 'w500') => {
  if (!path) return null;
  return `https://image.tmdb.org/t/p/${size}${path}`;
};

export default function MovieDetailScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preSelectedDate = searchParams.get('date');
  const mediaType = (searchParams.get('type') as 'movie' | 'tv') || 'movie';
  const fromOrbit = searchParams.get('from') === 'orbit';
  
  const { user } = useAuth();
  const profileFilms = useProfileFilms();
  const { details, isLoading, error, fetchDetails } = useMovieDetails();
  const { isInWatchlist, removeFromWatchlist, getWatchlistItem } = useWatchlist();
  const { addEvent } = useCalendarLogs();
  const {
    clickedMovies,
    addMovie,
    patternInsight,
    isAnalyzing,
    showMoreMovies,
    showMoreResults,
    isLoadingMore,
    saveVibe,
    isSavingVibe,
    vibeSaved,
    dismissPattern,
  } = useExploration();
  
  const [showFullSynopsis, setShowFullSynopsis] = useState(false);
  const [isAddingToCalendar, setIsAddingToCalendar] = useState(false);
  const [isMarkingSeen, setIsMarkingSeen] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [selectedDate, setSelectedDate] = useState(preSelectedDate || localDayKey(new Date()));
  const [showRatingPicker, setShowRatingPicker] = useState(false);
  const [ratingDismissed, setRatingDismissed] = useState(false);
  const [selectedRating, setSelectedRating] = useState<Verdict | null>(null);
  // Key the ledger on the route id, not details.id, so the status survives the offline fallback catalogue.
  const { film: libraryFilm } = useLibraryFilm(id ? Number(id) : details?.id);
  const [showSuccessState, setShowSuccessState] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // Reddit-grounded starter questions + known-for + letterboxd.
  const { snapshot } = useTaste();
  const location = useLocation();
  const stateWhy =
    location.state && typeof location.state === 'object' && typeof (location.state as { whyMatch?: unknown }).whyMatch === 'string'
      ? (location.state as { whyMatch: string }).whyMatch
      : '';
  const { insights } = useMovieInsights(details?.title, details?.year, details?.genres);
  const { knownFor } = useMovieKnownFor(details?.title, details?.year, snapshot.generated.compactForChat);
  const [chatOpen, setChatOpen] = useState(false);
  const [seedQuestion, setSeedQuestion] = useState<string | null>(null);
  const [showChips, setShowChips] = useState(true);
  const lastScrollY = useRef(0);

  // Floating chips hide on scroll-down, reveal on scroll-up.
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      if (y < 80) setShowChips(true);
      else if (y > lastScrollY.current + 6) setShowChips(false);
      else if (y < lastScrollY.current - 6) setShowChips(true);
      lastScrollY.current = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleAsk = useCallback((question: string) => {
    setSeedQuestion(question);
    setChatOpen(true);
  }, []);

  // Check if selected date is past or today
  const isPastDate = useCallback((dateStr: string) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const selected = new Date(dateStr + 'T00:00:00');
    return selected <= today;
  }, []);

  useEffect(() => {
    if (id) {
      fetchDetails(parseInt(id), mediaType);
    }
  }, [id, mediaType, fetchDetails]);

  // Ask for a verdict once when the strip already chose a past day. Cancel stays cancelled.
  useEffect(() => {
    if (!preSelectedDate || !isPastDate(preSelectedDate) || showSuccessState || ratingDismissed) return;
    const timer = setTimeout(() => {
      setShowRatingPicker(true);
    }, 100);
    return () => clearTimeout(timer);
  }, [preSelectedDate, isPastDate, showSuccessState, ratingDismissed]);

  // Log movie view for activity tracking
  useEffect(() => {
    if (details && user?.uid) {
      void recordTasteEvent(
        user.uid,
        { type: 'movie_viewed', movieId: details.id, title: details.title },
        { email: user.email }
      );
    }
  }, [details?.id, user?.uid, user?.email]);

  // Track this movie view for pattern detection
  useEffect(() => {
    if (details) {
      addMovie({
        id: details.id,
        title: details.title,
        year: details.year,
        posterPath: details.posterPath,
        backdropPath: details.backdropPath,
        genres: details.genres,
        mediaType: details.mediaType,
      });
    }
  }, [details, addMovie]);

  const handleBack = () => {
    navigate(-1);
  };

  const toggleMute = () => {
    const iframe = iframeRef.current;
    if (iframe?.contentWindow) {
      const command = isMuted ? 'unMute' : 'mute';
      iframe.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: command }),
        '*'
      );
    }
    setIsMuted(!isMuted);
  };

  const showPatternAssistant = clickedMovies.length >= 3 && patternInsight;

  const handleAddToCalendar = useCallback(async () => {
    if (!details || !user) return;
    
    // Step 1: If no date selected yet (no preSelectedDate), show date picker
    if (!preSelectedDate && !showDatePicker && !showRatingPicker) {
      setShowDatePicker(true);
      return;
    }

    // Step 2: If date is in the past and no rating selected yet, show rating picker
    if (isPastDate(selectedDate) && !selectedRating) {
      if (!showRatingPicker) {
        setShowDatePicker(false);
        setShowRatingPicker(true);
      }
      return; // Don't proceed without rating for past dates
    }

    setIsAddingToCalendar(true);
    try {
      // Force the saved timestamp to land in the middle of the selected day
      // so timezone conversions don't shift it to the previous date.
      const normalizedDate = new Date(`${selectedDate}T12:00:00`);
      const safeDate = Number.isNaN(normalizedDate.getTime())
        ? new Date()
        : normalizedDate;

      const isPast = isPastDate(selectedDate);

      // The calendar hook mirrors watched nights into the film ledger.
      await addEvent({
        movieId: details.id,
        title: details.title,
        poster: buildImageUrl(details.posterPath) || '',
        date: safeDate.toISOString(),
        inviteFriend: false,
        verdict: isPast ? selectedRating : null,
        status: isPast ? 'watched' : 'planned',
        backdrop: buildImageUrl(details.backdropPath, 'w780') || undefined,
        mediaType: details.mediaType,
        year: details.year,
        runtimeLabel: details.runtime || 'Feature',
        rewatch: isPast && (libraryFilm?.watchCount ?? 0) > 0,
      });
      
      // Auto-remove from watchlist when logging as watched
      if (isPast) {
        const watchlistItem = getWatchlistItem(details.id);
        if (watchlistItem) {
          await removeFromWatchlist(watchlistItem.id);
        }
      }

      setShowDatePicker(false);
      setShowRatingPicker(false);
      
      // Show success state for past dates, navigate directly for future dates
      if (isPast) {
        setShowSuccessState(true);
      } else {
        navigate(`/app?date=${selectedDate}`);
      }
    } catch (err) {
      console.error('Failed to add to calendar:', err);
    } finally {
      setIsAddingToCalendar(false);
    }
  }, [details, user, preSelectedDate, showDatePicker, showRatingPicker, selectedDate, selectedRating, isPastDate, addEvent, navigate, getWatchlistItem, removeFromWatchlist, libraryFilm?.watchCount]);


  const handleVerdict = useCallback(async (verdict: Verdict) => {
    if (!details || !user) return;

    setIsMarkingSeen(true);
    try {
      const film = {
        movieId: details.id,
        title: details.title,
        year: details.year,
        poster: buildImageUrl(details.posterPath) || '',
        backdrop: buildImageUrl(details.backdropPath, 'w780') || undefined,
        mediaType: details.mediaType,
      };
      if (!libraryFilm?.watched) {
        const day = localDayKey(new Date());
        const noon = new Date(`${day}T12:00:00`);
        await addEvent({
          movieId: film.movieId,
          title: film.title,
          poster: film.poster,
          date: noon.toISOString(),
          inviteFriend: false,
          verdict,
          status: 'watched',
          backdrop: film.backdrop,
          mediaType: film.mediaType,
          year: film.year,
          runtimeLabel: details.runtime || 'Feature',
          rewatch: false,
        });
      } else {
        await setLedgerVerdict(user.uid, film, verdict, 'discovery');
        await recordTasteEvent(
          user.uid,
          { type: 'verdict', movieId: details.id, title: details.title, year: details.year, verdict, source: 'detail' },
          { email: user.email },
        );
      }

      const watchlistItem = getWatchlistItem(details.id);
      if (watchlistItem) {
        await removeFromWatchlist(watchlistItem.id);
      }
    } catch (err) {
      console.error('Failed to save verdict:', err);
    } finally {
      setIsMarkingSeen(false);
    }
  }, [details, user, getWatchlistItem, removeFromWatchlist, libraryFilm?.watched, addEvent]);

  const handleSimilarMovieClick = (movieId: number) => {
    navigate(`/movie/${movieId}?type=movie`);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-base flex items-center justify-center">
        <SelectsChaseLoader size="lg" />
      </div>
    );
  }

  if (error || !details) {
    return (
      <div className="min-h-screen bg-base flex flex-col items-center justify-center text-fg p-4">
        <p className="text-fg-2 mb-4">{error || 'Movie not found'}</p>
        <button type="button" onClick={handleBack} className="min-h-11 text-fg underline">
          Go back
        </button>
      </div>
    );
  }

  const backdropUrl = buildImageUrl(details.backdropPath, 'original');

  const metaBits = [
    details.year,
    details.runtime,
    details.techSpecs?.certification,
    details.genres.slice(0, 2).join(' / '),
  ].filter(Boolean);

  return (
    <div className="min-h-screen bg-base text-fg">

      <div className="relative flex h-[48vh] min-h-[340px] items-end overflow-hidden">
        {details.heroVideo ? (
          <div className="hero-video-wrap absolute inset-0" style={{ background: '#000' }}>
            <YouTubeCover
              ref={iframeRef}
              videoId={details.heroVideo.key}
              title="Clip"
              poster={backdropUrl}
              holdMs={details.logoPath ? 1100 : 400}
              lockMuted={isMuted}
            />
            {/* Tap overlay — intercepts all taps so YouTube UI never fires.
                On tap: go fullscreen + unmute so audio plays. */}
            <div
              className="absolute inset-0 z-10 cursor-pointer"
              onClick={() => {
                const wrap = document.querySelector('.hero-video-wrap') as HTMLElement;
                wrap?.requestFullscreen?.().catch(() => {});
                setTimeout(() => {
                  iframeRef.current?.contentWindow?.postMessage(
                    JSON.stringify({ event: 'command', func: 'unMute', args: [] }),
                    '*'
                  );
                  setIsMuted(false);
                }, 200);
              }}
            />
          </div>
        ) : backdropUrl ? (
          <img src={backdropUrl} alt="" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-gray-800 to-gray-900" />
        )}

        {/* Gradient overlay */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-base via-base/40 to-black/20" />

        <button
          onClick={handleBack}
          className="absolute left-4 top-[max(12px,env(safe-area-inset-top))] z-20 flex min-h-11 items-center gap-2 font-spec text-[10px] uppercase tracking-widest text-fg"
          aria-label="Go back"
        >
          <ArrowLeft size={16} />
          Back
          {fromOrbit && <span>Orbit</span>}
        </button>

        {/* DNA */}
        {mediaType === 'movie' && (
          <button
            onClick={() => navigate(`/dna/${details.id}`)}
            className="absolute right-4 top-[max(12px,env(safe-area-inset-top))] z-20 min-h-11 font-spec text-[10px] uppercase tracking-widest text-fg"
            aria-label="Explore DNA"
          >
            <span className="text-base font-extrabold tracking-[-0.12em]">DNA</span>
          </button>
        )}

        {/* Mute toggle — sits above the tap overlay */}
        {details.heroVideo && (
          <button
            onClick={toggleMute}
            className="absolute bottom-4 right-4 z-20 min-h-11 min-w-11 bg-base/50 p-2.5 text-fg"
          >
            {isMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
        )}

        <div className="pointer-events-none relative z-10 w-full px-5 pb-2">
          <p className="font-spec text-[10px] uppercase tracking-[0.14em] text-fg-2">{metaBits.join(' · ')}</p>
          <FilmLogo
            src={details.logoPath ? `https://image.tmdb.org/t/p/original${details.logoPath}` : null}
            className="mt-3 max-h-[92px] w-[88%] object-contain object-left drop-shadow-2xl"
          />
          {!details.logoPath && <h1 className="mt-3 font-display text-[40px] font-extrabold leading-none text-fg">{details.title}</h1>}
          <h1 className="sr-only">{details.title}</h1>
          {details.tagline && <p className="mt-3 text-[18px] leading-snug text-fg">{details.tagline}</p>}
        </div>
      </div>

      <div className="px-5 pb-2 pt-1">
        {mediaType === 'movie' && (
          <SelectScore
            movieId={details.id}
            title={details.title}
            year={details.year}
            imdbId={details.imdbId}
            stars={libraryFilm?.stars}
            snapshot={snapshot}
            clientRatings={details.ratings}
          />
        )}
        {(() => {
          const whyMatch =
            snapshot.generated.lastPicks.find((p) => p.movieId === details.id)?.whyMatch || stateWhy;
          if (!whyMatch) return null;
          return (
            <div className="mt-4 text-left" data-testid="why-you-would-like-this">
              <p className="font-spec text-[10px] uppercase tracking-widest text-fg-3 mb-2">
                Why you would like this
              </p>
              <p className="text-sm text-fg-2 leading-relaxed">{whyMatch}</p>
            </div>
          );
        })()}
      </div>

      {/* ── CONTENT ── */}
      <div className="space-y-4 px-5 pb-44">

        <CraftGraphView
          heading="The DNA"
          label={details.title}
          colour="#FF3B14"
          keptIds={profileFilms.filter((film) => film.kept && film.movieId).map((film) => film.movieId as number)}
          seeds={[{
            id: details.id,
            title: details.title,
            poster: buildImageUrl(details.posterPath, 'w200'),
            mediaType,
          }]}
        />

        {details.techSpecs && <TechBadges techSpecs={details.techSpecs} />}

        {/* Orbit + Ask — side by side */}
        {mediaType === 'movie' && (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              data-testid="orbit-cta"
              onClick={() => navigate(`/orbit/${details.id}`)}
              className="flex items-center justify-center gap-2 min-h-11 py-3 bg-fg text-base font-semibold text-sm"
            >
              <Orbit className="w-4 h-4" />
              <span>Enter Orbit</span>
            </button>
            <button
              type="button"
              data-testid="ask-ai-cta"
              onClick={() => setChatOpen(true)}
              className="flex items-center justify-center gap-2 min-h-11 py-3 bg-base-3 border border-line text-fg font-semibold text-sm"
            >
              <Sparkles className="w-4 h-4 text-fg-2" />
              <span>Ask AI</span>
            </button>
          </div>
        )}
        {mediaType !== 'movie' && (
          <button
            type="button"
            data-testid="ask-ai-cta"
            onClick={() => setChatOpen(true)}
            className="flex w-full min-h-11 items-center justify-center gap-2 border border-line bg-base-3 py-3.5 text-sm font-semibold text-fg"
          >
            <Sparkles className="w-4 h-4 text-purple-400" />
            <span>Ask AI about {details.title}</span>
          </button>
        )}

        <WhereToWatch providers={details.watchProviders} />

        {/* Known-for hook — below action buttons, above synopsis */}
        {knownFor && (
          <div className="flex items-center gap-2 border border-line bg-base-2 px-4 py-3">
            <Sparkles className="w-3.5 h-3.5 shrink-0 text-select-ink" />
            <p className="text-sm leading-relaxed text-fg">{knownFor}</p>
          </div>
        )}

        {/* Synopsis */}
        {details.overview && (
          <div className="border border-line bg-base-2 p-4">
            <h3 className="mb-2.5 font-spec text-[10px] uppercase tracking-widest text-fg-3">Synopsis</h3>
            <p className={`text-sm leading-relaxed text-fg-2 ${!showFullSynopsis ? 'line-clamp-4' : ''}`}>
              {details.overview}
            </p>
            {details.overview.length > 220 && (
              <button
                onClick={() => setShowFullSynopsis(!showFullSynopsis)}
                className="mt-2.5 flex min-h-11 items-center gap-1 text-xs font-medium text-select-ink"
              >
                {showFullSynopsis ? <>Less <ChevronUp size={14} /></> : <>More <ChevronDown size={14} /></>}
              </button>
            )}
          </div>
        )}

        {/* Cast — horizontal scroll with profile photos */}
        {(details.director || details.cast.length > 0) && (
          <div className="border-t border-line">
            {details.director && (
              <div className="grid grid-cols-1 gap-1 border-b border-line py-3">
                <span className="font-spec text-[10px] uppercase tracking-widest text-fg-3">Directed</span>
                <span className="text-sm text-fg">{details.director}</span>
              </div>
            )}
            {details.cast.length > 0 && (
              <div className="grid grid-cols-1 gap-1 border-b border-line py-3">
                <span className="font-spec text-[10px] uppercase tracking-widest text-fg-3">Cast</span>
                <ul className="space-y-2">
                  {details.cast.slice(0, 8).map((c) => (
                    <li key={c.id} className="flex items-center gap-3">
                      <span className="h-8 w-8 shrink-0 overflow-hidden bg-base-3">
                        {c.profilePath ? (
                          <img src={`https://image.tmdb.org/t/p/w185${c.profilePath}`} alt="" className="h-full w-full object-cover" />
                        ) : null}
                      </span>
                      <span className="min-w-0 text-sm text-fg">
                        {c.name}
                        {c.character ? <em className="ml-2 text-fg-3 not-italic">{c.character}</em> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Pattern Detection */}
        {showPatternAssistant && (
          <div className="relative">
            <button
              onClick={dismissPattern}
              className="absolute top-2 right-2 z-10 p-1 rounded-full text-gray-500 hover:text-white hover:bg-gray-800 transition-colors"
              aria-label="Dismiss"
            >
              <X size={14} />
            </button>
            <PatternAssistant
              compact
              insight={patternInsight}
              isAnalyzing={isAnalyzing}
              onShowMore={showMoreMovies}
              onSaveVibe={saveVibe}
              isLoadingMore={isLoadingMore}
              isSavingVibe={isSavingVibe}
              vibeSaved={vibeSaved}
              movieCount={clickedMovies.length}
              showMoreResults={showMoreResults}
              onMovieClick={(movie) => navigate(`/movie/${movie.id}?type=movie`)}
              triggerMovies={clickedMovies.map(m => ({ id: m.id, title: m.title, posterPath: m.posterPath }))}
            />
          </div>
        )}

        <SimilarFilms
          key={`${details.mediaType}-${details.id}`}
          movie={{
            id: details.id,
            title: details.title,
            year: details.year,
            genres: details.genres,
            lineagePersonIds: details.lineagePersonIds,
            mediaType: details.mediaType,
          }}
          onOpen={handleSimilarMovieClick}
        />

        {/* Spacer so floating chips don't cover last content */}
        <div className="h-24" />
      </div>

      {/* ── MODALS (unchanged logic) ── */}

      {/* Date Picker */}
      {showDatePicker && !showRatingPicker && !showSuccessState && (
        <div className="above-tabs fixed inset-0 flex items-end justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm p-5 rounded-2xl bg-[#18181b] border border-white/10 space-y-4 mb-4">
            <h3 className="font-bold text-white">Pick a date</h3>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full p-3 rounded-xl bg-[#09090b] border border-white/10 text-white"
            />
            <div className="flex gap-3">
              <button
                onClick={() => setShowDatePicker(false)}
                className="flex-1 py-3 rounded-xl border border-white/10 text-gray-400 hover:text-white font-medium"
              >
                Cancel
              </button>
              <button
                onClick={handleAddToCalendar}
                disabled={isAddingToCalendar}
                className="flex-1 py-3 rounded-xl bg-white text-black font-bold hover:bg-gray-200 disabled:opacity-50"
              >
                {isAddingToCalendar ? 'Adding…' : isPastDate(selectedDate) ? 'Next: Rate' : 'Add to Calendar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rating Picker */}
      {showRatingPicker && !showSuccessState && (
        <div className="above-tabs fixed inset-0 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm p-6 rounded-2xl bg-[#18181b] border border-white/10 space-y-5 shadow-2xl">
            <div className="text-center">
              <h3 className="text-xl font-bold text-white mb-1">Log Movie</h3>
              <p className="text-sm text-gray-400">
                {new Date(selectedDate + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
              </p>
            </div>
            <div className="flex gap-3 items-center bg-[#09090b] p-3 rounded-xl">
              <img src={buildImageUrl(details.posterPath) || ''} className="w-12 rounded-lg" style={{ aspectRatio: '2/3', objectFit: 'cover' }} alt={details.title} />
              <div className="flex-1 min-w-0">
                <h4 className="font-bold text-white truncate">{details.title}</h4>
                <p className="text-sm text-gray-400">{details.year}</p>
              </div>
            </div>
            <div>
              <p className="text-sm font-bold text-gray-400 mb-3 text-center">How was it?</p>
              <VerdictPicker value={selectedRating} onChange={setSelectedRating} size="lg" />
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => { setShowRatingPicker(false); setSelectedRating(null); setRatingDismissed(true); }}
                className="flex-1 py-3 rounded-xl border border-white/10 text-gray-400 hover:text-white font-medium transition-all"
              >
                Cancel
              </button>
              <button
                onClick={handleAddToCalendar}
                disabled={!selectedRating || isAddingToCalendar}
                className={`flex-1 py-3 rounded-xl font-bold flex items-center justify-center gap-2 transition-all ${!selectedRating || isAddingToCalendar ? 'bg-[#27272a] text-gray-500 cursor-not-allowed' : 'bg-white text-black hover:bg-gray-200'}`}
              >
                {isAddingToCalendar ? <SelectsChaseLoader size="xs" activeColor="#000000" idleColor="#666666" /> : <Plus size={18} />}
                Log Movie
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Success State */}
      {showSuccessState && details && (
        <div className="above-tabs fixed inset-0 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm p-6 rounded-2xl bg-[#18181b] border border-white/10 space-y-5 shadow-2xl text-center">
            <div className="flex flex-col items-center py-2">
              <div className="w-20 h-20 rounded-full bg-green-500/20 flex items-center justify-center mb-4">
                <Check size={40} className="text-green-400" />
              </div>
              <h2 className="text-2xl font-bold text-white mb-1">Movie Logged!</h2>
              <p className="text-gray-400 text-sm">
                {new Date(selectedDate + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
              </p>
            </div>
            <div className="flex gap-3 items-center bg-[#09090b] p-3 rounded-xl">
              <img src={buildImageUrl(details.posterPath) || ''} className="w-14 rounded-lg shadow-lg" style={{ aspectRatio: '2/3', objectFit: 'cover' }} alt={details.title} />
              <div className="flex-1 text-left min-w-0">
                <h3 className="font-bold text-white truncate">{details.title}</h3>
                <p className="text-sm text-gray-400">{details.year} &bull; {details.runtime}</p>
              </div>
              {selectedRating && <VerdictBadge verdict={selectedRating} size={36} />}
            </div>
            <div className="space-y-3 pt-2">
              <button
                onClick={() => { setShowSuccessState(false); setSelectedRating(null); setShowRatingPicker(false); navigate(`/discover?date=${selectedDate}`); }}
                className="w-full py-3 rounded-xl font-bold bg-white hover:bg-gray-200 text-black flex items-center justify-center gap-2 transition-all"
              >
                <Plus size={18} />
                Add Another Movie
              </button>
              <button
                onClick={() => navigate(`/app?date=${selectedDate}`)}
                className="w-full py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-[#27272a] transition-all"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      <div
        className="film-dock fixed inset-x-0 z-40 mx-auto w-full max-w-[480px] border-t border-line bg-base"
        style={{ bottom: 'calc(68px + env(safe-area-inset-bottom))' }}
        data-testid="film-dock"
      >
        <StarterPrompts questions={insights.suggestedQuestions} onAsk={handleAsk} visible={showChips} embedded />
        <div className="px-3 pb-2">
          <MovieActions
            movie={{
              movieId: details.id,
              title: details.title,
              year: details.year,
              poster: buildImageUrl(details.posterPath) || '',
              backdrop: buildImageUrl(details.backdropPath, 'w780') || undefined,
              runtime: details.runtime,
            }}
            onAddToCalendar={handleAddToCalendar}
            onVerdict={handleVerdict}
            isInWatchlist={isInWatchlist(details.id) || libraryFilm?.onWatchlist === true}
            film={libraryFilm}
            isAddingToCalendar={isAddingToCalendar}
            isSavingVerdict={isMarkingSeen}
          />
        </div>
      </div>

      {/* Movie-scoped chat sheet */}
      <MovieChatSheet
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        movie={{
          id: details.id,
          title: details.title,
          year: details.year,
          genres: details.genres,
          director: details.director,
          overview: details.overview,
        }}
        snippets={insights.snippets}
        taste={snapshot.generated.compactForChat || undefined}
        seedQuestion={seedQuestion}
        onSeedConsumed={() => setSeedQuestion(null)}
        suggestedQuestions={insights.suggestedQuestions}
      />
    </div>
  );
}


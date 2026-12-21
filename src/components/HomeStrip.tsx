import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { addDays, differenceInCalendarDays, format, isSameDay, parseISO, startOfDay, subDays, subYears } from 'date-fns';
import { eventVerdict, type CalendarEvent, type CalendarEventInput } from '../hooks/useCalendarLogs';
import { useRecommendation, type SelectSlotId } from '../hooks/useRecommendation';
import YouTubeCover, { COVER_FADE_MS } from './YouTubeCover';
import FilmLogo from './FilmLogo';
import { eventsWithWatchDates } from '../lib/filmNights';
import { eventDayKey, localDayKey, stripFill } from '../lib/stripDays';
import HomeTickets from './HomeTickets';
import { CraftGraphView } from './CraftWheel';
import type { FilmArt, SelectFilm } from './SelectsCarousel';
import { apiUrl } from '../lib/apiBase';
import { tmdbUrl } from '../lib/tmdbClient';
import { carouselArtIdsStillNeeded, relatedFromWhy, relatedPosterPool } from './selectsCarouselLogic';
import { dayBillStep, dayStageKey, isSelectsDismissTarget, nightOrder, parseAppDateParam, showSelectsSkeleton } from './homeStripLogic';
import { Mark } from './ui';
import Skeleton from './ui/Skeleton';
import DiaryDaySheet from './DiaryDaySheet';
import { useLibrary } from '../lib/library';
import { useAuth } from '../hooks/useAuth';
import { useUserProfile } from '../hooks/useUserProfile';
import { useUserInsights } from '../hooks/useUserInsights';
import { useProfileFilms } from '../hooks/useProfileFilms';
import FeedbackFAB from './FeedbackFAB';
import { VerdictBadge } from './VerdictPicker';

export type { SelectFilm };

const TMDB_KEY = import.meta.env.VITE_TMDB_API_KEY || '';
const TMDB_API_KEY =
  !TMDB_KEY || TMDB_KEY.includes('your_tmdb') ? '' : TMDB_KEY;
function dayKey(d: Date) {
  return format(d, 'yyyy-MM-dd');
}

function tmdbImage(path: string | null | undefined, size: 'w500' | 'w780' | 'original' = 'w780') {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

async function loadTrailerKey(film: SelectFilm): Promise<string | null> {
  if (!film.id) return null;
  try {
    const mediaType = film.mediaType === 'tv' ? 'tv' : 'movie';
    const res = await fetch(tmdbUrl(`/${mediaType}/${film.id}/videos`));
    if (!res.ok) return null;
    const data = await res.json();
    return pickTrailer(data.results || [])?.key ?? null;
  } catch {
    return null;
  }
}

async function loadFilmArt(film: SelectFilm): Promise<FilmArt> {
  const fallbackStill = tmdbImage(film.backdrop) || film.poster;
  const fallbackLogo = film.logo ?? null;
  const trailer = await loadTrailerKey(film);
  try {
    const api = await fetch(
      apiUrl(`/api/movie-images?id=${film.id}&type=${film.mediaType === 'tv' ? 'tv' : 'movie'}`),
    );
    if (api.ok) {
      const data = await api.json();
      if (data?.logo || data?.still) {
        return {
          logo: data.logo || fallbackLogo,
          still: data.still || fallbackStill,
          trailer,
        };
      }
    }
  } catch {
    /* local vite has no /api */
  }
  if (!TMDB_API_KEY || !film.id) return { logo: fallbackLogo, still: fallbackStill, trailer };
  try {
    const mediaType = film.mediaType === 'tv' ? 'tv' : 'movie';
    const res = await fetch(tmdbUrl(`/${mediaType}/${film.id}/images`, { include_image_language: 'en,null' }));
    if (!res.ok) throw new Error('images');
    const data = await res.json();
    const logos: { file_path?: string; iso_639_1?: string | null }[] = data?.logos ?? [];
    const pngs = logos.filter((logo) => logo.file_path?.endsWith('.png'));
    const pool = pngs.length ? pngs : logos;
    const preferred =
      pool.find((logo) => logo.iso_639_1 === 'en') ||
      pool.find((logo) => !logo.iso_639_1) ||
      pool[0];
    const stillPath = data?.stills?.[0]?.file_path || data?.backdrops?.[0]?.file_path || null;
    return {
      logo: preferred?.file_path ? tmdbImage(preferred.file_path, 'original') : fallbackLogo,
      still: stillPath ? tmdbImage(stillPath, 'w780') : fallbackStill,
      trailer,
    };
  } catch {
    return { logo: fallbackLogo, still: fallbackStill, trailer };
  }
}

function useCarouselArt(films: SelectFilm[]) {
  const [art, setArt] = useState<Record<number, FilmArt>>({});
  const artRef = useRef(art);
  artRef.current = art;
  const pendingRef = useRef(new Set<number>());
  const filmsRef = useRef(films);
  filmsRef.current = films;
  const ids = films.map((film) => film.id).join(',');
  const idsRef = useRef(ids);
  idsRef.current = ids;

  useEffect(() => {
    const wanted = filmsRef.current;
    const missing = carouselArtIdsStillNeeded(
      [...Object.keys(artRef.current).map(Number), ...pendingRef.current],
      wanted.map((film) => film.id),
    );
    const byId = new Map(wanted.map((film) => [film.id, film]));
    for (const id of missing) {
      const film = byId.get(id);
      if (!film) continue;
      pendingRef.current.add(id);
      void loadFilmArt(film).then((row) => {
        pendingRef.current.delete(id);
        const stillWanted = idsRef.current.split(',').filter(Boolean).map(Number);
        if (!stillWanted.includes(id)) return;
        setArt((prev) => (prev[id] ? prev : { ...prev, [id]: row }));
      });
    }
  }, [ids]);

  return art;
}

type DayClip = { key: string | null; logo: string | null; still: string | null };

const clipCache = new Map<string, DayClip>();

function pickTrailer(
  videos: { type?: string; site?: string; official?: boolean; key?: string }[],
) {
  const yt = videos.filter((v) => v.site === 'YouTube' && v.key);
  return (
    yt.find((v) => v.type === 'Trailer' && v.official) ||
    yt.find((v) => v.type === 'Trailer') ||
    yt.find((v) => v.type === 'Teaser') ||
    yt[0] ||
    null
  );
}

function useDayClip(film: CalendarEvent | null) {
  const [clip, setClip] = useState<DayClip | null>(null);

  useEffect(() => {
    if (!film) {
      setClip(null);
      return;
    }
    const cacheKey = `${film.mediaType === 'tv' ? 'tv' : 'movie'}:${film.movieId}`;
    const cached = clipCache.get(cacheKey);
    if (cached) {
      setClip(cached);
      return;
    }

    let cancelled = false;
    const fallback: DayClip = {
      key: null,
      logo: null,
      still: tmdbImage(film.backdrop) || film.poster,
    };

    const load = async () => {
      try {
        const api = await fetch(
          apiUrl(`/api/movie-clip?id=${film.movieId}&type=${film.mediaType === 'tv' ? 'tv' : 'movie'}`),
        );
        if (api.ok) {
          const data = await api.json();
          const next: DayClip = {
            key: data.key || null,
            logo: data.logo || null,
            still: data.still || fallback.still,
          };
          clipCache.set(cacheKey, next);
          if (!cancelled) setClip(next);
          return;
        }
      } catch {
        /* local vite has no /api */
      }
      if (!TMDB_API_KEY || !film.movieId) {
        try {
          const images = await fetch(
            apiUrl(`/api/movie-images?id=${film.movieId}&type=${film.mediaType === 'tv' ? 'tv' : 'movie'}`),
          );
          if (images.ok) {
            const data = await images.json();
            const next: DayClip = {
              key: null,
              logo: data.logo || null,
              still: data.still || fallback.still,
            };
            if (next.logo || next.still) clipCache.set(cacheKey, next);
            if (!cancelled) setClip(next);
            return;
          }
        } catch {
          /* ignore */
        }
        clipCache.set(cacheKey, fallback);
        if (!cancelled) setClip(fallback);
        return;
      }
      try {
        const mediaType = film.mediaType === 'tv' ? 'tv' : 'movie';
        const [videosRes, imagesRes] = await Promise.all([
          fetch(tmdbUrl(`/${mediaType}/${film.movieId}/videos`)),
          fetch(tmdbUrl(`/${mediaType}/${film.movieId}/images`, { include_image_language: 'en,null' })),
        ]);
        const videosData = videosRes.ok ? await videosRes.json() : { results: [] };
        const imagesData = imagesRes.ok ? await imagesRes.json() : {};
        const trailer = pickTrailer(videosData.results || []);
        const logos: { file_path?: string; iso_639_1?: string | null }[] = imagesData?.logos ?? [];
        const pngs = logos.filter((logo) => logo.file_path?.endsWith('.png'));
        const pool = pngs.length ? pngs : logos;
        const preferred =
          pool.find((logo) => logo.iso_639_1 === 'en') ||
          pool.find((logo) => !logo.iso_639_1) ||
          pool[0];
        const next: DayClip = {
          key: trailer?.key ?? null,
          logo: preferred?.file_path ? tmdbImage(preferred.file_path, 'original') : null,
          still: tmdbImage(imagesData?.backdrops?.[0]?.file_path) || fallback.still,
        };
        clipCache.set(cacheKey, next);
        if (!cancelled) setClip(next);
      } catch {
        clipCache.set(cacheKey, fallback);
        if (!cancelled) setClip(fallback);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [film?.movieId, film?.mediaType, film?.backdrop, film?.poster]);

  return clip;
}

function DayStage({
  film,
  onOpen,
  watchCount = 0,
  verdict,
  stageKey,
  playing = true,
}: {
  film: CalendarEvent;
  onOpen: () => void;
  watchCount?: number;
  verdict?: ReturnType<typeof eventVerdict>;
  stageKey: string;
  playing?: boolean;
}) {
  const clip = useDayClip(film);
  const shownVerdict = verdict ?? eventVerdict(film);
  const still = clip?.still || film.backdrop || film.poster;
  const logo = clip?.logo;
  const [clipOn, setClipOn] = useState(false);
  const showClip = playing && Boolean(clip?.key);

  return (
    <div
      data-testid={playing ? 'day-stage' : undefined}
      data-stage-key={playing ? stageKey : undefined}
      className="absolute inset-0 overflow-hidden bg-black min-h-11"
      style={{ containerType: 'size' }}
    >
      {showClip && clip?.key ? (
        <YouTubeCover
          key={clip.key}
          videoId={clip.key}
          poster={still}
          holdMs={logo ? 1100 : 400}
          onReveal={setClipOn}
          testId="day-stage-iframe"
        />
      ) : (
        still && (
          <img src={still} alt="" className="absolute inset-0 h-full w-full object-cover" />
        )
      )}
      <span
        className="absolute inset-0 bg-black/35 pointer-events-none"
        style={{ opacity: showClip && clipOn ? 0 : 1, transition: `opacity ${COVER_FADE_MS}ms ease` }}
      />
      <span className="absolute inset-0 z-10 flex items-center justify-center px-8 pointer-events-none">
        <FilmLogo
          src={logo}
          className="w-[36%] max-h-16 object-contain"
          style={{ filter: 'drop-shadow(0 8px 24px rgba(0,0,0,.85))' }}
        />
      </span>
      <span className="absolute top-2 right-2 z-10 flex items-center gap-1.5 pointer-events-none">
        {watchCount > 1 && (
          <span className="px-1.5 py-0.5 bg-black/70 font-spec text-[10px] uppercase tracking-widest text-fg" data-testid="day-stage-count">
            x{watchCount}
          </span>
        )}
        {shownVerdict && <VerdictBadge verdict={shownVerdict} size={18} />}
      </span>
      <button
        type="button"
        aria-label={film.title}
        onClick={onOpen}
        className="absolute inset-0 z-20 min-h-11"
      />
    </div>
  );
}

function DayBill({
  films,
  selected,
  library,
  onOpenMovie,
  onAddAnother,
}: {
  films: CalendarEvent[];
  selected: Date;
  library: ReturnType<typeof useLibrary>['byId'];
  onOpenMovie: (id: number, mediaType?: string) => void;
  onAddAnother: () => void;
}) {
  const ordered = useMemo(() => nightOrder(films), [films]);
  const [index, setIndex] = useState(0);
  const identity = ordered.map((film) => film.id).join('|');
  const seenIdentity = useRef(identity);
  const startX = useRef<number | null>(null);
  const origin = useRef<EventTarget | null>(null);
  const swallowClick = useRef(false);

  if (seenIdentity.current !== identity) {
    seenIdentity.current = identity;
    if (index !== 0) setIndex(0);
  }
  const active = Math.min(index, Math.max(0, ordered.length - 1));

  const finishSwipe = (e: React.PointerEvent, apply: boolean) => {
    if (ordered.length < 2 || startX.current == null) return;
    const dx = e.clientX - startX.current;
    const target = origin.current;
    startX.current = null;
    origin.current = null;
    if (apply && Math.abs(dx) >= 40) {
      swallowClick.current = true;
      setIndex((current) => dayBillStep(current, dx < 0 ? 1 : -1, ordered.length));
      return;
    }
    if (apply && target instanceof Element) {
      const button = target.closest('button');
      if (button instanceof HTMLButtonElement && !button.disabled) {
        button.click();
        swallowClick.current = true;
      }
    }
  };

  return (
    <div
      className="absolute inset-0 overflow-hidden"
      data-testid="day-bill"
      data-day-count={ordered.length}
      data-day-index={active}
      style={{ touchAction: ordered.length > 1 ? 'pan-y' : undefined }}
      onPointerDown={(e) => {
        if (ordered.length < 2) return;
        startX.current = e.clientX;
        origin.current = e.target;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerUp={(e) => finishSwipe(e, true)}
      onPointerCancel={(e) => finishSwipe(e, false)}
      onClickCapture={(e) => {
        if (!swallowClick.current) return;
        e.preventDefault();
        e.stopPropagation();
        swallowClick.current = false;
      }}
    >
      <div
        className="flex h-full"
        style={{
          transform: `translateX(-${active * 100}%)`,
          transition: ordered.length > 1 ? 'transform 320ms ease' : 'none',
        }}
      >
        {ordered.map((film, i) => (
          <div key={film.id} className="relative h-full min-w-full shrink-0" inert={i === active ? undefined : true}>
            <DayStage
              film={film}
              playing={i === active}
              stageKey={dayStageKey(selected, film.movieId)}
              watchCount={library.get(film.movieId)?.watchCount ?? 0}
              verdict={library.get(film.movieId)?.verdict ?? eventVerdict(film)}
              onOpen={() => onOpenMovie(film.movieId, film.mediaType)}
            />
          </div>
        ))}
      </div>
      <button
        type="button"
        data-testid="add-another"
        data-carousel-control=""
        onClick={onAddAnother}
        className="absolute top-2 left-2 z-30 min-h-11 px-3 bg-black/75 border border-white/30 font-spec text-[10px] uppercase tracking-widest text-fg"
      >
        Add another
      </button>
      {ordered.length > 1 && (
        <span
          data-testid="day-bill-index"
          className="absolute bottom-2 right-2 z-30 px-1.5 py-0.5 bg-black/75 font-spec text-[10px] uppercase tracking-widest text-fg pointer-events-none"
        >
          {active + 1} / {ordered.length}
        </span>
      )}
    </div>
  );
}

export default function HomeStrip({
  events,
  insightsLabel,
  onYearZoom,
  onOpenMovie,
  onOpenProfile,
  onAddMovie,
  onLogNight,
}: {
  events: CalendarEvent[];
  insightsLabel?: string | null;
  onYearZoom: () => void;
  onOpenMovie: (id: number, mediaType?: string, whyMatch?: string) => void;
  onOpenProfile?: () => void;
  onAddMovie: (date: Date) => void;
  onLogNight: (event: CalendarEventInput) => Promise<unknown>;
}) {
  const [searchParams] = useSearchParams();
  const [selected, setSelected] = useState(() => startOfDay(new Date()));
  const [stageOpen, setStageOpen] = useState(false);
  const [daySheet, setDaySheet] = useState<Date | null>(null);
  const {
    picks,
    status,
    replacements,
    replaceSelect,
    logSelectToday,
    dismissSelect,
    retrySelectReplacement,
  } = useRecommendation({ events });
  const { user } = useAuth();
  const { profile } = useUserProfile();
  const insights = useUserInsights();
  const { byId: library, films: libraryFilms } = useLibrary();
  const profilePicks = useProfileFilms();
  const stripTrackRef = useRef<HTMLDivElement | null>(null);
  const alignedSpan = useRef('');
  const nights = useMemo(() => eventsWithWatchDates(events, libraryFilms), [events, libraryFilms]);

  // Span from the earliest logged night (floored at five years) to sixty days ahead.
  const earliest = useMemo(() => {
    let min: string | null = null;
    for (const e of nights) {
      const k = eventDayKey(e.date);
      if (k && (!min || k < min)) min = k;
    }
    return min;
  }, [nights]);
  const days = useMemo(() => {
    const today = startOfDay(new Date());
    const floor = subYears(today, 5);
    let start = subDays(today, 180);
    if (earliest) {
      const first = startOfDay(parseISO(earliest));
      if (first < start) start = first < floor ? floor : first;
    }
    const count = differenceInCalendarDays(today, start) + 60 + 1;
    return Array.from({ length: count }, (_, i) => addDays(start, i));
  }, [earliest]);

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const e of nights) {
      const k = eventDayKey(e.date);
      if (!k) continue;
      const list = map.get(k) ?? [];
      list.push(e);
      map.set(k, list);
    }
    return map;
  }, [nights]);

  const dayLogs = byDay.get(dayKey(selected)) ?? [];
  const dayFilm = dayLogs[0] ?? null;
  const yearCount = nights.filter((e) =>
    eventDayKey(e.date).startsWith(String(selected.getFullYear())),
  ).length;

  const posterPool = useMemo(
    () => relatedPosterPool(libraryFilms, profilePicks, nights),
    [libraryFilms, profilePicks, nights],
  );

  const slides = useMemo(() => {
    return picks.slice(0, 3).map((p, slotId) => ({
      slotId: slotId as SelectSlotId,
      id: p.movieId,
      title: p.title,
      poster: p.poster,
      backdrop: p.backdrop,
      mediaType: p.mediaType,
      year: p.year,
      runtime: p.runtime,
      whyMatch: p.reason,
      related: relatedFromWhy(p.reason, posterPool, p.title),
    }));
  }, [picks, posterPool]);

  const art = useCarouselArt(slides);
  const lightsDown = typeof insights.tasteProfile?.lightsDownHour === 'number' ? insights.tasteProfile.lightsDownHour : null;
  const now = new Date();
  const hourNow = now.getHours() + now.getMinutes() / 60;
  const until = lightsDown == null ? null : (lightsDown - hourNow + 24) % 24;
  const untilLabel = until == null ? null : until < 1 ? 'under an hour' : `${Math.floor(until)}h ${String(Math.round((until % 1) * 60)).padStart(2, '0')}m`;
  const greet = hourNow < 12 ? 'Morning' : hourNow < 18 ? 'Afternoon' : 'Evening';
  const rawFirst = (profile?.displayName ?? user?.displayName ?? '').split(' ')[0] ?? '';
  const firstName = rawFirst && !rawFirst.includes('.') && rawFirst.length <= 16 ? rawFirst : '';
  const ticketTime = lightsDown == null
    ? '9:40 PM'
    : `${((lightsDown + 11) % 12) + 1}:40 ${lightsDown >= 12 ? 'PM' : 'AM'}`;
  const dateParam = searchParams.get('date');

  useEffect(() => {
    const parsed = parseAppDateParam(dateParam);
    if (!parsed) return;
    setSelected(parsed);
    setStageOpen(true);
  }, [dateParam]);

  const stripSpan = days.length ? dayKey(days[0]) : '';
  const selectedKey = dayKey(selected);
  useLayoutEffect(() => {
    const track = stripTrackRef.current;
    if (!track) return;
    const active = track.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!active) return;
    const viewLeft = track.scrollLeft;
    const viewRight = viewLeft + track.clientWidth;
    const dayLeft = active.offsetLeft;
    const dayRight = dayLeft + active.offsetWidth;
    const visible = dayLeft >= viewLeft - 1 && dayRight <= viewRight + 1;
    if (visible && alignedSpan.current === stripSpan) return;
    alignedSpan.current = stripSpan;
    const nextLeft = dayLeft - track.clientWidth + active.offsetWidth;
    track.scrollTo({ left: Math.max(0, nextLeft), behavior: 'instant' });
  }, [stripSpan, selectedKey]);

  return (
    <div
      className="bg-base text-fg flex flex-1 min-h-0 flex-col overflow-hidden"
      data-testid="home-strip"
      data-build={import.meta.env.VITE_SELECTS_SHA || 'unknown'}
    >
      <header className="px-7 pt-6 pb-4 flex items-start justify-between shrink-0">
        <Mark variant="lockup" size={36} />
        <div className="flex items-start gap-2">
          <FeedbackFAB variant="inline" />
          <button
            type="button"
            data-testid="year-zoom"
            onClick={onYearZoom}
            className="min-h-11 min-w-11 px-3 font-spec text-[10px] uppercase tracking-widest text-fg-2 border border-line"
          >
            Year
          </button>
        </div>
      </header>

      {insightsLabel && (
        <button
          type="button"
          onClick={onOpenProfile}
          className="px-7 font-spec text-[10px] uppercase tracking-widest text-fg-3 mb-4 text-left shrink-0"
          data-testid="insights-label"
        >
          {insightsLabel}
        </button>
      )}

      <div
        className="px-7 flex-1 min-h-0 overflow-y-auto"
        data-testid="selects-scroll"
        onClick={(event) => {
          if (!isSelectsDismissTarget(event.target)) return;
          setStageOpen(false);
        }}
      >
        <p className="font-spec text-[10px] uppercase tracking-[0.14em] text-fg-3">
          {format(selected, 'EEEE d MMM').toUpperCase()}
          {untilLabel ? ` · lights down in ${untilLabel}` : ''}
        </p>
        <h2 className="mt-3 mb-2 font-display text-[44px] font-extrabold leading-[0.9] tracking-tight text-fg" data-testid="home-ticket-title">{format(selected, 'EEEE')}’s ticket.</h2>
        <p className="mb-5 text-[15px] text-fg-2">{greet}{firstName ? `, ${firstName}` : ''}. Three on the bill tonight.</p>
        {showSelectsSkeleton(status, slides.length) && (
          <div data-testid="selects-skeleton">
            <Skeleton className="w-full h-[220px]" />
          </div>
        )}
        {status === 'empty' && (
          <p className="font-spec text-[10px] uppercase tracking-widest text-fg-3 pb-4" data-testid="selects-empty">
            Log a film to get Your Selects.
          </p>
        )}
        {status === 'error' && (
          <p className="font-spec text-[10px] uppercase tracking-widest text-fg-3 pb-4" data-testid="selects-error">
            Could not load Your Selects.
          </p>
        )}
        {slides.length > 0 && (
          <HomeTickets
            slides={slides}
            art={art}
            time={ticketTime}
            replacements={replacements}
            onOpenMovie={onOpenMovie}
            onVerdict={(slotId, verdict) => {
              void replaceSelect(slotId, verdict);
            }}
            onLogToday={(slotId, verdict) => {
              const day = localDayKey(new Date());
              void logSelectToday(slotId, verdict, async (rec) => {
                await onLogNight({
                  movieId: rec.movieId,
                  title: rec.title,
                  poster: rec.poster,
                  date: `${day}T12:00:00`,
                  inviteFriend: false,
                  verdict,
                  status: 'watched',
                  backdrop: rec.backdrop,
                  mediaType: rec.mediaType,
                  year: rec.year,
                  runtimeLabel: rec.runtime,
                  source: 'select',
                });
              });
            }}
            onNotInterested={(slotId) => {
              void dismissSelect(slotId);
            }}
            onRetry={(slotId) => {
              void retrySelectReplacement(slotId);
            }}
          />
        )}
        <CraftGraphView
          heading="The DNA"
          label={format(selected, 'EEEE')}
          colour="#FF3B14"
          keptIds={profilePicks.filter((film) => film.kept && film.movieId).map((film) => film.movieId as number)}
          seeds={[
            ...slides.map((film) => ({ id: film.id, title: film.title, poster: film.poster, mediaType: film.mediaType })),
            ...profilePicks.filter((film) => film.kept && film.movieId).map((film) => ({
              id: film.movieId as number,
              title: film.title,
              poster: film.poster ?? null,
              mediaType: film.mediaType,
            })),
          ]}
        />
        <button
          type="button"
          data-testid="open-day-reel"
          onClick={() => setStageOpen(true)}
          className="mb-3 min-h-11 text-left font-spec text-[10px] uppercase tracking-widest text-fg-3"
        >
          The day reel
        </button>
        {stageOpen && dayFilm ? (
          <div
            className="relative mt-4 overflow-hidden"
            style={{ height: '28vh', maxHeight: 220, minHeight: 140 }}
          >
            <DayBill
              films={dayLogs}
              selected={selected}
              library={library}
              onOpenMovie={onOpenMovie}
              onAddAnother={() => onAddMovie(selected)}
            />
          </div>
        ) : null}
        <div className="bg-base pt-6" data-testid="strip-dock">
        {dayFilm ? (
          <button
            type="button"
            data-testid="day-caption"
            onClick={() => setDaySheet(selected)}
            className="mb-2 text-left font-spec text-[10px] uppercase tracking-widest text-fg-3 min-h-11"
          >
            {format(selected, 'EEEE d')}
            {'  ·  '}
            {dayLogs.length > 1 ? `${dayLogs.length} films` : yearCount + ' this year'}
          </button>
        ) : (
          <button
            type="button"
            data-testid="ticket-slot-empty"
            onClick={() => onAddMovie(selected)}
            className="mb-2 text-left font-spec text-[10px] uppercase tracking-widest text-fg-3 min-h-11"
          >
            {format(selected, 'EEEE d')}
            {'  ·  '}
            {yearCount} this year
          </button>
        )}

        <div
          ref={stripTrackRef}
          className="relative z-10 overflow-x-auto overflow-y-hidden no-scrollbar pb-3"
          data-testid="strip-track"
        >
          <div className="flex w-max gap-1 pb-2">
            {days.map((d) => {
              const logs = byDay.get(dayKey(d)) ?? [];
              const film = logs[0];
              const active = isSameDay(d, selected);
              const color = stripFill(film?.accentStart, logs.length > 0);
              return (
                <button
                  key={dayKey(d)}
                  data-testid={`strip-day-${format(d, 'd')}`}
                  aria-label={film ? format(d, 'EEEE MMM d') : `Log a film on ${format(d, 'EEEE MMM d')}`}
                  aria-pressed={active}
                  onClick={() => {
                    setSelected(d);
                    setStageOpen(true);
                    if (logs.length === 0) onAddMovie(d);
                  }}
                  className="relative flex shrink-0 flex-col items-center gap-0.5 w-6 min-h-11"
                >
                  {logs.length > 1 && (
                    <span
                      className="absolute -top-1 right-0 w-1.5 h-1.5 rounded-full bg-fg"
                      data-testid="strip-day-multi"
                      aria-hidden
                    />
                  )}
                  <span
                    className="block shrink-0"
                    style={{
                      width: 12,
                      minWidth: 12,
                      height: 44,
                      transform: 'skewX(-13.5deg)',
                      backgroundColor: color.startsWith('var(') ? undefined : color,
                      background: color,
                      outline: active ? '1px solid var(--fg)' : 'none',
                      outlineOffset: 1,
                    }}
                  />
                  <span className="font-spec text-[9px] text-fg-3 leading-none">{format(d, 'd')}</span>
                </button>
              );
            })}
          </div>
        </div>
        </div>
        <div className="min-h-11" data-testid="selects-dismiss" />
      </div>
      <DiaryDaySheet
        date={daySheet}
        logs={daySheet ? byDay.get(dayKey(daySheet)) ?? [] : []}
        library={library}
        onClose={() => setDaySheet(null)}
        onOpenMovie={(id, type) => {
          setDaySheet(null);
          onOpenMovie(id, type);
        }}
        onAddMovie={(d) => {
          setDaySheet(null);
          onAddMovie(d);
        }}
      />
    </div>
  );
}

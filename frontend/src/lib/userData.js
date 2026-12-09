export const WATCHLIST_STORAGE_KEY = 'cinematch_watchlist';
export const RATINGS_STORAGE_KEY = 'cinematch_ratings';

function resolveStorage(storage) {
  if (storage) return storage;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function isValidMovieId(id) {
  if (id === null || id === undefined || id === '') return false;
  const num = Number(id);
  return Number.isFinite(num);
}

function movieKey(movie) {
  return String(movie?.id);
}

function pickMovieFields(movie) {
  return {
    id: movie.id,
    title: movie.title,
    genre: movie.genre,
    genres: Array.isArray(movie.genres) ? movie.genres : [],
    rating: movie.rating,
    year: movie.year,
    overview: movie.overview,
    director: movie.director,
    poster: movie.poster || null,
    poster_path: movie.poster_path || null,
  };
}

export function loadWatchlist(storage) {
  const store = resolveStorage(storage);
  if (!store) return [];
  try {
    const parsed = JSON.parse(store.getItem(WATCHLIST_STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    return parsed
      .filter((item) => item && isValidMovieId(item.id) && typeof item.title === 'string' && item.title)
      .filter((item) => {
        const key = movieKey(item);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  } catch {
    return [];
  }
}

export function saveWatchlist(items, storage) {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    store.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(Array.isArray(items) ? items : []));
    return true;
  } catch {
    return false;
  }
}

export function toggleWatchlistItem(items, movie) {
  const list = Array.isArray(items) ? items : [];
  if (!movie || !isValidMovieId(movie.id) || !movie.title) {
    return { items: list, added: false, changed: false };
  }

  const key = movieKey(movie);
  const exists = list.some((item) => isValidMovieId(item.id) && movieKey(item) === key);
  if (exists) {
    return { items: list.filter((item) => movieKey(item) !== key), added: false, changed: true };
  }
  return { items: [...list, pickMovieFields(movie)], added: true, changed: true };
}

export function loadRatings(storage) {
  const store = resolveStorage(storage);
  if (!store) return {};
  try {
    const parsed = JSON.parse(store.getItem(RATINGS_STORAGE_KEY) || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const cleaned = {};
    for (const [id, value] of Object.entries(parsed)) {
      const num = Number(value);
      if (isValidMovieId(id) && Number.isFinite(num) && num >= 1 && num <= 5) {
        cleaned[id] = Math.round(num);
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

export function saveRatings(ratings, storage) {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    store.setItem(RATINGS_STORAGE_KEY, JSON.stringify(ratings && typeof ratings === 'object' ? ratings : {}));
    return true;
  } catch {
    return false;
  }
}

export function getMovieRating(ratings, movie) {
  if (!ratings || !movie || !isValidMovieId(movie.id)) return 0;
  const value = Number(ratings[movieKey(movie)]);
  return Number.isFinite(value) && value >= 1 && value <= 5 ? Math.round(value) : 0;
}

export function applyMovieRating(ratings, movie, value) {
  const current = ratings && typeof ratings === 'object' ? ratings : {};
  if (!movie || !isValidMovieId(movie.id)) return current;
  const num = Math.round(Number(value));
  if (!Number.isFinite(num) || num < 1 || num > 5) return current;
  return { ...current, [movieKey(movie)]: num };
}

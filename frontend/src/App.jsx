import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clapperboard,
  Compass,
  Film,
  Heart,
  Home,
  Info,
  LoaderCircle,
  Minus,
  Plus,
  Popcorn,
  RefreshCw,
  Search,
  ShoppingCart,
  Sparkles,
  Star,
  Trash2,
  X,
  BookOpen,
  Smile,
  Flame,
  Ghost,
  Drama,
  Mountain,
  Laugh,
} from 'lucide-react';
import {
  applyMovieRating,
  getMovieRating,
  loadRatings,
  loadWatchlist,
  saveRatings,
  saveWatchlist,
  toggleWatchlistItem,
} from './lib/userData.js';
import {
  addCartItem,
  cartCount as countCartItems,
  cartTotal as sumCartItems,
  clearCart,
  loadCart,
  removeCartItem,
  saveCart,
  updateCartQty,
} from './lib/cart.js';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:5000').replace(/\/$/, '');
const POSTER_FALLBACK =
  'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=800&q=80';
const REQUEST_TIMEOUT_MS = 20000;

async function apiRequest(path, { timeout = REQUEST_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    const text = await res.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch { data = null; }
    }
    if (!res.ok) {
      const error = new Error(data?.error || `Request failed (HTTP ${res.status}).`);
      error.status = res.status;
      error.payload = data;
      throw error;
    }
    if (data === null) {
      throw new Error('The backend returned an invalid (non-JSON) response.');
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`Request timed out. Make sure Flask is running at ${API_BASE}.`);
    }
    if (err instanceof TypeError) {
      throw new Error(`Cannot reach the backend at ${API_BASE}. Start the Flask server and try again.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

const MOODS = [
  { key: 'happy', label: 'Happy', icon: Smile, color: '#fbbf24' },
  { key: 'romantic', label: 'Romantic', icon: Heart, color: '#f472b6' },
  { key: 'sad', label: 'Sad', icon: Drama, color: '#93c5fd' },
  { key: 'thriller', label: 'Thriller', icon: Flame, color: '#fb7185' },
  { key: 'horror', label: 'Horror', icon: Ghost, color: '#a78bfa' },
  { key: 'action', label: 'Action', icon: Flame, color: '#f97316' },
  { key: 'adventure', label: 'Adventure', icon: Mountain, color: '#34d399' },
  { key: 'comedy', label: 'Comedy', icon: Laugh, color: '#fde047' },
];

const SNACKS_BY_GENRE = {
  Action: [
    { id: 'burger', name: 'Classic Burger', price: 149, emoji: '🍔', note: 'Fuel for high-octane scenes', image: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=800&q=80' },
    { id: 'nachos', name: 'Loaded Nachos', price: 129, emoji: '🧀', note: 'Crunchy and bold', image: 'https://images.unsplash.com/photo-1513456852971-30c0b8199d4d?auto=format&fit=crop&w=800&q=80' },
    { id: 'cola', name: 'Chilled Cola', price: 69, emoji: '🥤', note: 'Stay refreshed', image: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?auto=format&fit=crop&w=800&q=80' },
  ],
  Romance: [
    { id: 'chocolate', name: 'Chocolate Box', price: 179, emoji: '🍫', note: 'Sweet and cozy', image: 'https://images.unsplash.com/photo-1549007994-cb92caebd54b?auto=format&fit=crop&w=800&q=80' },
    { id: 'strawberry', name: 'Strawberry Juice', price: 99, emoji: '🍓', note: 'Fresh & romantic', image: 'https://images.unsplash.com/photo-1603569283847-aa295f0d016a?auto=format&fit=crop&w=800&q=80' },
    { id: 'cupcake', name: 'Red Velvet Cupcake', price: 119, emoji: '🧁', note: 'A perfect treat', image: 'https://images.unsplash.com/photo-1614707267537-b85aaf00c4b7?auto=format&fit=crop&w=800&q=80' },
  ],
  Horror: [
    { id: 'popcorn', name: 'Buttered Popcorn', price: 99, emoji: '🍿', note: 'A horror essential', image: 'https://images.unsplash.com/photo-1578849278619-e73505e9610f?auto=format&fit=crop&w=800&q=80' },
    { id: 'spicychips', name: 'Spicy Chips', price: 79, emoji: '🌶️', note: 'For jump-scare moments', image: 'https://images.unsplash.com/photo-1566478989037-eec170784d0b?auto=format&fit=crop&w=800&q=80' },
    { id: 'energy', name: 'Energy Drink', price: 89, emoji: '⚡', note: 'Keep your eyes open', image: 'https://images.unsplash.com/photo-1622543925917-763c34d1a86e?auto=format&fit=crop&w=800&q=80' },
  ],
  Comedy: [
    { id: 'pizza', name: 'Cheese Pizza', price: 199, emoji: '🍕', note: 'Share the laughs', image: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=800&q=80' },
    { id: 'fries', name: 'Crispy Fries', price: 89, emoji: '🍟', note: 'Light and fun', image: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=800&q=80' },
    { id: 'soda', name: 'Lemon Soda', price: 69, emoji: '🍋', note: 'Bubbly & bright', image: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=800&q=80' },
  ],
  Adventure: [
    { id: 'sandwich', name: 'Grilled Sandwich', price: 139, emoji: '🥪', note: 'Ready for the journey', image: 'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=800&q=80' },
    { id: 'juice', name: 'Mango Juice', price: 89, emoji: '🥭', note: 'Tropical boost', image: 'https://images.unsplash.com/photo-1623065422902-30a2d299bbe4?auto=format&fit=crop&w=800&q=80' },
    { id: 'trailmix', name: 'Trail Mix', price: 99, emoji: '🥜', note: 'Adventure fuel', image: 'https://images.unsplash.com/photo-1604068549290-dea0e4a305ca?auto=format&fit=crop&w=800&q=80' },
  ],
  Animation: [
    { id: 'icecream', name: 'Ice Cream Sundae', price: 119, emoji: '🍨', note: 'Colorful and fun', image: 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=800&q=80' },
    { id: 'candy', name: 'Candy Mix', price: 79, emoji: '🍬', note: 'Sweet little joys', image: 'https://images.unsplash.com/photo-1582058091505-f87a2e55a40f?auto=format&fit=crop&w=800&q=80' },
    { id: 'milkshake', name: 'Chocolate Milkshake', price: 129, emoji: '🥛', note: 'Creamy delight', image: 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?auto=format&fit=crop&w=800&q=80' },
  ],
  Drama: [
    { id: 'coffee', name: 'Hot Coffee', price: 99, emoji: '☕', note: 'For deep stories', image: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=800&q=80' },
    { id: 'cookies', name: 'Choco Cookies', price: 89, emoji: '🍪', note: 'Comfort bites', image: 'https://images.unsplash.com/photo-1499636136210-6f4ee915583e?auto=format&fit=crop&w=800&q=80' },
    { id: 'brownie', name: 'Brownie', price: 109, emoji: '🍰', note: 'Rich & warm', image: 'https://images.unsplash.com/photo-1564355808539-22fda35bed7e?auto=format&fit=crop&w=800&q=80' },
  ],
  Default: [
    { id: 'popcorn2', name: 'Classic Popcorn', price: 99, emoji: '🍿', note: 'Always a hit', image: 'https://images.unsplash.com/photo-1578849278619-e73505e9610f?auto=format&fit=crop&w=800&q=80' },
    { id: 'combo-drink', name: 'Soft Drink', price: 69, emoji: '🥤', note: 'Refreshing sip', image: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?auto=format&fit=crop&w=800&q=80' },
    { id: 'nachos2', name: 'Nachos', price: 129, emoji: '🧀', note: 'Perfect sharing snack', image: 'https://images.unsplash.com/photo-1513456852971-30c0b8199d4d?auto=format&fit=crop&w=800&q=80' },
  ],
  Family: [
    { id: 'family-pizza', name: 'Family Cheese Pizza', price: 199, emoji: '🍕', note: 'Made for sharing', image: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=800&q=80' },
    { id: 'family-icecream', name: 'Ice Cream Sundae', price: 119, emoji: '🍨', note: 'Colorful and fun', image: 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=800&q=80' },
    { id: 'family-juice', name: 'Mango Juice', price: 89, emoji: '🥭', note: 'Tropical boost', image: 'https://images.unsplash.com/photo-1623065422902-30a2d299bbe4?auto=format&fit=crop&w=800&q=80' },
  ],
  Thriller: [
    { id: 'thriller-popcorn', name: 'Salted Popcorn', price: 99, emoji: '🍿', note: 'For edge-of-your-seat scenes', image: 'https://images.unsplash.com/photo-1578849278619-e73505e9610f?auto=format&fit=crop&w=800&q=80' },
    { id: 'thriller-nachos', name: 'Loaded Nachos', price: 129, emoji: '🧀', note: 'Crunchy and bold', image: 'https://images.unsplash.com/photo-1513456852971-30c0b8199d4d?auto=format&fit=crop&w=800&q=80' },
    { id: 'thriller-cola', name: 'Chilled Cola', price: 69, emoji: '🥤', note: 'Stay refreshed', image: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?auto=format&fit=crop&w=800&q=80' },
  ],
};

function getSnacksForGenre(genreText) {
  const g = (genreText || '').toLowerCase();
  if (g.includes('horror')) return { label: 'Horror', items: SNACKS_BY_GENRE.Horror };
  if (g.includes('romance')) return { label: 'Romance', items: SNACKS_BY_GENRE.Romance };
  if (g.includes('family')) return { label: 'Family', items: SNACKS_BY_GENRE.Family };
  if (g.includes('animation')) return { label: 'Animation', items: SNACKS_BY_GENRE.Animation };
  if (g.includes('comedy')) return { label: 'Comedy', items: SNACKS_BY_GENRE.Comedy };
  if (g.includes('action')) return { label: 'Action', items: SNACKS_BY_GENRE.Action };
  if (g.includes('adventure') || g.includes('fantasy') || g.includes('science fiction')) return { label: 'Adventure', items: SNACKS_BY_GENRE.Adventure };
  if (g.includes('thriller') || g.includes('crime') || g.includes('mystery')) return { label: 'Thriller', items: SNACKS_BY_GENRE.Thriller };
  if (g.includes('drama')) return { label: 'Drama', items: SNACKS_BY_GENRE.Drama };
  return { label: 'Movie Night', items: SNACKS_BY_GENRE.Default };
}

function formatRating(value) {
  const num = Number(value);
  if (Number.isNaN(num)) return 'N/A';
  return num.toFixed(1);
}

function makePosterDataUri(title, genre) {
  const safeTitle = (title || 'Movie').replace(/[<>&"']/g, '').slice(0, 42);
  const safeGenre = (genre || 'CineMatch AI').replace(/[<>&"']/g, '').slice(0, 40);
  const palettes = [
    ['#7c3aed', '#2563eb'],
    ['#9333ea', '#db2777'],
    ['#4f46e5', '#7c3aed'],
    ['#6d28d9', '#0ea5e9'],
    ['#a855f7', '#ec4899'],
  ];
  let hash = 0;
  for (let i = 0; i < safeTitle.length; i++) hash = (hash + safeTitle.charCodeAt(i) * (i + 1)) % palettes.length;
  const [c1, c2] = palettes[hash];
  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
      <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="rgba(0,0,0,0.05)"/>
        <stop offset="100%" stop-color="rgba(0,0,0,0.72)"/>
      </linearGradient>
    </defs>
    <rect width="600" height="900" fill="url(#g)"/>
    <circle cx="460" cy="180" r="170" fill="rgba(255,255,255,0.08)"/>
    <circle cx="120" cy="760" r="220" fill="rgba(255,255,255,0.06)"/>
    <rect width="600" height="900" fill="url(#fade)"/>
    <g fill="rgba(255,255,255,0.92)" font-family="Arial, Helvetica, sans-serif">
      <text x="50" y="120" font-size="34" font-weight="700" opacity="0.9">CINEMATCH AI</text>
      <text x="300" y="430" text-anchor="middle" font-size="92">🎬</text>
      <text x="50" y="700" font-size="52" font-weight="700">${safeTitle}</text>
      <text x="50" y="760" font-size="28" fill="rgba(255,255,255,0.78)">${safeGenre}</text>
    </g>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function MovieCard({ movie, onSelect, badge, isFavorite, onToggleFavorite, rating, onRate }) {
  const [imgSrc, setImgSrc] = useState(() => movie.poster || makePosterDataUri(movie.title, movie.genre));
  const genres = Array.isArray(movie.genres) ? movie.genres.slice(0, 2) : [];
  const genreText = genres.length ? genres.join(' • ') : movie.genre || 'Unknown genre';

  useEffect(() => {
    setImgSrc(movie.poster || makePosterDataUri(movie.title, movie.genre));
  }, [movie.id, movie.title, movie.genre, movie.poster]);

  return (
    <div className="movie-card">
      <button className="movie-card-hit" onClick={() => onSelect?.(movie)} type="button" aria-label={`Open ${movie.title}`}>
        <div className="movie-poster-wrap">
          <img
            src={imgSrc}
            alt={`${movie.title} poster`}
            className="movie-poster"
            loading="lazy"
            onError={() => setImgSrc(makePosterDataUri(movie.title, movie.genre))}
          />
          <div className="poster-overlay" />
          <div className="card-top-badges">
            <span className="rating-badge">
              <Star size={13} fill="currentColor" />
              {formatRating(movie.rating)}
            </span>
            {badge ? <span className="match-badge">{badge}</span> : null}
          </div>
        </div>
      </button>

      <button
        type="button"
        className={`fav-btn ${isFavorite ? 'active' : ''}`}
        onClick={(e) => { e.stopPropagation(); onToggleFavorite?.(movie); }}
        aria-label={isFavorite ? 'Remove from watchlist' : 'Add to watchlist'}
        title={isFavorite ? 'Remove from watchlist' : 'Add to watchlist'}
      >
        <Heart size={16} fill={isFavorite ? 'currentColor' : 'none'} />
      </button>

      <div className="movie-card-body">
        <p className="movie-genre">{genreText}</p>
        <h3 className="movie-title" title={movie.title}>{movie.title}</h3>
        <p className="movie-overview">{movie.overview ? movie.overview.slice(0, 90) + (movie.overview.length > 90 ? '...' : '') : 'No overview available.'}</p>
        <div className="movie-meta">
          <span>{movie.year || 'Year N/A'}</span>
          {movie.director ? <span className="meta-dot">•</span> : null}
          {movie.director ? <span className="movie-director">{movie.director}</span> : null}
        </div>
        <div className="user-rating" aria-label="Rate this movie">
          <span className="user-rating-label">Your rating: {rating ? `${rating}/5` : '\u2014'}</span>
          <div className="stars">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                className={`star-btn ${rating >= n ? 'active' : ''}`}
                onClick={(e) => { e.stopPropagation(); onRate?.(movie, n); }}
                aria-label={`Rate ${n} star${n > 1 ? 's' : ''}`}
              >
                <Star size={14} fill={rating >= n ? 'currentColor' : 'none'} />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
export default function App() {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [loadingRecommend, setLoadingRecommend] = useState(false);
  const [loadingExplore, setLoadingExplore] = useState(true);
  const [error, setError] = useState('');
  const [exploreError, setExploreError] = useState('');
  const [selectedMovie, setSelectedMovie] = useState(null);
  const [recommendations, setRecommendations] = useState([]);
  const [exploreMovies, setExploreMovies] = useState([]);
  const [exploreTotal, setExploreTotal] = useState(0);
  const [exploreQuery, setExploreQuery] = useState('');
  const [exploreGenre, setExploreGenre] = useState('');
  const [exploreYear, setExploreYear] = useState('');
  const [exploreMinRating, setExploreMinRating] = useState('');
  const [exploreSort, setExploreSort] = useState('popularity');
  const [filterOptions, setFilterOptions] = useState({ genres: [], years: [], ratings: [] });
  const [activeSection, setActiveSection] = useState('home');
  const [activeCategory, setActiveCategory] = useState('movies');
  const [activeMood, setActiveMood] = useState('happy');
  const [moodMovies, setMoodMovies] = useState([]);
  const [loadingMood, setLoadingMood] = useState(false);
  const [moodError, setMoodError] = useState('');
  const [watchlist, setWatchlist] = useState(() => loadWatchlist());
  const [ratings, setRatings] = useState(() => loadRatings());
  const [cart, setCart] = useState(() => loadCart());
  const [cartOpen, setCartOpen] = useState(false);
  const [toast, setToast] = useState('');

  const suggestTimer = useRef(null);
  const searchWrapRef = useRef(null);
  const recommendRef = useRef(null);
  const exploreRequestRef = useRef(0);

  const hasResults = recommendations.length > 0;
  const hasActiveFilters = Boolean(
    exploreQuery.trim() || exploreGenre || exploreYear || exploreMinRating || exploreSort !== 'popularity'
  );
  const navItems = useMemo(
    () => [
      { id: 'home', label: 'Home', icon: Home },
      { id: 'explore', label: 'Explore', icon: Compass },
      { id: 'mood', label: 'Mood', icon: Smile },
      { id: 'snacks', label: 'Snacks', icon: Popcorn },
      { id: 'watchlist', label: 'Watchlist', icon: Heart },
      { id: 'about', label: 'About', icon: Info },
    ],
    []
  );

  const scrollToSection = (id) => {
    setActiveSection(id);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => { saveWatchlist(watchlist); }, [watchlist]);
  useEffect(() => { saveRatings(ratings); }, [ratings]);
  useEffect(() => { saveCart(cart); }, [cart]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) setShowSuggestions(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const loadExploreMovies = async () => {
    const requestId = exploreRequestRef.current + 1;
    exploreRequestRef.current = requestId;
    setLoadingExplore(true);
    setExploreError('');
    try {
      const params = new URLSearchParams({ limit: '12', sort: exploreSort });
      if (exploreQuery.trim()) params.set('q', exploreQuery.trim());
      if (exploreGenre) params.set('genre', exploreGenre);
      if (exploreYear) params.set('year', exploreYear);
      if (exploreMinRating) params.set('min_rating', exploreMinRating);

      const data = await apiRequest(`/api/movies?${params.toString()}`);
      if (requestId !== exploreRequestRef.current) return;
      const movies = Array.isArray(data.movies) ? data.movies : [];
      setExploreMovies(movies);
      setExploreTotal(Number.isFinite(Number(data.total)) ? Number(data.total) : movies.length);
    } catch (err) {
      if (requestId !== exploreRequestRef.current) return;
      setExploreMovies([]);
      setExploreTotal(0);
      setExploreError(err.message || 'Could not load movies from the backend.');
    } finally {
      if (requestId === exploreRequestRef.current) setLoadingExplore(false);
    }
  };

  useEffect(() => {
    exploreRequestRef.current += 1; // invalidate any in-flight request
    setLoadingExplore(true);
    setExploreError('');
    const timer = setTimeout(() => { loadExploreMovies(); }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exploreQuery, exploreGenre, exploreYear, exploreMinRating, exploreSort]);

  useEffect(() => {
    let cancelled = false;
    apiRequest('/api/filters', { timeout: 15000 })
      .then((data) => {
        if (cancelled) return;
        setFilterOptions({
          genres: Array.isArray(data.genres) ? data.genres : [],
          years: Array.isArray(data.years) ? data.years : [],
          ratings: Array.isArray(data.ratings) ? data.ratings : [],
        });
      })
      .catch(() => { /* filters fall back to defaults; movie loading shows its own error */ });
    return () => { cancelled = true; };
  }, []);

  const clearExploreFilters = () => {
    setExploreQuery('');
    setExploreGenre('');
    setExploreYear('');
    setExploreMinRating('');
    setExploreSort('popularity');
  };

  useEffect(() => {
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    const q = query.trim();
    if (q.length < 2) { setSuggestions([]); setLoadingSuggestions(false); return; }
    suggestTimer.current = setTimeout(async () => {
      setLoadingSuggestions(true);
      try {
        const data = await apiRequest(`/api/search?q=${encodeURIComponent(q)}&limit=8`, { timeout: 12000 });
        setSuggestions(Array.isArray(data.results) ? data.results : []);
      } catch {
        setSuggestions([]);
      } finally {
        setLoadingSuggestions(false);
      }
    }, 250);
    return () => { if (suggestTimer.current) clearTimeout(suggestTimer.current); };
  }, [query]);

  const handleRecommend = async (titleOverride) => {
    const title = (titleOverride ?? query).trim();
    if (!title) {
      setError('Please enter a movie title to get recommendations.');
      setRecommendations([]); setSelectedMovie(null); return;
    }
    setError(''); setLoadingRecommend(true); setShowSuggestions(false);
    try {
      const data = await apiRequest(`/api/recommend/${encodeURIComponent(title)}?limit=5`);
      setSelectedMovie(data.selected_movie || null);
      setRecommendations(Array.isArray(data.recommendations) ? data.recommendations : []);
      setQuery(data.selected_movie?.title || title);
      setTimeout(() => { recommendRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 100);
    } catch (err) {
      const suggestions = Array.isArray(err.payload?.suggestions) ? err.payload.suggestions : [];
      const suggestionText = suggestions.length ? ` Try: ${suggestions.slice(0, 3).join(', ')}.` : '';
      setSelectedMovie(null); setRecommendations([]);
      setError((err.message || 'Something went wrong. Please try again.') + suggestionText);
    } finally { setLoadingRecommend(false); }
  };

  const handleSuggestionClick = (movie) => { setQuery(movie.title); setShowSuggestions(false); handleRecommend(movie.title); };
  const handleExploreSelect = (movie) => { setQuery(movie.title); scrollToSection('home'); handleRecommend(movie.title); };

  const loadMoodMovies = async (moodKey) => {
    setActiveMood(moodKey);
    setLoadingMood(true);
    setMoodError('');
    try {
      const data = await apiRequest(`/api/mood/${encodeURIComponent(moodKey)}?limit=5`);
      setMoodMovies(Array.isArray(data.movies) ? data.movies : []);
    } catch (err) {
      // Backend unavailable: fall back to real explore data already loaded.
      const map = { happy:['Comedy','Family','Animation','Music'], romantic:['Romance','Drama'], sad:['Drama'], thriller:['Thriller','Crime','Mystery'], horror:['Horror','Thriller'], action:['Action','Adventure'], adventure:['Adventure','Fantasy'], comedy:['Comedy'] };
      const wanted = map[moodKey] || [];
      const fallback = exploreMovies.filter(m => (m.genres||[]).some(g => wanted.includes(g))).slice(0, 10);
      setMoodMovies(fallback);
      setMoodError(`${err.message || 'Could not load mood movies from the backend.'}${fallback.length ? ' Showing matching titles already loaded on this page.' : ''}`);
    } finally { setLoadingMood(false); }
  };

  useEffect(() => { loadMoodMovies('happy'); }, []); // initial
  const toggleWatchlist = (movie) => {
    const result = toggleWatchlistItem(watchlist, movie);
    if (!result.changed) {
      setToast('This movie cannot be saved to the watchlist.');
      return;
    }
    setWatchlist(result.items);
    setToast(result.added ? 'Added to watchlist' : 'Removed from watchlist');
  };

  const isFavorite = (movie) =>
    watchlist.some((item) => String(item.id) === String(movie?.id));
  const setMovieRating = (movie, value) => {
    setRatings((prev) => applyMovieRating(prev, movie, value));
    setToast(`You rated ${movie.title} ${value}/5`);
  };
  const getUserRating = (movie) => getMovieRating(ratings, movie);

  const addToCart = (item) => {
    const result = addCartItem(cart, item);
    if (!result.changed) {
      setToast('This item cannot be added to the cart.');
      return;
    }
    setCart(result.items);
    setToast(`${item.name} added to cart`);
    setCartOpen(true);
  };
  const updateQty = (id, delta) => setCart((prev) => updateCartQty(prev, id, delta));
  const removeFromCart = (id) => setCart((prev) => removeCartItem(prev, id));
  const handleClearCart = () => {
    setCart(clearCart());
    setToast('Cart cleared');
  };
  const cartTotal = sumCartItems(cart);
  const cartCount = countCartItems(cart);

  const selectedGenre = selectedMovie?.genre || recommendations[0]?.genre || 'Default';
  const snackPack = getSnacksForGenre(selectedGenre);

  const combos = [
    { id: 'combo-action', name: 'Action Blast Combo', moviePick: 'Action / Adventure', items: ['Classic Burger', 'Loaded Nachos', 'Chilled Cola'], price: 329, image: 'https://images.unsplash.com/photo-1594212699903-ec8a3eca50f5?auto=format&fit=crop&w=800&q=80' },
    { id: 'combo-romance', name: 'Romance Night Combo', moviePick: 'Romance / Drama', items: ['Chocolate Box', 'Strawberry Juice', 'Cupcake'], price: 349, image: 'https://images.unsplash.com/photo-1528712306091-ed0763094c98?auto=format&fit=crop&w=800&q=80' },
    { id: 'combo-horror', name: 'Horror Thrill Combo', moviePick: 'Horror / Thriller', items: ['Buttered Popcorn', 'Spicy Chips', 'Energy Drink'], price: 249, image: 'https://images.unsplash.com/photo-1505686994434-e3cc5abf1330?auto=format&fit=crop&w=800&q=80' },
    { id: 'combo-classic', name: 'Classic Movie Night Combo', moviePick: 'Any genre', items: ['Buttered Popcorn', 'Chilled Cola', 'Chocolate Box'], price: 299, image: 'https://images.unsplash.com/photo-1578849278619-e73505e9610f?auto=format&fit=crop&w=800&q=80' },
    { id: 'combo-family', name: 'Family Fun Combo', moviePick: 'Family / Animation', items: ['Cheese Pizza', 'Ice Cream Sundae', 'Mango Juice'], price: 399, image: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=800&q=80' },
  ];

  return (
    <div className="app">
      <div className="bg-orb orb-a" />
      <div className="bg-orb orb-b" />
      <div className="bg-grid" />

      <header className="navbar">
        <div className="nav-inner">
          <button className="brand" onClick={() => scrollToSection('home')} type="button">
            <span className="brand-icon"><Clapperboard size={22} /></span>
            <span className="brand-text">CineMatch <span className="brand-accent">AI</span></span>
          </button>
          <nav className="nav-links">
            {navItems.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" className={`nav-link ${activeSection === id ? 'active' : ''}`} onClick={() => scrollToSection(id)}>
                <Icon size={16} /><span>{label}</span>
              </button>
            ))}
          </nav>
          <button className="cart-nav-btn" type="button" onClick={() => setCartOpen((v) => !v)} aria-label="Open cart">
            <ShoppingCart size={18} />
            <span>Cart</span>
            {cartCount > 0 && <span className="cart-count">{cartCount}</span>}
          </button>
        </div>
      </header>

      {toast && <div className="toast">{toast}</div>}

      {cartOpen && (
        <div className="cart-drawer">
          <div className="cart-drawer-header">
            <h3><ShoppingCart size={18} /> Your Cart</h3>
            <div className="cart-header-actions">
              {cart.length > 0 && (
                <button type="button" className="cart-clear-btn" onClick={handleClearCart}>
                  <Trash2 size={14} /> Clear
                </button>
              )}
              <button type="button" className="clear-btn" onClick={() => setCartOpen(false)} aria-label="Close cart"><X size={16} /></button>
            </div>
          </div>
          {cart.length === 0 ? (
            <p className="cart-empty">Your cart is empty. Add some movie snacks!</p>
          ) : (
            <>
              <div className="cart-items">
                {cart.map((item) => (
                  <div className="cart-item" key={item.id}>
                    <div className="cart-item-info">
                      <span className="cart-item-name">{item.emoji} {item.name}</span>
                      <span className="cart-item-price">₹{item.price} each</span>
                    </div>
                    <div className="cart-item-controls">
                      <button type="button" onClick={() => updateQty(item.id, -1)} aria-label="Decrease quantity"><Minus size={14} /></button>
                      <span>{item.qty}</span>
                      <button type="button" onClick={() => updateQty(item.id, 1)} aria-label="Increase quantity"><Plus size={14} /></button>
                      <button type="button" className="cart-remove" onClick={() => removeFromCart(item.id)} aria-label="Remove item"><Trash2 size={14} /></button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="cart-footer">
                <div className="cart-total"><span>Total</span><strong>₹{cartTotal}</strong></div>
                <button type="button" className="search-btn cart-checkout" onClick={() => { setToast('Demo cart: checkout not connected to a real store.'); }}>
                  Checkout (Demo)
                </button>
                <p className="cart-note">Sample prices for demo only. No real Blinkit integration.</p>
              </div>
            </>
          )}
        </div>
      )}

      <main>
        <section className="hero" id="home">
          <div className="hero-content">
            <p className="eyebrow"><Sparkles size={14} />AI-powered movie discovery</p>
            <h1 className="hero-title">Discover Your Next<span className="hero-title-gradient"> Favorite Movie</span></h1>
            <p className="hero-subtitle">AI-powered recommendations based on what you love. Search a movie you enjoyed and CineMatch AI will find similar films using content-based machine learning.</p>

            <div className="category-pills" aria-label="Categories">
              <button type="button" className={`category-pill ${activeCategory === 'movies' ? 'active' : ''}`} onClick={() => setActiveCategory('movies')}>
                <Film size={15} />Movies
              </button>
              <button type="button" className={`category-pill ${activeCategory === 'books' ? 'active' : ''}`} onClick={() => setActiveCategory('books')}>
                <BookOpen size={15} />Books
              </button>
            </div>

            {activeCategory === 'books' ? (
              <div className="books-note">
                <div className="books-note-icon"><BookOpen size={22} /></div>
                <div>
                  <h3>Book recommendations coming soon</h3>
                  <p>This workspace currently includes a movie recommendation backend powered by the TMDB 5000 dataset. Switch to <strong>Movies</strong> to get real AI-powered recommendations right now.</p>
                </div>
              </div>
            ) : (
              <div className="search-area" ref={searchWrapRef}>
                <div className="search-bar">
                  <div className="search-input-wrap">
                    <Search size={20} className="search-icon" />
                    <input
                      type="text"
                      className="search-input"
                      placeholder="Search for a movie you love... (e.g., Inception)"
                      value={query}
                      onChange={(e) => { setQuery(e.target.value); setShowSuggestions(true); setError(''); }}
                      onFocus={() => setShowSuggestions(true)}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleRecommend(); if (e.key === 'Escape') setShowSuggestions(false); }}
                      aria-label="Movie title"
                      autoComplete="off"
                    />
                    {query ? (
                      <button type="button" className="clear-btn" onClick={() => { setQuery(''); setSuggestions([]); setError(''); }} aria-label="Clear search">
                        <X size={16} />
                      </button>
                    ) : null}
                  </div>
                  <button type="button" className="search-btn" onClick={() => handleRecommend()} disabled={loadingRecommend}>
                    {loadingRecommend ? (<><LoaderCircle size={18} className="spin" />Finding...</>) : (<><Sparkles size={18} />Find Similar Movies</>)}
                  </button>
                </div>

                {showSuggestions && (query.trim().length >= 2 || loadingSuggestions) && (
                  <div className="suggestions-dropdown">
                    {loadingSuggestions ? (
                      <div className="suggestion-item muted"><LoaderCircle size={15} className="spin" />Searching titles...</div>
                    ) : suggestions.length > 0 ? (
                      suggestions.map((movie) => (
                        <button key={`${movie.id}-${movie.title}`} type="button" className="suggestion-item" onClick={() => handleSuggestionClick(movie)}>
                          <Film size={15} className="suggestion-icon" />
                          <span className="suggestion-title">{movie.title}</span>
                          <span className="suggestion-meta">{movie.year || '—'} {movie.genre ? `· ${movie.genre}` : ''}</span>
                        </button>
                      ))
                    ) : (
                      <div className="suggestion-item muted">No matching titles found in the TMDB 5000 dataset.</div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="hero-stats">
              <div className="stat"><span className="stat-value">4800+</span><span className="stat-label">Movies</span></div>
              <div className="stat-divider" />
              <div className="stat"><span className="stat-value">TF-IDF</span><span className="stat-label">ML matching</span></div>
              <div className="stat-divider" />
              <div className="stat"><span className="stat-value">5</span><span className="stat-label">Smart picks</span></div>
            </div>
          </div>
        </section>

        <section className="section recommendations-section" ref={recommendRef}>
          <div className="section-inner">
            <div className="section-header">
              <div>
                <p className="section-kicker">Your recommendations</p>
                <h2 className="section-title">
                  {selectedMovie ? (<>Because you liked <span className="title-highlight">{selectedMovie.title}</span></>) : ('Find movies you’ll love')}
                </h2>
                <p className="section-subtitle">
                  {selectedMovie ? 'Here are 5 similar movies picked by our content-based recommendation engine.' : 'Search for a movie above to get personalized, AI-powered recommendations.'}
                </p>
              </div>
            </div>

            {error && (
              <div className="message-card error-card" role="alert">
                <div className="message-icon">!</div>
                <div>
                  <h4>Couldn’t get recommendations</h4>
                  <p>{error}</p>
                  <p className="error-hint">Tip: Search by movie title from the TMDB 5000 dataset (e.g., Avatar, Inception, The Dark Knight). Actor-name searches like "Suriya" may not exist in this dataset.</p>
                </div>
              </div>
            )}

            {loadingRecommend && (
              <div className="loading-state">
                <div className="loading-orb"><LoaderCircle size={34} className="spin" /></div>
                <h3>Finding your perfect matches...</h3>
                <p>Analyzing genres, story, cast, and director to pick similar movies.</p>
                <div className="loading-cards">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div className="skeleton-card" key={i}><div className="skeleton-poster" /><div className="skeleton-lines"><div className="skeleton-line short" /><div className="skeleton-line" /><div className="skeleton-line tiny" /></div></div>
                  ))}
                </div>
              </div>
            )}

            {!loadingRecommend && !error && hasResults && (
              <div className="recommendations-grid">
                {recommendations.map((movie) => (
                  <MovieCard
                    key={`${movie.id}-${movie.title}`}
                    movie={movie}
                    onSelect={handleExploreSelect}
                    badge={movie.similarity ? `${movie.similarity}% match` : null}
                    isFavorite={isFavorite(movie)}
                    onToggleFavorite={toggleWatchlist}
                    rating={getUserRating(movie)}
                    onRate={setMovieRating}
                  />
                ))}
              </div>
            )}

            {!loadingRecommend && !error && !hasResults && (
              <div className="empty-state">
                <div className="empty-icon">{selectedMovie ? <Search size={30} /> : <Film size={30} />}</div>
                {selectedMovie ? (
                  <>
                    <h3>No similar movies found</h3>
                    <p>We couldn&apos;t find other movies similar to <strong>{selectedMovie.title}</strong> in the dataset. Try another title.</p>
                  </>
                ) : (
                  <>
                    <h3>Ready when you are</h3>
                    <p>
                      Type a movie title like <button type="button" className="inline-suggestion" onClick={() => { setQuery('Avatar'); handleRecommend('Avatar'); }}>Avatar</button>,{' '}
                      <button type="button" className="inline-suggestion" onClick={() => { setQuery('The Dark Knight'); handleRecommend('The Dark Knight'); }}>The Dark Knight</button>, or{' '}
                      <button type="button" className="inline-suggestion" onClick={() => { setQuery('Inception'); handleRecommend('Inception'); }}>Inception</button> to see similar picks.
                    </p>
                  </>
                )}
              </div>
            )}
          </div>
        </section>

        <section className="section mood-section" id="mood">
          <div className="section-inner">
            <div className="section-header">
              <div>
                <p className="section-kicker">Mood-based finder</p>
                <h2 className="section-title">Pick a mood, get movies</h2>
                <p className="section-subtitle">Pick how you feel and we&apos;ll rank the Top 5 movies from the TMDB 5000 dataset using genre matching and TF-IDF text similarity.</p>
              </div>
            </div>
            <div className="mood-pills">
              {MOODS.map(({ key, label, icon: Icon }) => (
                <button key={key} type="button" className={`mood-pill ${activeMood === key ? 'active' : ''}`} onClick={() => loadMoodMovies(key)}>
                  <Icon size={15} /><span>{label}</span>
                </button>
              ))}
            </div>
            {moodError && (
              <div className="message-card info-card">
                <div className="message-icon info">i</div>
                <div>
                  <h4>Couldn&apos;t load mood movies</h4>
                  <p>{moodError}</p>
                  <button type="button" className="search-btn retry-btn" onClick={() => loadMoodMovies(activeMood)}>
                    <RefreshCw size={15} /> Retry
                  </button>
                </div>
              </div>
            )}
            {loadingMood ? (
              <div className="explore-loading"><LoaderCircle size={22} className="spin" /><span>Finding {activeMood} movies...</span></div>
            ) : moodMovies.length === 0 ? (
              !moodError && (
                <div className="empty-state">
                  <div className="empty-icon"><Smile size={30} /></div>
                  <h3>No movies for this mood</h3>
                  <p>The dataset didn&apos;t return any movies for &quot;{activeMood}&quot;. Try another mood.</p>
                </div>
              )
            ) : (
              <div className="recommendations-grid explore-grid">
                {moodMovies.map((movie) => (
                  <MovieCard
                    key={`mood-${movie.id}-${movie.title}`}
                    movie={movie}
                    onSelect={handleExploreSelect}
                    badge={movie.similarity ? `${movie.similarity}% match` : null}
                    isFavorite={isFavorite(movie)}
                    onToggleFavorite={toggleWatchlist}
                    rating={getUserRating(movie)}
                    onRate={setMovieRating}
                  />
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="section explore-section" id="explore">
          <div className="section-inner">
            <div className="section-header row">
              <div>
                <p className="section-kicker">Explore</p>
                <h2 className="section-title">Browse the movie dataset</h2>
                <p className="section-subtitle">Search by title and combine genre, release year, and rating filters. Click any movie to get similar recommendations.</p>
              </div>
            </div>

            <div className="explore-controls">
              <label className="explore-search">
                <Search size={17} />
                <input
                  type="search"
                  value={exploreQuery}
                  onChange={(e) => setExploreQuery(e.target.value)}
                  placeholder="Search movie titles..."
                  aria-label="Search movies by title"
                />
              </label>

              <select
                className="explore-select"
                value={exploreGenre}
                onChange={(e) => setExploreGenre(e.target.value)}
                aria-label="Filter by genre"
              >
                <option value="">All genres</option>
                {filterOptions.genres.map((genre) => (
                  <option key={genre} value={genre}>{genre}</option>
                ))}
              </select>

              <select
                className="explore-select"
                value={exploreYear}
                onChange={(e) => setExploreYear(e.target.value)}
                aria-label="Filter by release year"
              >
                <option value="">All years</option>
                {filterOptions.years.map((year) => (
                  <option key={year} value={year}>{year}</option>
                ))}
              </select>

              <select
                className="explore-select"
                value={exploreMinRating}
                onChange={(e) => setExploreMinRating(e.target.value)}
                aria-label="Filter by minimum rating"
              >
                <option value="">Any rating</option>
                {(filterOptions.ratings.length ? filterOptions.ratings : [5, 6, 7, 8, 9])
                  .filter((value) => value > 0)
                  .map((value) => (
                    <option key={value} value={value}>{value}+ stars</option>
                  ))}
              </select>

              <select
                className="explore-select"
                value={exploreSort}
                onChange={(e) => setExploreSort(e.target.value)}
                aria-label="Sort movies"
              >
                <option value="popularity">Sort: Popularity</option>
                <option value="year">Sort: Release year</option>
                <option value="rating">Sort: Rating</option>
              </select>

              <button
                type="button"
                className="clear-filters-btn"
                onClick={clearExploreFilters}
                disabled={!hasActiveFilters}
              >
                <X size={15} /> Clear filters
              </button>
            </div>

            <div className="explore-meta">
              {loadingExplore
                ? 'Searching the TMDB 5000 dataset...'
                : exploreError
                  ? 'Movie search unavailable.'
                  : `${exploreTotal} movie${exploreTotal === 1 ? '' : 's'} found`}
            </div>

            {exploreError && !loadingExplore && (
              <div className="message-card info-card" role="alert">
                <div className="message-icon info">i</div>
                <div>
                  <h4>Couldn&apos;t load movies from the backend</h4>
                  <p>{exploreError}</p>
                  <button type="button" className="search-btn retry-btn" onClick={loadExploreMovies}>
                    <RefreshCw size={15} /> Retry
                  </button>
                </div>
              </div>
            )}
            {loadingExplore ? (
              <div className="explore-loading"><LoaderCircle size={22} className="spin" /><span>Loading movies...</span></div>
            ) : exploreError ? null : exploreMovies.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon"><Search size={30} /></div>
                <h3>{hasActiveFilters ? 'No movies match these filters' : 'No movies to show yet'}</h3>
                <p>
                  {hasActiveFilters
                    ? 'Try a different title, genre, year, or rating combination.'
                    : 'The backend returned an empty movie list. Check that the TMDB CSV files are in backend/data/.'}
                </p>
                {hasActiveFilters && (
                  <button type="button" className="search-btn retry-btn" onClick={clearExploreFilters}>
                    <X size={15} /> Clear all filters
                  </button>
                )}
              </div>
            ) : (
              <div className="recommendations-grid explore-grid">
                {exploreMovies.map((movie) => (
                  <MovieCard
                    key={`explore-${movie.id}-${movie.title}`}
                    movie={movie}
                    onSelect={handleExploreSelect}
                    isFavorite={isFavorite(movie)}
                    onToggleFavorite={toggleWatchlist}
                    rating={getUserRating(movie)}
                    onRate={setMovieRating}
                  />
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="section snacks-section" id="snacks">
          <div className="section-inner">
            <div className="section-header row">
              <div>
                <p className="section-kicker">Movie night snacks</p>
                <h2 className="section-title">Perfect bites for your movie</h2>
                <p className="section-subtitle">
                  Snack picks matched to <span className="title-highlight">{snackPack.label}</span> vibes {selectedMovie ? <>for <strong>{selectedMovie.title}</strong></> : '(pick a movie for a tailored combo)'}.
                  <span className="muted-note"> Demo UI only — no real Blinkit integration.</span>
                </p>
              </div>
              <div className="cart-summary-pill">
                <ShoppingCart size={16} />
                <span>{cartCount} items</span>
                <strong>₹{cartTotal}</strong>
              </div>
            </div>

            <div className="snack-grid">
              {snackPack.items.map((item) => (
                <div className="snack-card" key={item.id}>
                  <div className="snack-image-wrap">
                    <img src={item.image} alt={item.name} className="snack-image" loading="lazy" onError={(e) => { e.currentTarget.src = POSTER_FALLBACK; }} />
                    <span className="snack-emoji">{item.emoji}</span>
                  </div>
                  <div className="snack-body">
                    <p className="snack-note">{item.note}</p>
                    <h3 className="snack-name">{item.name}</h3>
                    <div className="snack-bottom">
                      <span className="snack-price">₹{item.price}</span>
                      <button type="button" className="add-cart-btn" onClick={() => addToCart(item)}>
                        <Plus size={15} /> Add to Cart
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="combo-block">
              <div className="combo-header">
                <h3>Movie Night Combos</h3>
                <p>Curated movie + snacks + drinks combos (sample prices).</p>
              </div>
              <div className="combo-grid">
                {combos.map((combo) => (
                  <div className="combo-card" key={combo.id}>
                    <div className="combo-image-wrap">
                      <img src={combo.image} alt={combo.name} className="combo-image" loading="lazy" onError={(e) => { e.currentTarget.src = POSTER_FALLBACK; }} />
                    </div>
                    <div className="combo-body">
                      <p className="combo-pick">{combo.moviePick}</p>
                      <h4>{combo.name}</h4>
                      <p className="combo-items">{combo.items.join(' • ')}</p>
                      <div className="snack-bottom">
                        <span className="snack-price">₹{combo.price}</span>
                        <button type="button" className="add-cart-btn secondary" onClick={() => addToCart({ id: combo.id, name: combo.name, price: combo.price, emoji: '🎬', note: combo.moviePick, image: combo.image })}>
                          <Plus size={15} /> Add Combo
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="section watchlist-section" id="watchlist">
          <div className="section-inner">
            <div className="section-header">
              <div>
                <p className="section-kicker">Your watchlist</p>
                <h2 className="section-title">Saved for later</h2>
                <p className="section-subtitle">Movies you’ve favorited are saved in your browser (localStorage).</p>
              </div>
            </div>
            {watchlist.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon"><Heart size={30} /></div>
                <h3>No favorites yet</h3>
                <p>Tap the heart icon on any movie card to save it here.</p>
              </div>
            ) : (
              <div className="recommendations-grid explore-grid">
                {watchlist.map((movie) => (
                  <MovieCard
                    key={`watch-${movie.id}-${movie.title}`}
                    movie={movie}
                    onSelect={handleExploreSelect}
                    isFavorite={true}
                    onToggleFavorite={toggleWatchlist}
                    rating={getUserRating(movie)}
                    onRate={setMovieRating}
                  />
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="section about-section" id="about">
          <div className="section-inner about-inner">
            <div className="about-card">
              <p className="section-kicker">About CineMatch AI</p>
              <h2 className="section-title">How it works</h2>
              <p className="about-text">
                CineMatch AI is a content-based movie recommendation system built with React, Flask, and machine learning. It combines movie metadata like overview, genres, cast, and director from the TMDB 5000 dataset, converts it into TF-IDF vectors, and uses cosine similarity to find the most similar movies.
              </p>
              <div className="about-features">
                <div className="about-feature"><div className="about-feature-icon"><Search size={18} /></div><div><h4>Smart search</h4><p>Search 4800+ movie titles with partial, case-insensitive matching.</p></div></div>
                <div className="about-feature"><div className="about-feature-icon"><Sparkles size={18} /></div><div><h4>AI recommendations</h4><p>Get 5 similar movies using TF-IDF and cosine similarity.</p></div></div>
                <div className="about-feature"><div className="about-feature-icon"><Heart size={18} /></div><div><h4>Watchlist & ratings</h4><p>Save favorites and rate movies (stored locally in your browser).</p></div></div>
              </div>
            </div>
            <div className="about-side">
              <div className="about-side-card">
                <h3>Tech stack</h3>
                <ul className="stack-list">
                  <li><span>Frontend</span><strong>React + Vite</strong></li>
                  <li><span>Backend</span><strong>Python Flask</strong></li>
                  <li><span>ML</span><strong>TF-IDF + Cosine Similarity</strong></li>
                  <li><span>Data</span><strong>TMDB 5000 Movies</strong></li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <div className="footer-brand"><Clapperboard size={18} /><span>CineMatch AI</span></div>
          <p>Built with React, Flask, and Machine Learning. Movie data from TMDB 5000 dataset.</p>
        </div>
      </footer>
    </div>
  );
}


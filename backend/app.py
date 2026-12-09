import ast
import hashlib
import json
import os
import re
import time
import traceback
from pathlib import Path

import joblib
import pandas as pd
from flask import Flask, jsonify, request
from flask_cors import CORS
from werkzeug.exceptions import HTTPException

app = Flask(__name__)

# Allow the Vite dev server (and any local origin) to call the API.
CORS(app, resources={r"/api/*": {"origins": "*"}})

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
CACHE_DIR = BASE_DIR / ".cache"

# Bump when the preprocessing/tag format changes so stale caches are ignored.
CACHE_VERSION = 3

TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w500"

MOVIE_COLUMNS = {
    "id",
    "title",
    "overview",
    "genres",
    "keywords",
    "vote_average",
    "release_date",
    "popularity",
    "poster_path",
}
CREDIT_COLUMNS = {"movie_id", "id", "title", "cast", "crew"}

movies_df = None
tfidf_matrix = None
vectorizer = None
title_to_index = {}
dataset_error = None
filter_options = {"genres": [], "years": []}


def _build_filter_options(df):
    """Collect real genre/year options from the dataset for the Explore filters."""
    genres = set()
    for genre_list in df["genres_list"]:
        if isinstance(genre_list, list):
            for genre in genre_list:
                if isinstance(genre, str) and genre.strip():
                    genres.add(genre.strip())
    years = set()
    for value in df["release_date"]:
        if isinstance(value, str) and len(value) >= 4 and value[:4].isdigit():
            years.add(int(value[:4]))
    return {
        "genres": sorted(genres, key=str.lower),
        "years": sorted(years, reverse=True),
    }


def _is_missing(value):
    try:
        return value is None or (not isinstance(value, (list, dict)) and pd.isna(value))
    except (TypeError, ValueError):
        return False


def _parse_json_list(value):
    """Parse a JSON-like TMDB column into a Python list (JSON first, then ast)."""
    if _is_missing(value) or not isinstance(value, str):
        return []
    text = value.strip()
    if not text or text in ("[]", "nan", "None"):
        return []
    try:
        parsed = json.loads(text)
    except (ValueError, TypeError):
        try:
            parsed = ast.literal_eval(text)
        except (ValueError, SyntaxError):
            return []
    return parsed if isinstance(parsed, list) else []


def _extract_names(items, limit=None):
    """Extract non-empty 'name' fields from a list of dicts."""
    names = []
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            continue
        name = item.get("name")
        if isinstance(name, str) and name.strip():
            names.append(name.strip())
    if limit is not None:
        return names[:limit]
    return names


def _extract_director(crew_items):
    """Extract director name(s) from a crew list."""
    directors = []
    for item in crew_items if isinstance(crew_items, list) else []:
        if not isinstance(item, dict):
            continue
        if item.get("job") == "Director":
            name = item.get("name")
            if isinstance(name, str) and name.strip():
                directors.append(name.strip())
    return directors


def _normalize_token(value):
    """Lowercase and remove spaces so multi-word tags become single tokens."""
    if not isinstance(value, str):
        return ""
    return value.strip().lower().replace(" ", "")


def _clean_text(value):
    if not isinstance(value, str):
        return ""
    return " ".join(value.replace("\n", " ").replace("\r", " ").split()).strip()


def _find_csv(filename):
    """Find a dataset CSV in common locations."""
    candidates = [
        DATA_DIR / filename,
        BASE_DIR / filename,
        BASE_DIR.parent / filename,
        BASE_DIR.parent / "data" / filename,
    ]
    for path in candidates:
        if path.exists():
            return path
    return None


def _require_datasets():
    movies_path = _find_csv("tmdb_5000_movies.csv")
    credits_path = _find_csv("tmdb_5000_credits.csv")

    missing = []
    if not movies_path:
        missing.append("tmdb_5000_movies.csv")
    if not credits_path:
        missing.append("tmdb_5000_credits.csv")
    if missing:
        raise FileNotFoundError(
            "Missing dataset file(s): "
            + ", ".join(missing)
            + ". Place them in backend/data/."
        )
    return movies_path, credits_path


def _load_datasets(movies_path, credits_path):
    """Load, merge and feature-engineer the TMDB 5000 datasets."""
    movies = pd.read_csv(movies_path, usecols=lambda c: c in MOVIE_COLUMNS)
    credits = pd.read_csv(credits_path, usecols=lambda c: c in CREDIT_COLUMNS)

    # TMDB credits use movie_id while movies use id.
    if "movie_id" in credits.columns:
        credits = credits.rename(columns={"movie_id": "id"})

    # Keep a single title column (from movies) to avoid suffix collisions.
    if "title" in credits.columns:
        credits = credits.drop(columns=["title"])

    merged = movies.merge(credits, on="id", how="inner")

    # Handle missing / absent columns.
    defaults = {
        "title": "",
        "overview": "",
        "genres": "[]",
        "keywords": "[]",
        "cast": "[]",
        "crew": "[]",
        "vote_average": 0.0,
        "release_date": "",
    }
    for column, default in defaults.items():
        if column not in merged.columns:
            merged[column] = default

    merged["title"] = merged["title"].fillna("").astype(str).str.strip()
    merged["overview"] = merged["overview"].fillna("").astype(str)
    merged["genres"] = merged["genres"].fillna("[]")
    merged["keywords"] = merged["keywords"].fillna("[]")
    merged["cast"] = merged["cast"].fillna("[]")
    merged["crew"] = merged["crew"].fillna("[]")
    merged["vote_average"] = pd.to_numeric(
        merged["vote_average"], errors="coerce"
    ).fillna(0.0)
    merged["release_date"] = merged["release_date"].fillna("").astype(str)

    # Drop rows without a title and de-duplicate titles.
    merged = merged[merged["title"] != ""].copy()
    if "popularity" in merged.columns:
        merged["popularity"] = pd.to_numeric(
            merged["popularity"], errors="coerce"
        ).fillna(0.0)
        merged = merged.sort_values(
            ["popularity", "vote_average"], ascending=False
        )
    else:
        merged = merged.sort_values(["vote_average"], ascending=False)
    merged = merged.drop_duplicates(subset=["title"], keep="first")

    # Parse structured TMDB columns.
    merged["genres_list"] = merged["genres"].map(_parse_json_list).map(_extract_names)
    merged["keywords_list"] = (
        merged["keywords"].map(_parse_json_list).map(lambda x: _extract_names(x, limit=10))
    )
    merged["cast_list"] = (
        merged["cast"].map(_parse_json_list).map(lambda x: _extract_names(x, limit=5))
    )
    merged["director_list"] = merged["crew"].map(_parse_json_list).map(_extract_director)

    def build_tags(row):
        """Combine overview + genres + keywords + cast + director + title."""
        overview_tokens = [
            _normalize_token(word)
            for word in _clean_text(row.get("overview", "")).split()
        ]
        genre_tokens = [_normalize_token(g) for g in row.get("genres_list", []) if g]
        keyword_tokens = [_normalize_token(k) for k in row.get("keywords_list", []) if k]
        cast_tokens = [_normalize_token(c) for c in row.get("cast_list", []) if c]
        director_tokens = [_normalize_token(d) for d in row.get("director_list", []) if d]
        title_tokens = [
            _normalize_token(t) for t in _clean_text(row.get("title", "")).split() if t
        ]
        tokens = (
            overview_tokens
            + genre_tokens
            + keyword_tokens
            + cast_tokens
            + director_tokens
            + title_tokens
        )
        return " ".join([t for t in tokens if t])

    merged["tags"] = merged.apply(build_tags, axis=1)
    merged["tags"] = merged["tags"].replace("", "movie")

    # Stable ordering so cached index-based lookups stay valid.
    merged = merged.sort_values("title").reset_index(drop=True)
    return merged


def _build_model(df):
    """Fit TF-IDF on the combined text feature."""
    from sklearn.feature_extraction.text import TfidfVectorizer

    tfidf = TfidfVectorizer(max_features=10000, stop_words="english")
    matrix = tfidf.fit_transform(df["tags"])
    return tfidf, matrix


def _signature(movies_path, credits_path):
    digest = hashlib.md5()
    digest.update(f"v{CACHE_VERSION}|".encode("utf-8"))
    for path in (movies_path, credits_path):
        stat = path.stat()
        digest.update(
            f"{path.name}|{stat.st_size}|{int(stat.st_mtime)}|".encode("utf-8")
        )
    return digest.hexdigest()[:16]


def _cleanup_cache(keep_path):
    if not CACHE_DIR.exists():
        return
    for path in CACHE_DIR.glob("model-*.joblib"):
        if path != keep_path:
            try:
                path.unlink()
            except OSError:
                pass


def _format_movie(row):
    """Format a dataframe row for API responses."""
    genres = row.get("genres_list", [])
    if not isinstance(genres, list):
        genres = []
    keywords = row.get("keywords_list", [])
    if not isinstance(keywords, list):
        keywords = []

    release_date = row.get("release_date", "")
    year = release_date[:4] if isinstance(release_date, str) and len(release_date) >= 4 else ""

    raw_id = row.get("id")
    try:
        movie_id = int(raw_id) if not _is_missing(raw_id) else None
    except (TypeError, ValueError):
        movie_id = None

    # The Kaggle TMDB 5000 CSV has no poster_path column, but support it if added.
    poster_path = row.get("poster_path")
    if not isinstance(poster_path, str) or not poster_path.strip():
        poster_path = None
    else:
        poster_path = poster_path.strip()
    poster = f"{TMDB_IMAGE_BASE}{poster_path}" if poster_path else None

    try:
        rating = round(float(row.get("vote_average", 0.0)), 1)
    except (TypeError, ValueError):
        rating = 0.0

    return {
        "id": movie_id,
        "title": row.get("title", ""),
        "genres": genres,
        "genre": ", ".join(genres[:3]) if genres else "Unknown",
        "keywords": keywords[:8],
        "rating": rating,
        "year": year,
        "overview": _clean_text(row.get("overview", "")),
        "director": (
            ", ".join(row.get("director_list", [])[:2])
            if isinstance(row.get("director_list"), list)
            else ""
        ),
        "poster_path": poster_path,
        "poster": poster,
    }


def _normalize_title_key(value):
    """Lowercase a title and drop a trailing release year, e.g. 'Avatar (2009)'."""
    key = _clean_text(value).lower()
    key = re.sub(r"\(\s*(?:19|20)\d{2}\s*\)\s*$", "", key)
    return key.strip()


def _get_title_index(title):
    """Find a movie by exact title, then prefix/contains match (case-insensitive)."""
    if not title:
        return None
    key = _normalize_title_key(title)
    if not key:
        return None
    if key in title_to_index:
        return title_to_index[key]

    # 'dark knight' -> 'the dark knight'
    contains = [t for t in title_to_index.keys() if key in t]
    if contains:
        contains.sort(key=lambda t: (len(t), t))
        return title_to_index[contains[0]]
    return None


def _suggest_titles(title, limit=5):
    """Suggest similar titles for invalid/unknown searches."""
    titles = movies_df["title"].tolist() if movies_df is not None else []
    query = (title or "").strip().lower()
    if not query:
        return []

    suggestions = []
    # 1) Direct substring matches.
    for candidate in titles:
        if query in candidate.lower() and candidate not in suggestions:
            suggestions.append(candidate)
        if len(suggestions) >= limit:
            return suggestions

    # 2) Fuzzy matches (std-lib difflib, no extra dependency).
    import difflib

    for candidate in difflib.get_close_matches(title, titles, n=limit, cutoff=0.45):
        if candidate not in suggestions:
            suggestions.append(candidate)
        if len(suggestions) >= limit:
            break
    return suggestions


def initialize(force_rebuild=False):
    """Load/prepare the dataset and TF-IDF model (cached to backend/.cache)."""
    global movies_df, tfidf_matrix, vectorizer, title_to_index, dataset_error, filter_options

    started = time.time()
    try:
        movies_path, credits_path = _require_datasets()
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        cache_file = CACHE_DIR / f"model-{_signature(movies_path, credits_path)}.joblib"

        loaded = False
        if cache_file.exists() and not force_rebuild:
            try:
                bundle = joblib.load(cache_file)
                movies_df = bundle["movies_df"]
                vectorizer = bundle["vectorizer"]
                tfidf_matrix = bundle["tfidf_matrix"]
                loaded = True
                print(f"Loaded cached model from {cache_file.name}.")
            except Exception as exc:  # Corrupted/incompatible cache: rebuild.
                print(f"Cache could not be loaded ({exc}); rebuilding model.")
                movies_df = None

        if not loaded:
            df = _load_datasets(movies_path, credits_path)
            vec, matrix = _build_model(df)
            movies_df = df
            vectorizer = vec
            tfidf_matrix = matrix
            try:
                joblib.dump(
                    {
                        "movies_df": movies_df,
                        "vectorizer": vectorizer,
                        "tfidf_matrix": tfidf_matrix,
                    },
                    cache_file,
                    compress=3,
                )
                print(f"Saved model cache to {cache_file.name}.")
            except Exception as exc:
                print(f"Warning: could not write model cache: {exc}")

        _cleanup_cache(cache_file)
        title_to_index = {}
        for idx, title in enumerate(movies_df["title"].tolist()):
            for key in (title.lower(), _normalize_title_key(title)):
                if key:
                    title_to_index.setdefault(key, idx)
        filter_options = _build_filter_options(movies_df)
        dataset_error = None
        print(
            f"Loaded {len(movies_df)} movies and built TF-IDF model "
            f"({tfidf_matrix.shape[0]} x {tfidf_matrix.shape[1]}) "
            f"in {time.time() - started:.1f}s."
        )
    except Exception as exc:
        dataset_error = str(exc)
        print(f"Startup error while loading data: {exc}")


@app.route("/api/health")
def health():
    ready = movies_df is not None and tfidf_matrix is not None
    payload = {
        "status": "ok" if ready else "error",
        "movies_loaded": 0 if movies_df is None else len(movies_df),
        "model_ready": tfidf_matrix is not None,
        "dataset_error": dataset_error,
    }
    return jsonify(payload), (200 if ready else 503)


@app.route("/api/filters")
def get_filters():
    if movies_df is None:
        return jsonify({"error": dataset_error or "Dataset not loaded."}), 503
    return jsonify({
        "genres": filter_options["genres"],
        "years": filter_options["years"],
        "ratings": [0, 5, 6, 7, 8, 9],
        "sorting": ["popularity", "year", "rating"],
    })


@app.route("/api/movies")
def get_movies():
    if movies_df is None:
        return jsonify({"error": dataset_error or "Dataset not loaded."}), 503

    limit = request.args.get("limit", default=12, type=int)
    limit = max(1, min(limit, 100))

    query = (request.args.get("q") or "").strip()
    genre = (request.args.get("genre") or "").strip()
    year = (request.args.get("year") or "").strip()
    min_rating = request.args.get("min_rating", default=0, type=float)
    sort = (request.args.get("sort") or "popularity").strip().lower()

    df = movies_df.copy()
    df["popularity"] = pd.to_numeric(df["popularity"], errors="coerce").fillna(0.0)
    df["vote_average"] = pd.to_numeric(df["vote_average"], errors="coerce").fillna(0.0)

    # Apply all filters together (real dataset only).
    if query:
        df = df[df["title"].str.contains(query, case=False, na=False, regex=False)]

    if genre:
        wanted = genre.lower()
        # Explicit bool dtype keeps row filtering correct even when the result is empty.
        genre_mask = pd.Series(
            [
                isinstance(genres, list)
                and any(str(item).lower() == wanted for item in genres)
                for genres in df["genres_list"]
            ],
            index=df.index,
            dtype=bool,
        )
        df = df[genre_mask]

    if year:
        df = df[df["release_date"].astype(str).str[:4] == year]

    if min_rating and min_rating > 0:
        df = df[df["vote_average"] >= float(min_rating)]

    if sort == "year":
        df = df.sort_values(
            ["release_date", "vote_average", "popularity"], ascending=False
        )
    elif sort == "rating":
        df = df.sort_values(
            ["vote_average", "popularity", "release_date"], ascending=False
        )
    else:
        df = df.sort_values(
            ["popularity", "vote_average", "release_date"], ascending=False
        )

    total = int(len(df))
    results = [_format_movie(row) for _, row in df.head(limit).iterrows()]
    return jsonify({
        "movies": results,
        "count": len(results),
        "total": total,
        "filters": {
            "q": query,
            "genre": genre,
            "year": year,
            "min_rating": min_rating or 0,
            "sort": sort,
        },
    })


@app.route("/api/search")
def search_movies():
    if movies_df is None:
        return jsonify({"error": dataset_error or "Dataset not loaded."}), 503

    query = (request.args.get("q") or "").strip().lower()
    limit = request.args.get("limit", default=8, type=int)
    limit = max(1, min(limit, 20))

    if not query:
        return jsonify({"results": [], "count": 0})

    titles = movies_df["title"].tolist()
    starts = [t for t in titles if t.lower().startswith(query)]
    contains = [t for t in titles if query in t.lower() and t not in starts]

    starts.sort(key=lambda t: (len(t), t.lower()))
    contains.sort(key=lambda t: (len(t), t.lower()))

    matched = (starts + contains)[:limit]
    results = []
    for title in matched:
        idx = title_to_index.get(title.lower())
        if idx is not None:
            results.append(_format_movie(movies_df.iloc[idx]))
    return jsonify({"results": results, "count": len(results)})


# Each mood maps to relevant genres plus text features used for TF-IDF ranking.
MOOD_PROFILES = {
    "happy": {
        "genres": ["Comedy", "Family", "Animation", "Music", "Adventure"],
        "terms": [
            "happy", "funny", "joy", "feel good", "friendship", "celebration",
            "laugh", "cheerful", "heartwarming", "playful", "music", "dancing",
        ],
    },
    "romantic": {
        "genres": ["Romance", "Drama"],
        "terms": [
            "love", "romance", "romantic", "relationship", "wedding", "kiss",
            "couple", "heart", "passion", "date", "affair", "marriage",
        ],
    },
    "sad": {
        "genres": ["Drama", "Romance"],
        "terms": [
            "sad", "loss", "grief", "tragedy", "tears", "emotional",
            "heartbreak", "death", "melancholy", "struggle", "loneliness",
        ],
    },
    "thriller": {
        "genres": ["Thriller", "Crime", "Mystery"],
        "terms": [
            "thriller", "suspense", "mystery", "murder", "detective", "crime",
            "investigation", "conspiracy", "tension", "chase", "secret",
        ],
    },
    "horror": {
        "genres": ["Horror", "Thriller"],
        "terms": [
            "horror", "scary", "ghost", "demon", "supernatural", "haunted",
            "blood", "terror", "monster", "nightmare", "evil", "killer",
        ],
    },
    "action": {
        "genres": ["Action", "Adventure"],
        "terms": [
            "action", "fight", "battle", "explosion", "hero", "mission",
            "war", "weapon", "chase", "revenge", "agent", "soldier",
        ],
    },
    "adventure": {
        "genres": ["Adventure", "Fantasy", "Action"],
        "terms": [
            "adventure", "journey", "quest", "explore", "fantasy", "magic",
            "treasure", "world", "escape", "discovery", "island", "expedition",
        ],
    },
    "comedy": {
        "genres": ["Comedy", "Family"],
        "terms": [
            "comedy", "funny", "humor", "laugh", "satire", "parody", "joke",
            "silly", "witty", "friends", "quirky", "hilarious",
        ],
    },
}


def _mood_genres(mood_key):
    profile = MOOD_PROFILES.get(mood_key)
    return profile["genres"] if profile else None


def _rank_mood_movies(mood_key, limit):
    """Rank real dataset movies for a mood using genre match + TF-IDF similarity."""
    profile = MOOD_PROFILES[mood_key]
    genre_set = {genre.lower() for genre in profile["genres"]}

    def genre_match(genres):
        if not isinstance(genres, list):
            return False
        return any(str(genre).lower() in genre_set for genre in genres)

    candidates = movies_df[movies_df["genres_list"].map(genre_match)]
    if candidates.empty:
        # Never invent data: fall back to the full dataset ranked by text features.
        candidates = movies_df

    profile_text = " ".join(
        [_normalize_token(mood_key)]
        + [_normalize_token(genre) for genre in profile["genres"]]
        + [_normalize_token(term) for term in profile["terms"]]
    )

    from sklearn.metrics.pairwise import cosine_similarity

    mood_vector = vectorizer.transform([profile_text])
    candidate_rows = candidates.index.to_numpy()
    scores = cosine_similarity(mood_vector, tfidf_matrix[candidate_rows]).ravel()

    ranked = candidates.copy()
    ranked["mood_score"] = scores
    sort_columns = ["mood_score"]
    if "vote_average" in ranked.columns:
        sort_columns.append("vote_average")
    if "popularity" in ranked.columns:
        sort_columns.append("popularity")
    ranked = ranked.sort_values(sort_columns, ascending=False)

    results = []
    for _, row in ranked.head(limit).iterrows():
        movie = _format_movie(row)
        movie["similarity"] = round(float(row["mood_score"]) * 100, 1)
        results.append(movie)
    return results


@app.route("/api/mood/<mood>")
def mood_movies(mood):
    if movies_df is None or tfidf_matrix is None or vectorizer is None:
        return jsonify({"error": dataset_error or "Recommendation model not loaded."}), 503

    mood_key = (mood or "").strip().lower()
    profile = MOOD_PROFILES.get(mood_key)
    if not profile:
        return jsonify({
            "error": f"Unknown mood '{mood}'.",
            "supported_moods": sorted(MOOD_PROFILES.keys()),
        }), 400

    limit = request.args.get("limit", default=5, type=int)
    limit = max(1, min(limit, 20))

    results = _rank_mood_movies(mood_key, limit)
    return jsonify({
        "mood": mood_key,
        "genres": profile["genres"],
        "movies": results,
        "count": len(results),
    })


@app.route("/api/recommend/<path:movie_title>")
def recommend(movie_title):
    if movies_df is None or tfidf_matrix is None:
        return jsonify({"error": dataset_error or "Recommendation model not loaded."}), 503

    title = (movie_title or "").strip()
    if not title:
        return jsonify({"error": "Movie title is required."}), 400

    limit = request.args.get("limit", default=5, type=int)
    limit = max(1, min(limit, 10))

    idx = _get_title_index(title)
    if idx is None:
        return jsonify({
            "error": f'Movie "{title}" was not found in the dataset.',
            "suggestions": _suggest_titles(title),
        }), 404

    # Compute similarity only for the requested movie (not the full N x N matrix).
    from sklearn.metrics.pairwise import cosine_similarity

    scores = cosine_similarity(tfidf_matrix[idx], tfidf_matrix).ravel()
    ranked = scores.argsort()[::-1]

    recommendations = []
    for movie_idx in ranked:
        movie_idx = int(movie_idx)
        if movie_idx == idx:
            continue  # never recommend the searched movie itself
        score = float(scores[movie_idx])
        if score <= 0:
            continue  # ignore movies with no shared features
        movie = _format_movie(movies_df.iloc[movie_idx])
        movie["similarity"] = round(score * 100, 1)
        recommendations.append(movie)
        if len(recommendations) >= limit:
            break

    return jsonify({
        "selected_movie": _format_movie(movies_df.iloc[idx]),
        "recommendations": recommendations,
        "count": len(recommendations),
    })


@app.errorhandler(404)
def not_found(_error):
    return jsonify({"error": "Endpoint not found."}), 404


@app.errorhandler(500)
def server_error(_error):
    return jsonify({"error": "Internal server error."}), 500


@app.errorhandler(Exception)
def unhandled_exception(error):
    if isinstance(error, HTTPException):
        return error
    traceback.print_exc()
    return jsonify({"error": f"Internal server error: {error}"}), 500


# Initialize on import so it works with both `python app.py` and `flask run`.
initialize()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    debug = os.environ.get("FLASK_DEBUG", "0") == "1"
    # use_reloader keeps the heavy model from being initialized twice.
    app.run(
        host=os.environ.get("HOST", "0.0.0.0"),
        port=port,
        debug=debug,
        use_reloader=False,
    )

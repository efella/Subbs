use serde::{Deserialize, Serialize};
use std::fs;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TmdbResult {
    pub id: u64,
    pub media_type: String,
    pub title: String,
    pub year: Option<String>,
    pub genre: Option<String>,
    pub overview: Option<String>,
    pub poster_url: Option<String>,
}

#[derive(Debug, Deserialize)]
struct TmdbSearchResponse {
    #[serde(default)]
    results: Vec<TmdbRawItem>,
}

#[derive(Debug, Deserialize)]
struct TmdbRawItem {
    id: u64,
    title: Option<String>,
    name: Option<String>,
    release_date: Option<String>,
    first_air_date: Option<String>,
    overview: Option<String>,
    poster_path: Option<String>,
    #[serde(default)]
    genre_ids: Vec<u32>,
}

fn genre_name(id: u32) -> Option<&'static str> {
    Some(match id {
        28 => "Action",
        12 => "Adventure",
        16 => "Animation",
        35 => "Comedy",
        80 => "Crime",
        99 => "Documentary",
        18 => "Drama",
        10751 => "Family",
        14 => "Fantasy",
        36 => "History",
        27 => "Horror",
        10402 => "Music",
        9648 => "Mystery",
        10749 => "Romance",
        878 | 10765 => "Sci-Fi",
        10759 => "Action & Adventure",
        53 => "Thriller",
        10752 | 10768 => "War",
        37 => "Western",
        _ => return None,
    })
}

pub async fn search_tmdb(
    api_key: &str,
    query: &str,
    media_type: &str,
) -> Result<Vec<TmdbResult>, String> {
    let key = api_key.trim();
    if key.is_empty() {
        return Err(
            "No TMDB API key configured. Add your free TMDB key in Preferences."
                .to_string(),
        );
    }
    let q = query.trim();
    if q.is_empty() {
        return Err("Enter a movie or TV show title to search.".to_string());
    }

    let is_tv = media_type.eq_ignore_ascii_case("tv");
    let endpoint = if is_tv {
        "https://api.themoviedb.org/3/search/tv"
    } else {
        "https://api.themoviedb.org/3/search/movie"
    };

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let mut req = client.get(endpoint).query(&[("query", q)]);
    if key.starts_with("eyJ") {
        req = req.bearer_auth(key);
    } else {
        req = req.query(&[("api_key", key)]);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("TMDB request failed: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("TMDB API returned HTTP {status}: {body}"));
    }

    let parsed: TmdbSearchResponse = resp
        .json()
        .await
        .map_err(|e| format!("Failed to parse TMDB response: {e}"))?;

    let results = parsed
        .results
        .into_iter()
        .take(10)
        .map(|item| {
            let title = if is_tv {
                item.name.or(item.title)
            } else {
                item.title.or(item.name)
            }
            .unwrap_or_else(|| "Untitled".to_string());
            let date = if is_tv {
                item.first_air_date.or(item.release_date)
            } else {
                item.release_date.or(item.first_air_date)
            };
            let year = date
                .as_deref()
                .and_then(|d| d.split('-').next())
                .filter(|y| y.len() == 4)
                .map(|y| y.to_string());
            let genre = item.genre_ids.iter().find_map(|id| genre_name(*id)).map(str::to_string);
            let poster_url = item
                .poster_path
                .as_deref()
                .filter(|p| !p.is_empty())
                .map(|p| format!("https://image.tmdb.org/t/p/w500{p}"));
            let overview = item.overview.filter(|o| !o.trim().is_empty());

            TmdbResult {
                id: item.id,
                media_type: if is_tv { "tv" } else { "movie" }.to_string(),
                title,
                year,
                genre,
                overview,
                poster_url,
            }
        })
        .collect();

    Ok(results)
}

pub async fn download_tmdb_poster(poster_url: &str) -> Result<String, String> {
    let url = poster_url.trim();
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("Invalid poster URL.".to_string());
    }

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Failed to download poster: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Poster download returned HTTP {}", resp.status()));
    }

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Failed to read poster bytes: {e}"))?;

    let ext = if url.to_ascii_lowercase().ends_with(".png") {
        "png"
    } else {
        "jpg"
    };
    let dir = std::env::temp_dir().join("subbs_posters");
    fs::create_dir_all(&dir)
        .map_err(|e| format!("Failed to create poster temp folder: {e}"))?;
    let short_id = &Uuid::new_v4().simple().to_string()[..10];
    let path = dir.join(format!("poster_{short_id}.{ext}"));
    fs::write(&path, &bytes).map_err(|e| format!("Failed to save poster: {e}"))?;

    Ok(path.to_string_lossy().to_string())
}

#[derive(Debug, Deserialize)]
struct ItunesSearchResponse {
    #[serde(default)]
    results: Vec<ItunesRawItem>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ItunesRawItem {
    track_id: Option<u64>,
    collection_id: Option<u64>,
    track_name: Option<String>,
    collection_name: Option<String>,
    artist_name: Option<String>,
    release_date: Option<String>,
    primary_genre_name: Option<String>,
    long_description: Option<String>,
    short_description: Option<String>,
    description: Option<String>,
    artwork_url100: Option<String>,
}

pub fn upgrade_itunes_artwork_url(url: &str) -> String {
    url.replace("100x100bb", "600x600bb")
}

/// Search Apple's free public iTunes Store Search API (no API key required).
pub async fn search_itunes(query: &str, media_type: &str) -> Result<Vec<TmdbResult>, String> {
    let q = query.trim();
    if q.is_empty() {
        return Err("Enter a movie or TV show title to search.".to_string());
    }

    let is_tv = media_type.eq_ignore_ascii_case("tv");
    let (media_param, entity_param) = if is_tv {
        ("tvShow", "tvSeason")
    } else {
        ("movie", "movie")
    };

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let resp = client
        .get("https://itunes.apple.com/search")
        .query(&[
            ("term", q),
            ("media", media_param),
            ("entity", entity_param),
            ("limit", "10"),
        ])
        .send()
        .await
        .map_err(|e| format!("iTunes Store request failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("iTunes Store API returned HTTP {}", resp.status()));
    }

    let parsed: ItunesSearchResponse = resp
        .json()
        .await
        .map_err(|e| format!("Failed to parse iTunes Store response: {e}"))?;

    let results = parsed
        .results
        .into_iter()
        .map(|item| {
            let id = item.track_id.or(item.collection_id).unwrap_or(0);
            let title = if is_tv {
                item.artist_name
                    .or(item.collection_name)
                    .or(item.track_name)
            } else {
                item.track_name
                    .or(item.collection_name)
                    .or(item.artist_name)
            }
            .unwrap_or_else(|| "Untitled".to_string());
            let year = item
                .release_date
                .as_deref()
                .and_then(|d| d.split('-').next())
                .filter(|y| y.len() == 4)
                .map(str::to_string);
            let genre = item.primary_genre_name.filter(|g| !g.trim().is_empty());
            let overview = item
                .long_description
                .or(item.short_description)
                .or(item.description)
                .filter(|o| !o.trim().is_empty());
            let poster_url = item
                .artwork_url100
                .as_deref()
                .filter(|u| !u.trim().is_empty())
                .map(upgrade_itunes_artwork_url);

            TmdbResult {
                id,
                media_type: if is_tv { "tv" } else { "movie" }.to_string(),
                title,
                year,
                genre,
                overview,
                poster_url,
            }
        })
        .collect();

    Ok(results)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn upgrades_itunes_artwork_resolution() {
        let low = "https://is1-ssl.mzstatic.com/image/thumb/Video/v4/ab/cd/100x100bb.jpg";
        assert_eq!(
            upgrade_itunes_artwork_url(low),
            "https://is1-ssl.mzstatic.com/image/thumb/Video/v4/ab/cd/600x600bb.jpg"
        );
    }
}

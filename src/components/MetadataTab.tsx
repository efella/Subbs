import {
  Download,
  Image as ImageIcon,
  Search,
  Settings,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useState } from "react";
import { baseName, getExtension } from "../lib/format";
import {
  itunesSearch,
  openImageDialog,
  readImageDataUrl,
  tmdbDownloadPoster,
  tmdbSearch,
} from "../lib/tauri";
import type { MediaInfo, MediaMetadata, TmdbResult } from "../types/ipc";

interface MetadataTabProps {
  mediaInfo: MediaInfo | null;
  metadata: MediaMetadata;
  artworkPath: string | null;
  hasTmdbKey: boolean;
  onUpdateMetadata: (patch: Partial<MediaMetadata>) => void;
  onSetArtworkPath: (path: string | null) => void;
  onOpenPreferences: () => void;
  onNotify: (msg: string) => void;
}

export function MetadataTab({
  mediaInfo,
  metadata,
  artworkPath,
  hasTmdbKey,
  onUpdateMetadata,
  onSetArtworkPath,
  onOpenPreferences,
  onNotify,
}: MetadataTabProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [provider, setProvider] = useState<"itunes" | "tmdb">(
    hasTmdbKey ? "tmdb" : "itunes"
  );
  const [mediaType, setMediaType] = useState<"movie" | "tv">("movie");
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<TmdbResult[]>([]);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const hasEmbeddedArtwork = Boolean(
    mediaInfo?.streams.some((s) => s.isAttachedPic)
  );

  useEffect(() => {
    let active = true;
    if (!artworkPath) {
      setPreviewUrl(null);
      return;
    }
    readImageDataUrl(artworkPath)
      .then((url) => {
        if (active) setPreviewUrl(url);
      })
      .catch(() => {
        if (active) setPreviewUrl(null);
      });
    return () => {
      active = false;
    };
  }, [artworkPath]);

  if (!mediaInfo) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 text-[#737373] text-[12px]">
        Open a video file to edit metadata and cover artwork.
      </div>
    );
  }

  const handleBrowseArtwork = async () => {
    const path = await openImageDialog();
    if (path) onSetArtworkPath(path);
  };

  const handleLookupSearch = async () => {
    const q = (query || metadata.title || metadata.show || "").trim();
    if (!q) return;
    setSearching(true);
    try {
      const items =
        provider === "itunes"
          ? await itunesSearch(q, mediaType)
          : await tmdbSearch(q, mediaType);
      setResults(items);
      if (items.length === 0) {
        onNotify(
          `No ${provider === "itunes" ? "iTunes Store" : "TMDB"} matches found.`
        );
      }
    } catch (err) {
      onNotify(String(err));
    } finally {
      setSearching(false);
    }
  };

  const applyTmdbResult = async (item: TmdbResult, withPoster: boolean) => {
    if (item.mediaType === "tv") {
      onUpdateMetadata({
        show: item.title,
        year: item.year ?? metadata.year,
        genre: item.genre ?? metadata.genre,
        comment: item.overview ?? metadata.comment,
      });
    } else {
      onUpdateMetadata({
        title: item.title,
        year: item.year ?? metadata.year,
        genre: item.genre ?? metadata.genre,
        comment: item.overview ?? metadata.comment,
      });
    }

    if (withPoster && item.posterUrl) {
      setDownloadingId(item.id);
      try {
        const localPath = await tmdbDownloadPoster(item.posterUrl);
        onSetArtworkPath(localPath);
        onNotify(`Applied metadata and poster for "${item.title}"`);
      } catch (err) {
        onNotify(`Metadata applied, poster download failed: ${String(err)}`);
      } finally {
        setDownloadingId(null);
      }
    } else {
      onNotify(`Applied metadata for "${item.title}"`);
    }
  };

  const inputCls =
    "w-full h-7 px-2 rounded-[3px] bg-[#262626] border border-[#383838] focus:border-[#E59A38] text-[12px] text-[#E6E6E6] placeholder-[#525252] outline-none";
  const labelCls =
    "block text-[10px] font-semibold uppercase tracking-wider text-[#A3A3A3] mb-1";

  return (
    <div className="flex-1 overflow-auto p-4 bg-[#181818]">
      <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-[1fr_260px] gap-4">
        {/* Left: Metadata Form + Optional TMDB Lookup */}
        <div className="flex flex-col gap-3">
          <div className="bg-[#1E1E1E] border border-[#383838] rounded-[4px] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-[#383838] pb-2">
              <span className="text-[12px] font-semibold text-[#E6E6E6]">
                Container Metadata
              </span>
              <button
                type="button"
                onClick={() => {
                  if (!searchOpen && !query) {
                    setQuery(metadata.title || metadata.show || "");
                  }
                  setSearchOpen((v) => !v);
                }}
                className="h-6 px-2.5 flex items-center gap-1.5 rounded-[3px] text-[11px] font-medium bg-[#262626] hover:bg-[#2E2E2E] text-[#E59A38] border border-[#383838] cursor-pointer"
              >
                <Search className="w-3 h-3" />
                Online Lookup
              </button>
            </div>

            {searchOpen && (
              <div className="bg-[#181818] border border-[#383838] rounded-[3px] p-2.5 flex flex-col gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <select
                    value={provider}
                    onChange={(e) => {
                      setProvider(e.target.value as "itunes" | "tmdb");
                      setResults([]);
                    }}
                    className="h-7 px-2 rounded-[3px] bg-[#262626] border border-[#383838] text-[11px] text-[#E59A38] font-medium outline-none"
                  >
                    <option value="itunes">iTunes Store (Free)</option>
                    <option value="tmdb">TMDB (API Key)</option>
                  </select>
                  <select
                    value={mediaType}
                    onChange={(e) =>
                      setMediaType(e.target.value as "movie" | "tv")
                    }
                    className="h-7 px-2 rounded-[3px] bg-[#262626] border border-[#383838] text-[11px] text-[#E6E6E6] outline-none"
                  >
                    <option value="movie">Movie</option>
                    <option value="tv">TV Show</option>
                  </select>
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleLookupSearch();
                    }}
                    placeholder={
                      provider === "itunes"
                        ? "Search iTunes Store (no key needed)..."
                        : "Search TMDB title..."
                    }
                    className={`${inputCls} flex-1 min-w-[160px]`}
                  />
                  <button
                    type="button"
                    disabled={searching || (provider === "tmdb" && !hasTmdbKey)}
                    onClick={handleLookupSearch}
                    className="h-7 px-3 rounded-[3px] text-[11px] font-medium bg-[#E59A38] hover:bg-[#EEAB51] text-[#181818] disabled:opacity-40 shrink-0 cursor-pointer"
                  >
                    {searching ? "Searching..." : "Search"}
                  </button>
                </div>

                {provider === "tmdb" && !hasTmdbKey && (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#A3A3A3] pt-0.5">
                    <span>
                      Add your free TMDB API key in Preferences, or switch to{" "}
                      <strong className="text-[#E6E6E6]">
                        iTunes Store (Free)
                      </strong>
                      .
                    </span>
                    <button
                      type="button"
                      onClick={onOpenPreferences}
                      className="h-6 px-2 flex items-center gap-1 rounded-[3px] bg-[#262626] hover:bg-[#2E2E2E] text-[#E6E6E6] border border-[#383838] shrink-0 cursor-pointer"
                    >
                      <Settings className="w-3 h-3" />
                      Preferences
                    </button>
                  </div>
                )}

                {results.length > 0 && (
                      <div className="max-h-56 overflow-auto divide-y divide-[#383838]/70 border border-[#383838] rounded-[3px] bg-[#1E1E1E]">
                        {results.map((item) => (
                          <div
                            key={`${item.mediaType}-${item.id}`}
                            className="p-2 flex items-start justify-between gap-3 hover:bg-[#2E2E2E]/40"
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              {item.posterUrl ? (
                                <img
                                  src={item.posterUrl}
                                  alt={item.title}
                                  className="w-8 h-12 object-cover rounded-[2px] border border-[#383838] shrink-0 bg-[#262626]"
                                />
                              ) : (
                                <div className="w-8 h-12 rounded-[2px] border border-[#383838] bg-[#262626] flex items-center justify-center shrink-0">
                                  <ImageIcon className="w-3.5 h-3.5 text-[#525252]" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-[12px] font-medium text-[#E6E6E6] truncate">
                                  {item.title}
                                  {item.year && (
                                    <span className="ml-1.5 text-[11px] font-mono-tabular text-[#A3A3A3]">
                                      ({item.year})
                                    </span>
                                  )}
                                  {item.genre && (
                                    <span className="ml-2 text-[10px] text-[#E59A38]">
                                      {item.genre}
                                    </span>
                                  )}
                                </div>
                                {item.overview && (
                                  <div className="text-[11px] text-[#A3A3A3] line-clamp-2 mt-0.5">
                                    {item.overview}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => applyTmdbResult(item, false)}
                                className="h-6 px-2 rounded-[2px] text-[10px] bg-[#262626] hover:bg-[#2E2E2E] text-[#D4D4D4] border border-[#383838] cursor-pointer"
                              >
                                Apply
                              </button>
                              {item.posterUrl && (
                                <button
                                  type="button"
                                  disabled={downloadingId === item.id}
                                  onClick={() => applyTmdbResult(item, true)}
                                  className="h-6 px-2 flex items-center gap-1 rounded-[2px] text-[10px] bg-[#E59A38]/20 hover:bg-[#E59A38]/30 text-[#E59A38] border border-[#E59A38]/50 disabled:opacity-40 cursor-pointer"
                                >
                                  <Download className="w-3 h-3" />
                                  {downloadingId === item.id
                                    ? "..."
                                    : "+ Poster"}
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="md:col-span-2">
                <label className={labelCls}>Title</label>
                <input
                  type="text"
                  value={metadata.title ?? ""}
                  onChange={(e) =>
                    onUpdateMetadata({ title: e.target.value || null })
                  }
                  placeholder="Movie or episode title"
                  className={inputCls}
                />
              </div>

              <div className="md:col-span-2">
                <label className={labelCls}>Show Name</label>
                <input
                  type="text"
                  value={metadata.show ?? ""}
                  onChange={(e) =>
                    onUpdateMetadata({ show: e.target.value || null })
                  }
                  placeholder="TV series name (optional)"
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>Season</label>
                <input
                  type="number"
                  min={0}
                  value={metadata.seasonNumber ?? ""}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    onUpdateMetadata({
                      seasonNumber: v === "" ? null : Number(v),
                    });
                  }}
                  placeholder="1"
                  className={`${inputCls} font-mono-tabular`}
                />
              </div>

              <div>
                <label className={labelCls}>Episode</label>
                <input
                  type="number"
                  min={0}
                  value={metadata.episodeNumber ?? ""}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    onUpdateMetadata({
                      episodeNumber: v === "" ? null : Number(v),
                    });
                  }}
                  placeholder="1"
                  className={`${inputCls} font-mono-tabular`}
                />
              </div>

              <div>
                <label className={labelCls}>Year</label>
                <input
                  type="text"
                  value={metadata.year ?? ""}
                  onChange={(e) =>
                    onUpdateMetadata({ year: e.target.value || null })
                  }
                  placeholder="2026"
                  className={`${inputCls} font-mono-tabular`}
                />
              </div>

              <div>
                <label className={labelCls}>Genre</label>
                <input
                  type="text"
                  value={metadata.genre ?? ""}
                  onChange={(e) =>
                    onUpdateMetadata({ genre: e.target.value || null })
                  }
                  placeholder="Sci-Fi, Drama"
                  className={inputCls}
                />
              </div>

              <div className="md:col-span-2">
                <label className={labelCls}>Comment / Description</label>
                <textarea
                  rows={4}
                  value={metadata.comment ?? ""}
                  onChange={(e) =>
                    onUpdateMetadata({ comment: e.target.value || null })
                  }
                  placeholder="Synopsis or notes..."
                  className="w-full p-2 rounded-[3px] bg-[#262626] border border-[#383838] focus:border-[#E59A38] text-[12px] text-[#E6E6E6] placeholder-[#525252] outline-none resize-y"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right: Cover Artwork */}
        <div className="bg-[#1E1E1E] border border-[#383838] rounded-[4px] p-4 flex flex-col gap-3 h-fit">
          <div className="flex items-center justify-between border-b border-[#383838] pb-2">
            <span className="text-[12px] font-semibold text-[#E6E6E6]">
              Cover Artwork
            </span>
            {artworkPath && (
              <span className="px-1.5 py-0.5 rounded-[2px] text-[9px] font-mono-tabular uppercase bg-[#262626] border border-[#383838] text-[#E59A38]">
                .{getExtension(artworkPath)}
              </span>
            )}
          </div>

          <div className="aspect-[2/3] w-full rounded-[3px] bg-[#181818] border border-dashed border-[#383838] flex items-center justify-center overflow-hidden">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Cover artwork"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="text-center p-4 flex flex-col items-center gap-2">
                <ImageIcon className="w-7 h-7 text-[#525252]" />
                <div className="text-[11px] text-[#A3A3A3]">
                  Drop JPEG or PNG here
                </div>
                {hasEmbeddedArtwork && (
                  <div className="text-[10px] text-[#E59A38]">
                    Source contains embedded cover art
                  </div>
                )}
              </div>
            )}
          </div>

          {artworkPath && (
            <div
              className="text-[10px] text-[#A3A3A3] font-mono-tabular truncate"
              title={artworkPath}
            >
              {baseName(artworkPath)}
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleBrowseArtwork}
              className="flex-1 h-7 px-2.5 flex items-center justify-center gap-1.5 rounded-[3px] text-[11px] font-medium bg-[#262626] hover:bg-[#2E2E2E] text-[#E6E6E6] border border-[#383838] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#E59A38]" />
              Browse
            </button>
            {artworkPath && (
              <button
                type="button"
                onClick={() => onSetArtworkPath(null)}
                className="h-7 px-2.5 flex items-center justify-center rounded-[3px] text-[11px] bg-[#262626] hover:bg-[#F85149]/20 text-[#A3A3A3] hover:text-[#F85149] border border-[#383838] cursor-pointer"
                title="Clear cover artwork"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <p className="text-[10px] text-[#737373] leading-relaxed m-0">
            Preserves original JPEG/PNG format. Embedded as{" "}
            <code className="font-mono-tabular text-[#A3A3A3]">attached_pic</code>{" "}
            in MP4/M4V or attached cover in MKV.
          </p>
        </div>
      </div>
    </div>
  );
}

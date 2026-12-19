export type YouTubeResearchVideo = {
  videoId: string;
  title: string;
  channelTitle: string;
  channelId: string;
  publishedAt: string | null;
  description: string;
  thumbnailUrl: string | null;
  videoUrl: string;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  duration: string | null;
};

type SearchOptions = {
  query: string;
  apiKey: string;
  maxResults?: number;
  order?: "relevance" | "viewCount" | "date";
  regionCode?: string;
};

const cache = new Map<string, { expiresAt: number; videos: YouTubeResearchVideo[] }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function isoDurationToSeconds(value?: string): number | null {
  if (!value) return null;
  const match = value.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return null;
  return Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
}

function formatDuration(value?: string): string | null {
  const total = isoDurationToSeconds(value);
  if (total === null) return null;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${minutes}:${String(seconds).padStart(2, "0")}`;
}

async function youtubeGet<T>(url: URL): Promise<T> {
  const response = await fetch(url);
  const payload = await response.json() as any;
  if (!response.ok) {
    const reason = payload?.error?.errors?.[0]?.reason;
    const message = payload?.error?.message ?? `YouTube API returned HTTP ${response.status}`;
    if (response.status === 403 && (reason === "quotaExceeded" || /quota/i.test(message))) {
      throw new Error("YouTube research has reached its daily API search quota. Please try again after the quota resets.");
    }
    if (response.status === 403) {
      throw new Error("YouTube research is not enabled for this API key or the key's restrictions are blocking the request.");
    }
    if (response.status === 400) throw new Error("YouTube could not understand that search. Try a shorter or clearer topic.");
    throw new Error(message);
  }
  return payload as T;
}

export async function searchPublicYouTubeVideos(options: SearchOptions): Promise<YouTubeResearchVideo[]> {
  const query = options.query.trim().slice(0, 180);
  if (!query) return [];
  if (!options.apiKey) throw new Error("YouTube public research is not configured yet. Add YOUTUBE_DATA_API_KEY to the API project's Production environment.");

  const maxResults = Math.max(1, Math.min(10, Math.floor(options.maxResults ?? 8)));
  const order = options.order ?? "relevance";
  const regionCode = options.regionCode ?? "NG";
  const cacheKey = [query.toLowerCase(), maxResults, order, regionCode].join("|");
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.videos;

  const searchUrl = new URL("https://www.googleapis.com/youtube/v3/search");
  searchUrl.search = new URLSearchParams({
    key: options.apiKey,
    part: "snippet",
    type: "video",
    q: query,
    maxResults: String(maxResults),
    order,
    regionCode,
    relevanceLanguage: "en",
    safeSearch: "moderate",
  }).toString();

  const searchPayload = await youtubeGet<any>(searchUrl);
  const matches = (searchPayload.items ?? []).filter((item: any) => item.id?.videoId);
  if (!matches.length) {
    cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, videos: [] });
    return [];
  }

  const ids = matches.map((item: any) => item.id.videoId).join(",");
  const detailsUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
  detailsUrl.search = new URLSearchParams({
    key: options.apiKey,
    part: "snippet,statistics,contentDetails",
    id: ids,
  }).toString();
  const detailsPayload = await youtubeGet<any>(detailsUrl);
  const detailsById = new Map<string, any>((detailsPayload.items ?? []).map((item: any) => [item.id, item]));

  const videos: YouTubeResearchVideo[] = matches.map((match: any) => {
    const id = match.id.videoId as string;
    const detail = detailsById.get(id);
    const snippet = detail?.snippet ?? match.snippet ?? {};
    const stats = detail?.statistics ?? {};
    return {
      videoId: id,
      title: snippet.title ?? "Untitled video",
      channelTitle: snippet.channelTitle ?? "Unknown channel",
      channelId: snippet.channelId ?? "",
      publishedAt: snippet.publishedAt ?? null,
      description: String(snippet.description ?? "").slice(0, 500),
      thumbnailUrl: snippet.thumbnails?.medium?.url ?? snippet.thumbnails?.default?.url ?? null,
      videoUrl: `https://www.youtube.com/watch?v=${id}`,
      viewCount: stats.viewCount === undefined ? null : Number(stats.viewCount),
      likeCount: stats.likeCount === undefined ? null : Number(stats.likeCount),
      commentCount: stats.commentCount === undefined ? null : Number(stats.commentCount),
      duration: formatDuration(detail?.contentDetails?.duration),
    };
  });

  cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, videos });
  if (cache.size > 500) {
    const now = Date.now();
    for (const [key, value] of cache) if (value.expiresAt <= now) cache.delete(key);
    while (cache.size > 500) cache.delete(cache.keys().next().value!);
  }
  return videos;
}

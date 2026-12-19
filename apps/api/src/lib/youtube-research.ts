import { askWithFallback } from "./ai-router.js";

export type YouTubeResearchVideo = {
  videoId: string; title: string; channelTitle: string; channelId: string;
  publishedAt: string | null; description: string; thumbnailUrl: string | null;
  videoUrl: string; viewCount: number | null; likeCount: number | null;
  commentCount: number | null; duration: string | null;
  viewsPerHour?: number | null; outlierScore?: number | null;
  engagementRate?: number | null; researchScore?: number | null;
};
type Intent = { topic: string; queries: string[]; keywords: string[]; timeframeDays: number; format: "all" | "short" | "long"; ranking: "trending" | "most_viewed" | "breakout" };
type RawVideo = YouTubeResearchVideo & { publishedAt: string; channelSubscribers: number | null; tags: string[]; durationSeconds: number };
type SearchOptions = { query: string; apiKey: string; maxResults?: number; order?: "relevance" | "viewCount" | "date"; regionCode?: string };
const cache = new Map<string, { expiresAt: number; videos: YouTubeResearchVideo[] }>();
const CACHE_TTL_MS = 15 * 60 * 1000;
const rankedResearchCache = new Map<string, { expiresAt: number; videos: YouTubeResearchVideo[]; candidatesFetched: number }>();
const META_TITLE_PATTERNS = [/how to grow (a |your )?youtube channel/i, /youtube algorithm/i, /youtube monetiz(e|ation)/i, /get more views on youtube/i, /grow your channel/i, /vidiq|tubebuddy/i];

function isoDurationToSeconds(value?: string): number {
  const match = value?.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  return match ? Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0) : 0;
}
function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  return h ? `${h}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}` : `${m}:${String(s).padStart(2,"0")}`;
}
async function youtubeGet<T>(url: URL): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  const payload = await response.json() as any;
  if (!response.ok) {
    const reason = payload?.error?.errors?.[0]?.reason, message = payload?.error?.message ?? `YouTube API returned HTTP ${response.status}`;
    if (response.status === 403 && (reason === "quotaExceeded" || /quota/i.test(message))) throw new Error("YouTube research has reached its daily API search quota. Please try again after the quota resets.");
    if (response.status === 403) throw new Error("YouTube research is not enabled for this API key or the key's restrictions are blocking the request.");
    if (response.status === 400) throw new Error("YouTube could not understand the research query. Try a more specific topic.");
    throw new Error(message);
  }
  return payload as T;
}
function fallbackIntent(prompt: string): Intent {
  const current = /\b(right now|currently|current|trending|trend|this week|this month|latest)\b/i.test(prompt);
  const ranking: Intent["ranking"] = /\b(breakout|small channels?|outlier)\b/i.test(prompt) ? "breakout" : /\b(most viewed|most watched|highest views|most popular)\b/i.test(prompt) ? "most_viewed" : "trending";
  const format: Intent["format"] = /\b(shorts?|short-form)\b/i.test(prompt) ? "short" : /\b(long-form|long form|full-length)\b/i.test(prompt) ? "long" : "all";
  const cleaned = prompt.replace(/\b(find|search|research|show me|send|give me|identify|analyse|analyze|compare|what are|what is|which are|please)\b/gi," ")
    .replace(/\b(video formats?|content formats?|content|inspiration|inspirational|ideas?|videos?|video styles?|getting attention|most attention|successful|performing well|popular|trending|trend|viral|right now|currently|current|this week|this month|latest|on youtube|youtube|views?|most viewed|most watched|breakout|small channels?|actual|links?|channels?|explain|makes|their|shorts?|short.form|just|only|what makes)\b/gi," ")
    .replace(/\b(the|a|an|for|of|to|in|on|with|that|get|getting|are|is|and|their|its|most)\b/gi," ")
    .replace(/[^\p{L}\p{N}\s-]/gu," ").replace(/\s+/g," ").trim();
  const topic = cleaned.split(" ").slice(0,6).join(" ") || "cooking";
  const keywords = topic.toLowerCase().split(/\s+/).filter((word) => word.length > 2);
  return { topic, queries: [topic, keywords.length > 1 ? keywords.slice(0,3).join(" ") : `${topic} recipe`], keywords, timeframeDays: current ? 30 : 180, format, ranking };
}
async function extractIntent(prompt: string): Promise<Intent> {
  const fallback = fallbackIntent(prompt);
  try {
    const parsed = await askWithFallback([
      { role: "system", content: 'Extract YouTube research intent. Return ONLY JSON: {"topic":"actual subject","queries":["2 plain searches for videos viewers watch"],"keywords":["specific subject words"],"timeframeDays":30,"format":"all","ranking":"trending"}. Never put meta words like viral, trending, views, formats, YouTube, algorithm or attention in queries. Use 14-30 days for current requests, otherwise 180. format: all|short|long. ranking: trending|most_viewed|breakout. Never create generic creator-growth queries.' },
      { role: "user", content: prompt },
    ]);
    const json = parsed.answer.match(/\{[\s\S]*\}/)?.[0];
    if (!json) return fallback;
    const value = JSON.parse(json) as Partial<Intent>;
    const queries = Array.isArray(value.queries) ? value.queries.filter((x): x is string => typeof x === "string").map(x => x.trim()).filter(Boolean).slice(0,2) : fallback.queries;
    const keywords = Array.isArray(value.keywords) ? value.keywords.filter((x): x is string => typeof x === "string").map(x => x.toLowerCase().trim()).filter(x => x.length > 2).slice(0,8) : fallback.keywords;
    return {
      topic: typeof value.topic === "string" && value.topic.trim() ? value.topic.trim().slice(0,100) : fallback.topic,
      queries: queries.length ? queries : fallback.queries, keywords: keywords.length ? keywords : fallback.keywords,
      timeframeDays: Number.isFinite(value.timeframeDays) ? Math.max(7,Math.min(365,Number(value.timeframeDays))) : fallback.timeframeDays,
      format: value.format === "short" || value.format === "long" ? value.format : "all",
      ranking: value.ranking === "most_viewed" || value.ranking === "breakout" ? value.ranking : fallback.ranking,
    };
  } catch { return fallback; }
}
function relevanceScore(video: RawVideo, intent: Intent): number {
  const title = video.title.toLowerCase(), text = `${title} ${video.description.toLowerCase()} ${video.tags.join(" ").toLowerCase()}`;
  if (META_TITLE_PATTERNS.some(pattern => pattern.test(title))) return 0;
  const hits = intent.keywords.filter(word => text.includes(word)).length;
  const titleHits = intent.keywords.filter(word => title.includes(word)).length;
  return hits ? Math.min(1,0.25 + hits * 0.15 + titleHits * 0.2) : 0;
}
function scoreVideos(videos: RawVideo[], intent: Intent): YouTubeResearchVideo[] {
  const cutoff = Date.now() - intent.timeframeDays * 86_400_000;
  const eligible = videos.flatMap(video => {
    const published = Date.parse(video.publishedAt);
    if (!Number.isFinite(published) || published < cutoff) return [];
    if (intent.format === "short" && video.durationSeconds > 180) return [];
    if (intent.format === "long" && video.durationSeconds <= 180) return [];
    // YouTube search already applies query relevance; retain candidates when metadata omits exact keywords.
    const relevance = relevanceScore(video,intent) || 0.2;
    if (relevance < 0.2) return [];
    const hours = Math.max(1,(Date.now() - published) / 3_600_000), views = video.viewCount ?? 0;
    const velocity = views / hours;
    const outlier = video.channelSubscribers && video.channelSubscribers > 0 ? views / video.channelSubscribers : null;
    const engagement = views > 0 && video.likeCount !== null && video.commentCount !== null ? (video.likeCount + video.commentCount) / views : null;
    return [{ video,hours,velocity,outlier,engagement,relevance }];
  });
  if (!eligible.length) return [];
  const maxVelocity = Math.max(1,...eligible.map(x => Math.log1p(x.velocity)));
  const maxOutlier = Math.max(1,...eligible.map(x => Math.log1p(x.outlier ?? 0)));
  const maxEngagement = Math.max(0.0001,...eligible.map(x => x.engagement ?? 0));
  return eligible.map(x => {
    const velocity = Math.log1p(x.velocity)/maxVelocity, outlier = Math.log1p(x.outlier ?? 0)/maxOutlier, engagement = (x.engagement ?? 0)/maxEngagement;
    const score = intent.ranking === "most_viewed" ? Math.log1p(x.video.viewCount ?? 0)*0.65 + velocity*0.2 + x.relevance*0.15
      : intent.ranking === "breakout" ? outlier*0.55 + velocity*0.3 + x.relevance*0.15
      : velocity*0.45 + outlier*0.3 + engagement*0.1 + x.relevance*0.15;
    return { videoId:x.video.videoId,title:x.video.title,channelTitle:x.video.channelTitle,channelId:x.video.channelId,publishedAt:x.video.publishedAt,description:x.video.description,thumbnailUrl:x.video.thumbnailUrl,videoUrl:x.video.videoUrl,viewCount:x.video.viewCount,likeCount:x.video.likeCount,commentCount:x.video.commentCount,duration:x.video.duration,viewsPerHour:Math.round(x.velocity),outlierScore:x.outlier === null ? null : Number(x.outlier.toFixed(2)),engagementRate:x.engagement === null ? null : Number(x.engagement.toFixed(4)),researchScore:Number(score.toFixed(4)) };
  }).sort((a,b)=>(b.researchScore ?? 0)-(a.researchScore ?? 0)).slice(0,50);
}
export async function searchPublicYouTubeVideos(options: SearchOptions): Promise<YouTubeResearchVideo[]> {
  const query = options.query.trim().slice(0,180);
  if (!query) return [];
  if (!options.apiKey) throw new Error("YouTube public research is not configured yet. Add YOUTUBE_DATA_API_KEY to the API project's Production environment.");
  const maxResults = Math.max(1,Math.min(10,Math.floor(options.maxResults ?? 8))), order = options.order ?? "relevance", regionCode = options.regionCode ?? "NG";
  const key = [query.toLowerCase(),maxResults,order,regionCode].join("|"), cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.videos;
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.search = new URLSearchParams({key:options.apiKey,part:"snippet",type:"video",q:query,maxResults:String(maxResults),order,regionCode,relevanceLanguage:"en",safeSearch:"moderate"}).toString();
  const search = await youtubeGet<any>(url), ids = (search.items ?? []).map((x:any)=>x.id?.videoId).filter(Boolean) as string[];
  if (!ids.length) return [];
  const detailUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
  detailUrl.search = new URLSearchParams({key:options.apiKey,part:"snippet,statistics,contentDetails",id:[...new Set(ids)].join(",")}).toString();
  const details = await youtubeGet<any>(detailUrl), byId = new Map<string,any>((details.items ?? []).map((x:any)=>[x.id,x]));
  const videos = ids.flatMap(id => { const item=byId.get(id); if(!item)return []; const seconds=isoDurationToSeconds(item.contentDetails?.duration); return [{videoId:id,title:item.snippet?.title ?? "Untitled video",channelTitle:item.snippet?.channelTitle ?? "Unknown channel",channelId:item.snippet?.channelId ?? "",publishedAt:item.snippet?.publishedAt ?? null,description:String(item.snippet?.description ?? "").slice(0,500),thumbnailUrl:item.snippet?.thumbnails?.medium?.url ?? item.snippet?.thumbnails?.default?.url ?? null,videoUrl:`https://www.youtube.com/watch?v=${id}`,viewCount:item.statistics?.viewCount === undefined ? null : Number(item.statistics.viewCount),likeCount:item.statistics?.likeCount === undefined ? null : Number(item.statistics.likeCount),commentCount:item.statistics?.commentCount === undefined ? null : Number(item.statistics.commentCount),duration:formatDuration(seconds)}]; });
  cache.set(key,{expiresAt:Date.now()+CACHE_TTL_MS,videos});
  if(cache.size>500){const now=Date.now();for(const [k,v] of cache)if(v.expiresAt<=now)cache.delete(k);while(cache.size>500)cache.delete(cache.keys().next().value!);}
  return videos;
}
export async function researchPublicYouTubeVideos(prompt: string, apiKey: string): Promise<{videos:YouTubeResearchVideo[];error:string|null;intent:Pick<Intent,"topic"|"timeframeDays"|"ranking">;candidatesFetched:number}> {
  if(!apiKey) throw new Error("YouTube public research is not configured yet. Add YOUTUBE_DATA_API_KEY to the API project's Production environment.");
  const intent=await extractIntent(prompt);
  const cacheKey=[intent.topic.toLowerCase(),intent.queries.join("|").toLowerCase(),intent.timeframeDays,intent.format,intent.ranking].join("::");
  const cached=rankedResearchCache.get(cacheKey);
  if(cached && cached.expiresAt>Date.now()) return {videos:cached.videos,error:null,intent:{topic:intent.topic,timeframeDays:intent.timeframeDays,ranking:intent.ranking},candidatesFetched:cached.candidatesFetched};
  const publishedAfter=new Date(Date.now()-intent.timeframeDays*86_400_000).toISOString();
  const queries=intent.queries.slice(0,2), order=intent.ranking==="most_viewed"?"viewCount":"relevance";
  const results=await Promise.all(queries.map(async query=>{const url=new URL("https://www.googleapis.com/youtube/v3/search");url.search=new URLSearchParams({key:apiKey,part:"snippet",type:"video",q:query.slice(0,100),maxResults:"25",order,publishedAfter,regionCode:"NG",relevanceLanguage:"en",safeSearch:"moderate",}).toString();return youtubeGet<any>(url);}));
  const ids=[...new Set(results.flatMap(result=>(result.items??[]).map((x:any)=>x.id?.videoId).filter(Boolean)))].slice(0,50) as string[];
  if(!ids.length)return {videos:[],error:null,intent:{topic:intent.topic,timeframeDays:intent.timeframeDays,ranking:intent.ranking},candidatesFetched:0};
  const detailsUrl=new URL("https://www.googleapis.com/youtube/v3/videos");
  detailsUrl.search=new URLSearchParams({key:apiKey,part:"snippet,statistics,contentDetails",id:ids.join(",")}).toString();
  const details=await youtubeGet<any>(detailsUrl), raw:any[]=details.items??[];
  const channelIds=[...new Set(raw.map(x=>x.snippet?.channelId).filter(Boolean))] as string[], channelMap=new Map<string,number|null>();
  for(let i=0;i<channelIds.length;i+=50){const url=new URL("https://www.googleapis.com/youtube/v3/channels");url.search=new URLSearchParams({key:apiKey,part:"statistics",id:channelIds.slice(i,i+50).join(",")}).toString();const data=await youtubeGet<any>(url);for(const ch of data.items??[]){const n=ch.statistics?.subscriberCount;channelMap.set(ch.id,n===undefined?null:Number(n));}}
  const enriched:RawVideo[]=raw.map(item=>{const seconds=isoDurationToSeconds(item.contentDetails?.duration),channelId=item.snippet?.channelId??"";return {videoId:item.id,title:item.snippet?.title??"",channelTitle:item.snippet?.channelTitle??"",channelId,publishedAt:item.snippet?.publishedAt??"",description:String(item.snippet?.description??"").slice(0,1000),thumbnailUrl:item.snippet?.thumbnails?.high?.url??item.snippet?.thumbnails?.medium?.url??null,videoUrl:`https://www.youtube.com/watch?v=${item.id}`,viewCount:item.statistics?.viewCount===undefined?null:Number(item.statistics.viewCount),likeCount:item.statistics?.likeCount===undefined?null:Number(item.statistics.likeCount),commentCount:item.statistics?.commentCount===undefined?null:Number(item.statistics.commentCount),duration:formatDuration(seconds),durationSeconds:seconds,tags:Array.isArray(item.snippet?.tags)?item.snippet.tags:[],channelSubscribers:channelMap.get(channelId)??null};});
  const videos=scoreVideos(enriched,intent);
  rankedResearchCache.set(cacheKey,{expiresAt:Date.now()+CACHE_TTL_MS,videos,candidatesFetched:enriched.length});
  if(rankedResearchCache.size>250){const now=Date.now();for(const [key,value] of rankedResearchCache)if(value.expiresAt<=now)rankedResearchCache.delete(key);while(rankedResearchCache.size>250)rankedResearchCache.delete(rankedResearchCache.keys().next().value!);}
  return {videos,error:null,intent:{topic:intent.topic,timeframeDays:intent.timeframeDays,ranking:intent.ranking},candidatesFetched:enriched.length};
}

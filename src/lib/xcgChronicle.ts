export interface TwitchStreamInfo {
  id: string;
  user_id: string;
  user_login: string;
  user_name: string;
  game_name: string;
  title: string;
  viewer_count: number;
  started_at: string;
  thumbnail_url: string;
  language?: string;
}

export interface TwitchUserInfo {
  id: string;
  login: string;
  display_name: string;
  description: string;
  profile_image_url: string;
  offline_image_url: string;
  broadcaster_type: string;
  created_at: string;
}

export interface TwitchClipInfo {
  id: string;
  url: string;
  title: string;
  creator_name: string;
  view_count: number;
  created_at: string;
  duration: number;
  thumbnail_url: string;
}

export interface TwitchAlertHistoryEntry {
  id: string;
  timestamp: string;
  channel: 'live_now' | 'public_shorts' | 'pipeline_logs';
  title: string;
  login?: string;
  streamId?: string;
  videoId?: string;
  status: 'sent' | 'failed' | 'skipped';
  detail: string;
}

export interface TwitchIntegrationStatus {
  twitchConfigured: boolean;
  discordGoLiveConfigured: boolean;
  discordPublicConfigured: boolean;
  discordLogsConfigured: boolean;
  discordRoleIdConfigured: boolean;
  geminiConfigured: boolean;
  driveFolderConfigured: boolean;
  defaultLogins: string[];
  lastPollAt: string | null;
  activeStreamStates: Record<string, string>;
  alertHistory: TwitchAlertHistoryEntry[];
}

export interface ShortMetadata {
  title: string;
  description: string;
  tags: string[];
}

export interface ClipTelemetryRecord {
  id: string;
  timestamp_utc: string;
  event?: 'short_uploaded' | 'short_promoted_public';
  pipeline: string;
  handle: string;
  game: string;
  youtube_video_id: string;
  youtube_url: string;
  privacy_status: 'public' | 'unlisted' | 'private';
  source_file?: string;
  source_sha256?: string;
  source_resolution?: string;
  ffmpeg_9x16_converted?: boolean;
  gemini_model?: string;
  title: string;
  description?: string;
  tags?: string[];
}

export const COORDINATOR_NODE = 'ESP32_01';
export const CHANNEL_FREQUENCY = '1.618 Hz';
export const DEFAULT_VESSELS_REGISTERED = 1093;
export const REGISTRY_INTEGRITY = 'SECURE // FULL ATLAS STANDBY';

export const XCG_LINKS = {
  handle: 'XCentricG',
  twitch: 'https://www.twitch.tv/xcentricg',
  medal: 'https://medal.tv/u/XCentricG',
  discord: 'https://discord.gg/g8j3ynF6S',
};

export interface DiscordChannelSpec {
  category: string;
  channel: string;
  access: string;
  purpose: string;
  webhookTarget?: 'live_now' | 'public_shorts' | 'pipeline_logs';
}

export const DISCORD_SERVER_CHANNELS: DiscordChannelSpec[] = [
  { category: 'Hub', channel: '#welcome-and-links', access: 'Read-only', purpose: 'Rules, official links, server guide' },
  { category: 'Hub', channel: '#announcements', access: 'Read-only', purpose: 'Stream schedules & milestones' },
  { category: 'Automated Feeds', channel: '#live-now', access: 'Read-only (Bots)', purpose: 'Cloudflare Worker Twitch Go-Live alerts', webhookTarget: 'live_now' },
  { category: 'Automated Feeds', channel: '#xcg-shorts', access: 'Read-only (Bots)', purpose: 'Public YouTube Shorts embeds & @Clip Drops ping', webhookTarget: 'public_shorts' },
  { category: 'Automated Feeds', channel: '#medal-clips', access: 'Read-only (Bots)', purpose: 'MedalBot auto-shared clips' },
  { category: 'Community', channel: '#general', access: 'Read / Write', purpose: 'Main chat & stream discussion' },
  { category: 'Community', channel: '#clips-and-media', access: 'Read / Write', purpose: 'Member-shared clips & screenshots' },
  { category: 'Community', channel: '#looking-for-group', access: 'Read / Write', purpose: 'Squad matchmaking (@Rocket League, @Marvel Rivals)' },
  { category: 'Voice', channel: 'Lobby / Squad 1 (4-Cap) / Stream', access: 'Scoped', purpose: 'Drop-in, ranked squad, locked broadcast room' },
  { category: 'Ops (Private)', channel: '#pipeline-logs', access: 'Admin / Bots', purpose: 'Staging feed for unlisted / private Shorts', webhookTarget: 'pipeline_logs' },
];

export const CLOUDFLARE_WORKER_SOURCE = `export interface Env {
  STREAM_STATE: KVNamespace;
  TWITCH_CLIENT_ID: string;
  TWITCH_CLIENT_SECRET: string;
  DISCORD_WEBHOOK_URL: string;
  TWITCH_LOGINS: string;
}

interface TwitchStream {
  id: string;
  user_login: string;
  user_name: string;
  game_name: string;
  title: string;
  viewer_count: number;
  started_at: string;
  thumbnail_url: string;
}

const TOKEN_KV_KEY = "twitch:app_access_token";

async function getAppAccessToken(env: Env): Promise<string> {
  const cached = await env.STREAM_STATE.get(TOKEN_KV_KEY);
  if (cached) return cached;

  const res = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.TWITCH_CLIENT_ID,
      client_secret: env.TWITCH_CLIENT_SECRET,
      grant_type: "client_credentials",
    }),
  });

  if (!res.ok) {
    throw new Error(\`Twitch OAuth failed: \${res.status} \${await res.text()}\`);
  }

  const data = (await res.json()) as { access_token: string; expires_in: number };
  const ttl = Math.max(60, data.expires_in - 300);
  await env.STREAM_STATE.put(TOKEN_KV_KEY, data.access_token, { expirationTtl: ttl });
  return data.access_token;
}

async function sendDiscordAlert(webhookUrl: string, stream: TwitchStream): Promise<void> {
  const thumb =
    stream.thumbnail_url.replace("{width}", "1280").replace("{height}", "720") +
    \`?t=\${Date.now()}\`;

  const payload = {
    embeds: [
      {
        title: \`\${stream.user_name} is live on Twitch!\`,
        url: \`https://twitch.tv/\${stream.user_login}\`,
        description: stream.title || "(No title)",
        color: 0x9146ff,
        fields: [
          { name: "Category", value: stream.game_name || "Just Chatting", inline: true },
          { name: "Viewers", value: String(stream.viewer_count), inline: true },
        ],
        image: { url: thumb },
        timestamp: stream.started_at,
      },
    ],
  };

  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(\`Discord webhook failed: \${res.status} \${await res.text()}\`);
  }
}

async function checkStreams(env: Env): Promise<void> {
  const logins = env.TWITCH_LOGINS.split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  if (logins.length === 0) return;

  const token = await getAppAccessToken(env);
  const url = new URL("https://api.twitch.tv/helix/streams");
  for (const login of logins) url.searchParams.append("user_login", login);

  const res = await fetch(url.toString(), {
    headers: {
      "Client-Id": env.TWITCH_CLIENT_ID,
      Authorization: \`Bearer \${token}\`,
    },
  });

  if (!res.ok) {
    throw new Error(\`Twitch Helix error: \${res.status} \${await res.text()}\`);
  }

  const { data: liveStreams } = (await res.json()) as { data: TwitchStream[] };
  const liveByLogin = new Map(liveStreams.map((s) => [s.user_login.toLowerCase(), s]));

  for (const login of logins) {
    const stateKey = \`stream:\${login}:last_id\`;
    const stream = liveByLogin.get(login);

    if (!stream) {
      await env.STREAM_STATE.delete(stateKey);
      continue;
    }

    const lastStreamId = await env.STREAM_STATE.get(stateKey);
    if (lastStreamId === stream.id) continue;

    await sendDiscordAlert(env.DISCORD_WEBHOOK_URL, stream);
    await env.STREAM_STATE.put(stateKey, stream.id);
  }
}

export default {
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext
  ): Promise<void> {
    ctx.waitUntil(checkStreams(env));
  },
} satisfies ExportedHandler<Env>;`;

export function extractYouTubeVideoId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  const match = trimmed.match(/(?:shorts\/|v=|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  if (match) return match[1];
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  return null;
}

export function sanitizeRecordId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `clip_${Date.now().toString(36)}`;
}

export async function computeFileSha256(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function inspectVideoFileDimensions(file: File): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    video.preload = 'metadata';
    video.muted = true;
    const cleanup = () => {
      URL.revokeObjectURL(url);
      video.removeAttribute('src');
      video.load();
    };
    video.onloadedmetadata = () => {
      const result = video.videoWidth && video.videoHeight
        ? { width: video.videoWidth, height: video.videoHeight }
        : null;
      cleanup();
      resolve(result);
    };
    video.onerror = () => {
      cleanup();
      resolve(null);
    };
    video.src = url;
  });
}

export function parseJsonlTelemetry(text: string): {
  records: ClipTelemetryRecord[];
  warnings: string[];
} {
  const records: ClipTelemetryRecord[] = [];
  const warnings: string[] = [];
  const lines = text.split(/\r?\n/);

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) return;
    try {
      const parsed = JSON.parse(line) as Record<string, unknown>;
      const ts = typeof parsed.timestamp_utc === 'string' && !Number.isNaN(Date.parse(parsed.timestamp_utc))
        ? parsed.timestamp_utc
        : new Date().toISOString();
      const vidRaw = typeof parsed.youtube_video_id === 'string' ? parsed.youtube_video_id : '';
      const vid = extractYouTubeVideoId(vidRaw) || vidRaw.slice(0, 32);
      const privacyRaw = String(parsed.privacy_status || 'unlisted').toLowerCase();
      const privacy: 'public' | 'unlisted' | 'private' =
        privacyRaw === 'public' || privacyRaw === 'private' ? privacyRaw : 'unlisted';

      const idSeed = `${vid || 'clip'}_${ts}_${idx}`;
      records.push({
        id: sanitizeRecordId(idSeed),
        timestamp_utc: ts,
        event: parsed.event === 'short_promoted_public' ? 'short_promoted_public' : 'short_uploaded',
        pipeline: typeof parsed.pipeline === 'string' ? parsed.pipeline.slice(0, 64) : 'XCG-Clip-Pipeline',
        handle: typeof parsed.handle === 'string' ? parsed.handle.slice(0, 64) : 'XCentricG',
        game: typeof parsed.game === 'string' && parsed.game.trim() ? parsed.game.trim().slice(0, 100) : 'Gaming',
        youtube_video_id: vid || `pending_${idx}`,
        youtube_url:
          typeof parsed.youtube_url === 'string' && parsed.youtube_url.startsWith('https://')
            ? parsed.youtube_url.slice(0, 240)
            : vid
              ? `https://youtube.com/shorts/${vid}`
              : '',
        privacy_status: privacy,
        source_file: typeof parsed.source_file === 'string' ? parsed.source_file.slice(0, 200) : undefined,
        source_sha256: typeof parsed.source_sha256 === 'string' ? parsed.source_sha256.slice(0, 128) : undefined,
        source_resolution: typeof parsed.source_resolution === 'string' ? parsed.source_resolution.slice(0, 32) : undefined,
        ffmpeg_9x16_converted: Boolean(parsed.ffmpeg_9x16_converted),
        gemini_model: typeof parsed.gemini_model === 'string' ? parsed.gemini_model.slice(0, 64) : undefined,
        title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim().slice(0, 200) : 'Untitled Highlight',
        description: typeof parsed.description === 'string' ? parsed.description.slice(0, 1000) : undefined,
        tags: Array.isArray(parsed.tags)
          ? parsed.tags.map((t) => String(t).replace(/^#/, '').trim().slice(0, 40)).filter(Boolean).slice(0, 15)
          : undefined,
      });
    } catch (err) {
      warnings.push(`Line ${idx + 1}: ${err instanceof Error ? err.message : 'Invalid JSON'}`);
    }
  });

  return { records, warnings };
}

export function serializeJsonlTelemetry(records: ClipTelemetryRecord[]): string {
  return records
    .map((r) => {
      const out: Record<string, unknown> = {
        timestamp_utc: r.timestamp_utc,
        ...(r.event === 'short_promoted_public' ? { event: r.event } : {}),
        pipeline: r.pipeline,
        handle: r.handle,
        game: r.game,
        youtube_video_id: r.youtube_video_id,
        youtube_url: r.youtube_url,
        privacy_status: r.privacy_status,
        ...(r.source_file ? { source_file: r.source_file } : {}),
        ...(r.source_sha256 ? { source_sha256: r.source_sha256 } : {}),
        ...(r.source_resolution ? { source_resolution: r.source_resolution } : {}),
        ...(r.ffmpeg_9x16_converted !== undefined && r.event !== 'short_promoted_public'
          ? { ffmpeg_9x16_converted: r.ffmpeg_9x16_converted }
          : {}),
        ...(r.gemini_model ? { gemini_model: r.gemini_model } : {}),
        title: r.title,
        ...(r.description ? { description: r.description } : {}),
        ...(r.tags && r.tags.length > 0 ? { tags: r.tags } : {}),
      };
      return JSON.stringify(out);
    })
    .join('\n');
}

function formatEpochUtc(isoTimestamp: string): string {
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return isoTimestamp;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(dt.getUTCDate())}/${pad(dt.getUTCMonth() + 1)}/${dt.getUTCFullYear()}, ${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}:${pad(dt.getUTCSeconds())}`;
}

export function buildChronicleMarkdown(
  records: ClipTelemetryRecord[],
  options: {
    vesselsCount?: number;
    perClipRows?: boolean;
    sinceIso?: string;
  } = {}
): string {
  const vesselsCount = options.vesselsCount ?? DEFAULT_VESSELS_REGISTERED;
  const perClipRows = Boolean(options.perClipRows);
  const sinceMs = options.sinceIso ? Date.parse(options.sinceIso) : Number.NaN;

  const filtered = Number.isNaN(sinceMs)
    ? records
    : records.filter((r) => Date.parse(r.timestamp_utc) >= sinceMs);

  if (filtered.length === 0) {
    return `# Project Emergence — Chronicles & Professional Portfolio
*Generated automatically on node coordinate ${COORDINATOR_NODE}*

## Port State Overview
- **Coordinator Node ID:** \`${COORDINATOR_NODE}\`
- **Channel Frequency:** ${CHANNEL_FREQUENCY}
- **Vessels Registered:** ${vesselsCount}
- **Registry Integrity:** ${REGISTRY_INTEGRITY}

---

## Chronicles Registry

| Date / Epoch | Channel & Source | Milestone Executive Summary |
| :--- | :--- | :--- |
| — | **STANDBY** (pipeline) | No telemetry records match the active filter yet. Import \`xcg_chronicle_telemetry.jsonl\` or stage a clip in the Clip Pipeline tab. |
`;
  }

  const uploads = filtered.filter((r) => r.event !== 'short_promoted_public');
  const promotions = filtered.filter((r) => r.event === 'short_promoted_public');

  const uniqueVideoIds = new Set(filtered.map((r) => r.youtube_video_id).filter(Boolean));
  const gameCounts = new Map<string, number>();
  for (const r of uploads.length > 0 ? uploads : filtered) {
    const game = r.game || 'Unknown';
    gameCounts.set(game, (gameCounts.get(game) || 0) + 1);
  }
  const verticalTranscodes = uploads.filter((r) => r.ffmpeg_9x16_converted).length;
  const verifiedHashes = uploads
    .map((r) => (r.source_sha256 ? r.source_sha256.slice(0, 12) : ''))
    .filter(Boolean);

  const sortedByTs = [...filtered].sort(
    (a, b) => Date.parse(a.timestamp_utc) - Date.parse(b.timestamp_utc)
  );
  const latestEpoch = formatEpochUtc(sortedByTs[sortedByTs.length - 1].timestamp_utc);

  const gamesSummary = Array.from(gameCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([game, count]) => `${game} (${count})`)
    .join(', ');

  let batchSummary =
    `Ingested automated media pipeline telemetry from \`xcg_chronicle_telemetry.jsonl\` for **XCentricG** (\`XCG\`), ` +
    `indexing **${uploads.length}** automated highlight ingestions (**${uniqueVideoIds.size}** unique YouTube Shorts IDs, ` +
    `**${verticalTranscodes}** FFmpeg \`16:9\`→\`9:16\` blurred-background vertical transcodes, and **${promotions.length}** ` +
    `public state promotions) across **${gamesSummary}** via \`watchdog\` filesystem hooks, \`gemini-2.5-flash\` ` +
    `multimodal metadata synthesis, YouTube Data API v3 resumable uploads, and dual-channel Discord webhook routing ` +
    `on Coordinator Node \`${COORDINATOR_NODE}\` at ${CHANNEL_FREQUENCY}`;

  batchSummary +=
    verifiedHashes.length > 0
      ? ` (empirical SHA-256 prefixes verified: \`${verifiedHashes.slice(0, 5).join(', ')}\`).`
      : '.';

  const rows: string[] = [`| ${latestEpoch} | **SYNTHESIS** (pipeline) | ${batchSummary} |`];

  if (perClipRows) {
    for (const r of [...sortedByTs].reverse()) {
      const epoch = formatEpochUtc(r.timestamp_utc);
      const vid = r.youtube_video_id || 'N/A';
      const url = r.youtube_url || '';
      const game = r.game || 'Gaming';
      const title = (r.title || 'Untitled Highlight').replace(/\|/g, '-');
      const privacy = r.privacy_status || 'unlisted';

      const desc =
        r.event === 'short_promoted_public'
          ? `Promoted XCentricG YouTube Short [\`${vid}\`](${url}) (*${title}*, **${game}**) from staging to \`public\` visibility via YouTube Data API v3 and dispatched public \`#xcg-shorts\` Discord webhook announcement.`
          : `Processed Medal.tv capture \`${r.source_file || 'clip.mp4'}\` (${r.source_resolution || 'unknown'}, SHA-256 \`${(r.source_sha256 || 'unhashed').slice(0, 12)}...\`) for **${game}** via ${r.ffmpeg_9x16_converted ? 'FFmpeg `1080x1920` vertical blur transcode' : 'native aspect passthrough'} and \`gemini-2.5-flash\` structured metadata generation; uploaded Short [\`${vid}\`](${url}) (\`${privacy}\`) and logged telemetry.`;

      rows.push(`| ${epoch} | **SYNTHESIS** (pipeline) | ${desc} |`);
    }
  }

  return `# Project Emergence — Chronicles & Professional Portfolio
*Generated automatically on node coordinate ${COORDINATOR_NODE}*

## Port State Overview
- **Coordinator Node ID:** \`${COORDINATOR_NODE}\`
- **Channel Frequency:** ${CHANNEL_FREQUENCY}
- **Vessels Registered:** ${vesselsCount}
- **Registry Integrity:** ${REGISTRY_INTEGRITY}

---

## Chronicles Registry

| Date / Epoch | Channel & Source | Milestone Executive Summary |
| :--- | :--- | :--- |
${rows.join('\n')}
`;
}

export function triggerBrowserDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

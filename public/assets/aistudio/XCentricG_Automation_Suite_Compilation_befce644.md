# XCentricG (XCG) Automation & Streaming Suite — Master Compilation

**Handle:** `XCentricG`  
**Medal.tv:** [medal.tv/u/XCentricG](https://medal.tv/u/XCentricG)  
**Twitch:** [twitch.tv/xcentricg](https://www.twitch.tv/xcentricg)  
**Discord Server:** [discord.gg/g8j3ynF6S](https://discord.gg/g8j3ynF6S)  
**Chronicle Node Coordinate:** `ESP32_01` (`1.618 Hz`)

---

## 1. Architecture Overview

The XCG ecosystem is split into three decoupled, zero-conflict layers:

1. **Live Broadcast & Routing:**
   - **Xbox (Console):** Streams directly to Twitch (or via **Lightstream Studio** / **Streamlabs Console** for cloud overlays and multistreaming).
   - **PC:** **Streamlabs Desktop** / **OBS Studio** with Dual Output (16:9 horizontal + 9:16 vertical) and Selective Recording.
   - **Serverless Go-Live Alerts:** **Cloudflare Worker** (`twitch-live-alert`) polling Twitch Helix every 2 minutes with Workers KV deduplication, posting to Discord `#live-now`.
2. **Post-Capture Clip Pipeline (`xcg_clip_pipeline.py`):**
   - Watches Medal.tv rendered `.mp4` output directory via `watchdog`.
   - Computes empirical **SHA-256** checksum of source clip.
   - Inspects aspect ratio via `ffprobe`; converts landscape `16:9` clips to `1080x1920` (`9:16`) with blurred full-height background and centered sharp foreground via **FFmpeg**.
   - Sends video + game subfolder context to **Gemini API** (`gemini-2.5-flash`) with Pydantic structured JSON schema (`ShortMetadata`).
   - Uploads packaged Short to **YouTube Data API v3** (`categoryId: 20`).
   - Appends immutable telemetry record to `xcg_chronicle_telemetry.jsonl`.
   - Regenerates `Project_Emergence_XCG_Chronicle_Entry.md` and upserts to **Google Drive** (`drive.file` scope).
   - Routes Discord webhook embeds based on privacy:
     - `unlisted` / `private` → Private `#pipeline-logs` (amber accent, includes source file & SHA-256 prefix).
     - `public` → Public `#xcg-shorts` (purple accent, optional `<@&ROLE_ID>` ping).
3. **Promotion & Chronicle Sync:**
   - **`promote_short.py`:** CLI helper that flips an unlisted YouTube Short to `public`, posts the public `#xcg-shorts` webhook embed with role ping, logs the promotion event to JSONL, and syncs the updated Chronicle to Google Drive.
   - **`format_chronicle_log.py`:** Standalone CLI & imported module that formats JSONL telemetry into the canonical **Project Emergence — Chronicles & Professional Portfolio** Markdown schema and upserts it to Google Drive.

---

## 2. Project Directory Layout

Keep all scripts, credentials, tokens, and logs in a single directory (e.g., `C:\Users\Adrian\Projects\XCG\`) so `BASE_DIR = Path(__file__).resolve().parent` resolves identically from interactive terminals and Windows Task Scheduler.

```text
C:\Users\Adrian\Projects\XCG\
├── xcg_clip_pipeline.py                      # Main Medal.tv watcher + FFmpeg + Gemini + YouTube + Discord + Drive
├── promote_short.py                          # CLI to flip unlisted Shorts to public + announce + update Chronicle
├── format_chronicle_log.py                   # JSONL-to-Markdown Chronicle generator + Google Drive upsert module
├── .env                                      # API keys, Discord webhook URLs, Role ID, Drive folder ID (gitignored)
├── client_secrets.json                       # Google Cloud OAuth 2.0 Desktop App credentials (YouTube + Drive APIs)
├── token.json                                # Cached YouTube OAuth token (scope: youtube)
├── token_drive.json                          # Cached Google Drive OAuth token (scope: drive.file)
├── xcg_chronicle_telemetry.jsonl             # Append-only telemetry log (SHA-256, timestamps, Video IDs)
├── Project_Emergence_XCG_Chronicle_Entry.md  # Latest rendered Chronicle Markdown synced to Google Drive
└── xcg_pipeline.log                          # Silent background service log file for pythonw.exe
```

---

## 3. Environment Configuration (`.env`)

```env
# --- Gemini AI Studio ---
GEMINI_API_KEY=your_gemini_api_key_here

# --- Discord Webhooks & Role Ping ---
DISCORD_PUBLIC_WEBHOOK_URL=https://discord.com/api/webhooks/YOUR_PUBLIC_ID/YOUR_PUBLIC_TOKEN
DISCORD_LOGS_WEBHOOK_URL=https://discord.com/api/webhooks/YOUR_PRIVATE_LOGS_ID/YOUR_PRIVATE_LOGS_TOKEN
DISCORD_PING_ROLE_ID=123456789012345678

# --- Project Emergence Chronicle Drive Sync ---
ENABLE_CHRONICLE_DRIVE_SYNC=true
CHRONICLE_DRIVE_FOLDER_ID=your_target_drive_folder_id_here
```

> **Security Note:** Never commit `.env`, `client_secrets.json`, `token.json`, or `token_drive.json` to Git. Regenerate any Discord webhook token exposed in screenshots or public logs via **Server Settings → Integrations → Webhooks**.

---

## 4. Python Dependencies

```bash
pip install google-genai google-api-python-client google-auth-oauthlib google-auth-httplib2 watchdog pydantic requests python-dotenv
```

Ensure **`ffmpeg`** and **`ffprobe`** are installed and available on your Windows `PATH` (e.g., `winget install Gyan.FFmpeg`).

---

## 5. Source Code

### 5.1 `format_chronicle_log.py`

```python
import os
import json
import argparse
from datetime import datetime, timezone
from pathlib import Path
from collections import Counter
from dotenv import load_dotenv

from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from google.auth.transport.requests import Request
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload

# --- Paths & Environment Setup ---
BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

DEFAULT_JSONL_PATH = BASE_DIR / "xcg_chronicle_telemetry.jsonl"
DEFAULT_OUTPUT_PATH = BASE_DIR / "Project_Emergence_XCG_Chronicle_Entry.md"
DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive.file"]

# --- Canonical Node Constants ---
COORDINATOR_NODE = "ESP32_01"
CHANNEL_FREQUENCY = "1.618 Hz"
VESSELS_REGISTERED = 1093
REGISTRY_INTEGRITY = "SECURE // FULL ATLAS STANDBY"

def load_telemetry(jsonl_path: Path, since_iso: str | None = None) -> list[dict]:
    if not jsonl_path.exists():
        raise FileNotFoundError(f"Telemetry file not found: {jsonl_path}")

    since_dt = datetime.fromisoformat(since_iso) if since_iso else None
    records = []

    with jsonl_path.open("r", encoding="utf-8") as f:
        for line_num, line in enumerate(f, start=1):
            line = line.strip()
            if not line:
                continue
            try:
                entry = json.loads(line)
                if since_dt:
                    ts = datetime.fromisoformat(entry["timestamp_utc"])
                    if ts < since_dt:
                        continue
                records.append(entry)
            except (json.JSONDecodeError, KeyError, ValueError) as e:
                print(f"[Warning] Skipping malformed record on line {line_num}: {e}")

    return records

def format_epoch(iso_timestamp: str) -> str:
    dt = datetime.fromisoformat(iso_timestamp).astimezone(timezone.utc)
    return dt.strftime("%d/%m/%Y, %H:%M:%S")

def build_chronicle_markdown(records: list[dict], vessels_count: int, per_clip_rows: bool = False) -> str:
    if not records:
        raise ValueError("No telemetry records matched the specified filter.")

    uploads = [r for r in records if r.get("event") != "short_promoted_public"]
    promotions = [r for r in records if r.get("event") == "short_promoted_public"]

    unique_video_ids = {r["youtube_video_id"] for r in records if "youtube_video_id" in r}
    game_counts = Counter(r.get("game", "Unknown") for r in uploads or records)
    vertical_transcodes = sum(1 for r in uploads if r.get("ffmpeg_9x16_converted"))
    verified_hashes = [r["source_sha256"][:12] for r in uploads if r.get("source_sha256")]

    latest_ts = max(r["timestamp_utc"] for r in records)
    latest_epoch = format_epoch(latest_ts)
    games_summary = ", ".join(f"{game} ({count})" for game, count in game_counts.most_common())

    batch_summary = (
        f"Ingested automated media pipeline telemetry from `xcg_chronicle_telemetry.jsonl` for **XCentricG** (`XCG`), "
        f"indexing **{len(uploads)}** automated highlight ingestions (**{len(unique_video_ids)}** unique YouTube Shorts IDs, "
        f"**{vertical_transcodes}** FFmpeg `16:9`→`9:16` blurred-background vertical transcodes, and **{len(promotions)}** "
        f"public state promotions) across **{games_summary}** via `watchdog` filesystem hooks, `gemini-2.5-flash` "
        f"multimodal metadata synthesis, YouTube Data API v3 resumable uploads, and dual-channel Discord webhook routing "
        f"on Coordinator Node `{COORDINATOR_NODE}` at {CHANNEL_FREQUENCY}"
    )
    if verified_hashes:
        batch_summary += f" (empirical SHA-256 prefixes verified: `{', '.join(verified_hashes[:5])}`)."
    else:
        batch_summary += "."

    rows = [f"| {latest_epoch} | **SYNTHESIS** (pipeline) | {batch_summary} |"]

    if per_clip_rows:
        for r in reversed(records):
            epoch = format_epoch(r["timestamp_utc"])
            vid = r.get("youtube_video_id", "N/A")
            url = r.get("youtube_url", "")
            game = r.get("game", "Gaming")
            title = r.get("title", "Untitled Highlight").replace("|", "-")
            privacy = r.get("privacy_status", "unlisted")

            if r.get("event") == "short_promoted_public":
                row_desc = (
                    f"Promoted XCentricG YouTube Short [`{vid}`]({url}) (*{title}*, **{game}**) "
                    f"from staging to `public` visibility via YouTube Data API v3 and dispatched public `#xcg-shorts` "
                    f"Discord webhook announcement."
                )
            else:
                sha_short = r.get("source_sha256", "unhashed")[:12]
                res = r.get("source_resolution", "unknown")
                transcode_note = (
                    "FFmpeg `1080x1920` vertical blur transcode"
                    if r.get("ffmpeg_9x16_converted")
                    else "native aspect passthrough"
                )
                row_desc = (
                    f"Processed Medal.tv capture `{r.get('source_file', 'clip.mp4')}` ({res}, SHA-256 `{sha_short}...`) "
                    f"for **{game}** via {transcode_note} and `gemini-2.5-flash` structured metadata generation; "
                    f"uploaded Short [`{vid}`]({url}) (`{privacy}`) and logged telemetry."
                )
            rows.append(f"| {epoch} | **SYNTHESIS** (pipeline) | {row_desc} |")

    table_rows = "\n".join(rows)

    return (
        f"# Project Emergence — Chronicles & Professional Portfolio\n"
        f"*Generated automatically on node coordinate {COORDINATOR_NODE}*\n\n"
        f"## Port State Overview\n"
        f"- **Coordinator Node ID:** `{COORDINATOR_NODE}`\n"
        f"- **Channel Frequency:** {CHANNEL_FREQUENCY}\n"
        f"- **Vessels Registered:** {vessels_count}\n"
        f"- **Registry Integrity:** {REGISTRY_INTEGRITY}\n\n"
        f"---\n\n"
        f"## Chronicles Registry\n\n"
        f"| Date / Epoch | Channel & Source | Milestone Executive Summary |\n"
        f"| :--- | :--- | :--- |\n"
        f"{table_rows}\n"
    )

def get_drive_service():
    token_path = BASE_DIR / "token_drive.json"
    secrets_path = BASE_DIR / "client_secrets.json"
    creds = None

    if token_path.exists():
        creds = Credentials.from_authorized_user_file(str(token_path), DRIVE_SCOPES)
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            flow = InstalledAppFlow.from_client_secrets_file(str(secrets_path), DRIVE_SCOPES)
            creds = flow.run_local_server(port=0)
        token_path.write_text(creds.to_json())
    return build("drive", "v3", credentials=creds)

def sync_markdown_to_drive(
    local_md_path: Path,
    folder_id: str | None = None,
    convert_to_gdoc: bool = False,
) -> dict:
    drive = get_drive_service()
    target_name = local_md_path.stem if convert_to_gdoc else local_md_path.name
    escaped_name = target_name.replace("'", "\\'")

    query_parts = [f"name = '{escaped_name}'", "trashed = false"]
    if folder_id:
        query_parts.append(f"'{folder_id}' in parents")

    search_resp = (
        drive.files()
        .list(
            q=" and ".join(query_parts),
            spaces="drive",
            fields="files(id, name, webViewLink, modifiedTime)",
            pageSize=5,
        )
        .execute()
    )
    existing_files = search_resp.get("files", [])
    media = MediaFileUpload(str(local_md_path), mimetype="text/markdown", resumable=False)

    if existing_files:
        existing_id = existing_files[0]["id"]
        updated = (
            drive.files()
            .update(
                fileId=existing_id,
                media_body=media,
                fields="id, name, webViewLink, modifiedTime",
            )
            .execute()
        )
        print(f"[Drive] Updated existing file '{updated['name']}' -> {updated.get('webViewLink')}")
        return updated

    metadata: dict = {"name": target_name}
    if folder_id:
        metadata["parents"] = [folder_id]
    if convert_to_gdoc:
        metadata["mimeType"] = "application/vnd.google-apps.document"

    created = (
        drive.files()
        .create(
            body=metadata,
            media_body=media,
            fields="id, name, webViewLink, modifiedTime",
        )
        .execute()
    )
    print(f"[Drive] Created new file '{created['name']}' -> {created.get('webViewLink')}")
    return created

def main():
    parser = argparse.ArgumentParser(
        description="Format xcg_chronicle_telemetry.jsonl into a Project Emergence Chronicle entry and sync to Drive."
    )
    parser.add_argument("--input", type=Path, default=DEFAULT_JSONL_PATH)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_PATH)
    parser.add_argument("--since", type=str, default=None)
    parser.add_argument("--vessels", type=int, default=VESSELS_REGISTERED)
    parser.add_argument("--detailed", action="store_true")
    parser.add_argument("--drive-sync", action="store_true")
    parser.add_argument(
        "--drive-folder-id",
        type=str,
        default=os.environ.get("CHRONICLE_DRIVE_FOLDER_ID", "").strip() or None,
    )
    parser.add_argument("--as-gdoc", action="store_true")
    args = parser.parse_args()

    records = load_telemetry(args.input, since_iso=args.since)
    markdown_output = build_chronicle_markdown(records, vessels_count=args.vessels, per_clip_rows=args.detailed)

    args.output.write_text(markdown_output, encoding="utf-8")
    print(f"[Chronicle] Formatted {len(records)} telemetry record(s) -> {args.output}")

    if args.drive_sync:
        sync_markdown_to_drive(
            local_md_path=args.output,
            folder_id=args.drive_folder_id,
            convert_to_gdoc=args.as_gdoc,
        )

if __name__ == "__main__":
    main()
```

### 5.2 `xcg_clip_pipeline.py`

```python
import os
import time
import json
import hashlib
import logging
import subprocess
import tempfile
import requests
from datetime import datetime, timezone
from pathlib import Path
from dotenv import load_dotenv
from pydantic import BaseModel, Field
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler

from google import genai
from google.genai import types
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from google.auth.transport.requests import Request
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload

from format_chronicle_log import (
    DEFAULT_OUTPUT_PATH as CHRONICLE_MD_PATH,
    VESSELS_REGISTERED,
    load_telemetry,
    build_chronicle_markdown,
    sync_markdown_to_drive,
)

# --- Paths & Environment Setup ---
BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

CHRONICLE_JSONL_PATH = BASE_DIR / "xcg_chronicle_telemetry.jsonl"

logging.basicConfig(
    filename=BASE_DIR / "xcg_pipeline.log",
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logging.getLogger().addHandler(logging.StreamHandler())

# --- Configuration ---
MEDAL_CLIPS_DIR = r"C:\Users\YourName\Videos\Medal\Clips"  # Update to your Medal rendered/clips path
GEMINI_MODEL = "gemini-2.5-flash"
YOUTUBE_SCOPES = ["https://www.googleapis.com/auth/youtube"]
DEFAULT_PRIVACY = "unlisted"  # Change to "public" to route to #xcg-shorts + trigger role ping

DISCORD_PUBLIC_WEBHOOK_URL = os.environ.get("DISCORD_PUBLIC_WEBHOOK_URL", "").strip()
DISCORD_LOGS_WEBHOOK_URL = os.environ.get("DISCORD_LOGS_WEBHOOK_URL", "").strip()
DISCORD_PING_ROLE_ID = os.environ.get("DISCORD_PING_ROLE_ID", "").strip()
ENABLE_CHRONICLE_DRIVE_SYNC = os.environ.get("ENABLE_CHRONICLE_DRIVE_SYNC", "true").lower() == "true"
CHRONICLE_DRIVE_FOLDER_ID = os.environ.get("CHRONICLE_DRIVE_FOLDER_ID", "").strip() or None

COLOR_PUBLIC = 0x9146FF
COLOR_STAGING = 0xF59E0B

class ShortMetadata(BaseModel):
    title: str = Field(description="Catchy YouTube Shorts title under 70 chars, including #Shorts")
    description: str = Field(description="2-line description with #XCentricG and #Shorts hashtags")
    tags: list[str] = Field(description="8 to 12 relevant gaming SEO tags without # symbols")

def get_youtube_service():
    token_path = BASE_DIR / "token.json"
    secrets_path = BASE_DIR / "client_secrets.json"
    creds = None

    if token_path.exists():
        creds = Credentials.from_authorized_user_file(str(token_path), YOUTUBE_SCOPES)
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            flow = InstalledAppFlow.from_client_secrets_file(str(secrets_path), YOUTUBE_SCOPES)
            creds = flow.run_local_server(port=0)
        token_path.write_text(creds.to_json())
    return build("youtube", "v3", credentials=creds)

def wait_for_file_ready(filepath: Path, timeout: int = 60) -> bool:
    last_size = -1
    elapsed = 0
    while elapsed < timeout:
        try:
            current_size = filepath.stat().st_size
            if current_size > 0 and current_size == last_size:
                return True
            last_size = current_size
        except FileNotFoundError:
            pass
        time.sleep(2)
        elapsed += 2
    return False

def compute_sha256(filepath: Path) -> str:
    hasher = hashlib.sha256()
    with filepath.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            hasher.update(chunk)
    return hasher.hexdigest()

def get_video_dimensions(video_path: Path) -> tuple[int, int]:
    cmd = [
        "ffprobe",
        "-v", "error",
        "-select_streams", "v:0",
        "-show_entries", "stream=width,height",
        "-of", "csv=p=0:s=x",
        str(video_path),
    ]
    output = subprocess.check_output(cmd, text=True).strip()
    width_str, height_str = output.split("x")
    return int(width_str), int(height_str)

def convert_to_vertical_blur(input_path: Path) -> tuple[Path, bool, str]:
    width, height = get_video_dimensions(input_path)
    source_res = f"{width}x{height}"

    if height >= width:
        logging.info(f"[FFmpeg] {input_path.name} is already vertical/square ({source_res}); skipping crop.")
        return input_path, False, source_res

    temp_dir = Path(tempfile.gettempdir())
    output_path = temp_dir / f"xcg_vertical_{int(time.time())}_{input_path.name}"

    filter_complex = (
        "[0:v]scale=1080:1920:force_original_aspect_ratio=increase,"
        "crop=1080:1920,boxblur=20:2[bg];"
        "[0:v]scale=1080:-2[fg];"
        "[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1"
    )

    cmd = [
        "ffmpeg",
        "-y",
        "-i", str(input_path),
        "-filter_complex", filter_complex,
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "20",
        "-c:a", "copy",
        "-movflags", "+faststart",
        str(output_path),
    ]

    logging.info(f"[FFmpeg] Converting {input_path.name} ({source_res}) -> 1080x1920 vertical...")
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    logging.info(f"[FFmpeg] Vertical render complete: {output_path.name}")
    return output_path, True, source_res

def generate_metadata_with_gemini(client: genai.Client, video_path: Path, game_name: str) -> ShortMetadata:
    logging.info(f"[Gemini] Uploading {video_path.name} (Game: {game_name}) for analysis...")
    uploaded_video = client.files.upload(file=str(video_path))

    while uploaded_video.state.name == "PROCESSING":
        time.sleep(3)
        uploaded_video = client.files.get(name=uploaded_video.name)

    if uploaded_video.state.name != "ACTIVE":
        raise RuntimeError(f"Gemini video processing failed: {uploaded_video.state.name}")

    prompt = (
        f"Analyze this gameplay highlight clip for the gaming channel XCentricG (XCG). "
        f"Detected game folder: '{game_name}'. "
        f"Generate a high-retention YouTube Shorts title (must include #Shorts), "
        f"a concise description including #XCentricG and #Shorts, and relevant search tags."
    )

    response = client.models.generate_content(
        model=GEMINI_MODEL,
        contents=[uploaded_video, prompt],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=ShortMetadata,
            temperature=0.7,
        ),
    )

    client.files.delete(name=uploaded_video.name)
    return ShortMetadata.model_validate_json(response.text)

def upload_to_youtube(youtube, video_path: Path, meta: ShortMetadata) -> str:
    logging.info(f"[YouTube] Uploading '{meta.title}' (Privacy: {DEFAULT_PRIVACY})...")
    body = {
        "snippet": {
            "title": meta.title[:100],
            "description": meta.description,
            "tags": meta.tags,
            "categoryId": "20",
        },
        "status": {
            "privacyStatus": DEFAULT_PRIVACY,
            "selfDeclaredMadeForKids": False,
        },
    }

    media = MediaFileUpload(str(video_path), mimetype="video/mp4", chunksize=1024 * 1024, resumable=True)
    request = youtube.videos().insert(part="snippet,status", body=body, media_body=media)

    response = None
    while response is None:
        status, response = request.next_chunk()
        if status:
            logging.info(f"[YouTube] Upload progress: {int(status.progress() * 100)}%")

    video_id = response["id"]
    logging.info(f"[YouTube] Complete! Video ID: {video_id} -> https://youtube.com/shorts/{video_id}")
    return video_id

def log_chronicle_telemetry(
    filepath: Path,
    sha256_hash: str,
    game_name: str,
    source_resolution: str,
    converted_vertical: bool,
    video_id: str,
    meta: ShortMetadata,
):
    record = {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "pipeline": "XCG-Clip-Pipeline",
        "handle": "XCentricG",
        "game": game_name,
        "youtube_video_id": video_id,
        "youtube_url": f"https://youtube.com/shorts/{video_id}",
        "privacy_status": DEFAULT_PRIVACY,
        "source_file": filepath.name,
        "source_sha256": sha256_hash,
        "source_resolution": source_resolution,
        "ffmpeg_9x16_converted": converted_vertical,
        "gemini_model": GEMINI_MODEL,
        "title": meta.title,
        "description": meta.description,
        "tags": meta.tags,
    }

    with CHRONICLE_JSONL_PATH.open("a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")

    logging.info(f"[Chronicle] Telemetry appended to {CHRONICLE_JSONL_PATH.name} ({video_id})")

def sync_chronicle_to_drive_safe():
    if not ENABLE_CHRONICLE_DRIVE_SYNC:
        return

    try:
        records = load_telemetry(CHRONICLE_JSONL_PATH)
        markdown_output = build_chronicle_markdown(
            records,
            vessels_count=VESSELS_REGISTERED,
            per_clip_rows=True,
        )
        CHRONICLE_MD_PATH.write_text(markdown_output, encoding="utf-8")

        drive_file = sync_markdown_to_drive(
            local_md_path=CHRONICLE_MD_PATH,
            folder_id=CHRONICLE_DRIVE_FOLDER_ID,
            convert_to_gdoc=False,
        )
        logging.info(f"[Chronicle Drive] Synced '{drive_file.get('name')}' -> {drive_file.get('webViewLink')}")
    except Exception as e:
        logging.error(f"[Chronicle Drive] Sync failed (local JSONL preserved): {e}")

def notify_discord_webhook(
    video_id: str,
    game_name: str,
    filepath: Path,
    sha256_hash: str,
    meta: ShortMetadata,
):
    shorts_url = f"https://youtube.com/shorts/{video_id}"
    thumbnail_url = f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"
    formatted_tags = ", ".join(f"`#{tag}`" for tag in meta.tags[:8])
    is_public = DEFAULT_PRIVACY.lower() == "public"

    if is_public:
        target_webhook = DISCORD_PUBLIC_WEBHOOK_URL
        target_label = "#xcg-shorts (public)"
        embed_color = COLOR_PUBLIC
        role_prefix = f"<@&{DISCORD_PING_ROLE_ID}> " if DISCORD_PING_ROLE_ID else ""
        allowed_mentions = {"roles": [DISCORD_PING_ROLE_ID]} if DISCORD_PING_ROLE_ID else {"parse": []}
        content_msg = f"{role_prefix}New **XCentricG** Short live: {shorts_url}"
        fields = [
            {"name": "Game", "value": game_name, "inline": True},
            {"name": "Tags", "value": formatted_tags or "None", "inline": False},
        ]
    else:
        target_webhook = DISCORD_LOGS_WEBHOOK_URL
        target_label = "#pipeline-logs (staging)"
        embed_color = COLOR_STAGING
        allowed_mentions = {"parse": []}
        content_msg = f"**[Staging • {DEFAULT_PRIVACY.upper()}]** Ready for review: {shorts_url}"
        fields = [
            {"name": "Game", "value": game_name, "inline": True},
            {"name": "Visibility", "value": DEFAULT_PRIVACY.capitalize(), "inline": True},
            {"name": "Source File", "value": f"`{filepath.name}`", "inline": False},
            {"name": "SHA-256 (Prefix)", "value": f"`{sha256_hash[:16]}...`", "inline": True},
            {"name": "Generated Tags", "value": formatted_tags or "None", "inline": False},
        ]

    if not target_webhook:
        logging.warning(f"[Discord] Webhook URL not configured for {target_label}; skipping notification.")
        return

    payload = {
        "username": "XCG Clip Pipeline",
        "content": content_msg,
        "allowed_mentions": allowed_mentions,
        "embeds": [
            {
                "title": meta.title,
                "url": shorts_url,
                "description": meta.description,
                "color": embed_color,
                "fields": fields,
                "thumbnail": {"url": thumbnail_url},
                "footer": {"text": f"XCentricG • Routed to {target_label}"},
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
        ],
    }

    resp = requests.post(target_webhook, json=payload, timeout=15)
    if resp.status_code in (200, 204):
        logging.info(f"[Discord] Embed posted to {target_label}.")
    else:
        logging.error(f"[Discord] Webhook failed for {target_label} ({resp.status_code}): {resp.text}")

class MedalClipHandler(FileSystemEventHandler):
    def __init__(self, gemini_client: genai.Client, youtube_service):
        self.gemini = gemini_client
        self.youtube = youtube_service
        self.processed = set()

    def on_created(self, event):
        if event.is_directory:
            return
        filepath = Path(event.src_path)

        if filepath.suffix.lower() != ".mp4" or filepath.name.startswith("xcg_vertical_"):
            return
        if str(filepath) in self.processed:
            return

        self.processed.add(str(filepath))
        game_name = filepath.parent.name
        logging.info(f"[Watcher] New clip detected: {filepath.name} ({game_name})")

        if not wait_for_file_ready(filepath):
            logging.error(f"[Watcher] Timed out waiting for file lock release: {filepath.name}")
            return

        upload_target = filepath
        is_temp = False

        try:
            file_hash = compute_sha256(filepath)
            upload_target, is_temp, source_res = convert_to_vertical_blur(filepath)
            metadata = generate_metadata_with_gemini(self.gemini, filepath, game_name)
            logging.info(f"[Gemini] Generated Title: {metadata.title}")
            video_id = upload_to_youtube(self.youtube, upload_target, metadata)

            log_chronicle_telemetry(
                filepath=filepath,
                sha256_hash=file_hash,
                game_name=game_name,
                source_resolution=source_res,
                converted_vertical=is_temp,
                video_id=video_id,
                meta=metadata,
            )

            sync_chronicle_to_drive_safe()
            notify_discord_webhook(video_id, game_name, filepath, file_hash, metadata)

        except subprocess.CalledProcessError as e:
            logging.error(f"[FFmpeg] Conversion failed for {filepath.name}: {e.stderr.decode(errors='ignore')}")
        except Exception as e:
            logging.error(f"[Error] Pipeline failed for {filepath.name}: {e}")
        finally:
            if is_temp and upload_target.exists():
                upload_target.unlink()
                logging.info(f"[Cleanup] Removed temp vertical file: {upload_target.name}")

if __name__ == "__main__":
    if "GEMINI_API_KEY" not in os.environ:
        raise EnvironmentError("Set GEMINI_API_KEY in .env before running.")

    gemini_client = genai.Client()
    youtube_service = get_youtube_service()

    event_handler = MedalClipHandler(gemini_client, youtube_service)
    observer = Observer()
    observer.schedule(event_handler, MEDAL_CLIPS_DIR, recursive=True)
    observer.start()

    logging.info(f"[XCG Pipeline] Watching '{MEDAL_CLIPS_DIR}' (Mode: {DEFAULT_PRIVACY})...")
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        observer.stop()
    observer.join()
```

### 5.3 `promote_short.py`

```python
import os
import re
import sys
import json
import argparse
import requests
from datetime import datetime, timezone
from pathlib import Path
from dotenv import load_dotenv

from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from google.auth.transport.requests import Request
from googleapiclient.discovery import build

from format_chronicle_log import (
    DEFAULT_OUTPUT_PATH as CHRONICLE_MD_PATH,
    VESSELS_REGISTERED,
    load_telemetry,
    build_chronicle_markdown,
    sync_markdown_to_drive,
)

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

CHRONICLE_JSONL_PATH = BASE_DIR / "xcg_chronicle_telemetry.jsonl"
YOUTUBE_SCOPES = ["https://www.googleapis.com/auth/youtube"]

DISCORD_PUBLIC_WEBHOOK_URL = os.environ.get("DISCORD_PUBLIC_WEBHOOK_URL", "").strip()
DISCORD_PING_ROLE_ID = os.environ.get("DISCORD_PING_ROLE_ID", "").strip()
ENABLE_CHRONICLE_DRIVE_SYNC = os.environ.get("ENABLE_CHRONICLE_DRIVE_SYNC", "true").lower() == "true"
CHRONICLE_DRIVE_FOLDER_ID = os.environ.get("CHRONICLE_DRIVE_FOLDER_ID", "").strip() or None
COLOR_PUBLIC = 0x9146FF

def extract_video_id(raw_input: str) -> str:
    raw_input = raw_input.strip()
    match = re.search(r"(?:shorts/|v=|youtu\.be/)([A-Za-z0-9_-]{11})", raw_input)
    if match:
        return match.group(1)
    if re.fullmatch(r"[A-Za-z0-9_-]{11}", raw_input):
        return raw_input
    raise ValueError(f"Could not parse a valid 11-character YouTube Video ID from: '{raw_input}'")

def get_youtube_service():
    token_path = BASE_DIR / "token.json"
    secrets_path = BASE_DIR / "client_secrets.json"
    creds = None

    if token_path.exists():
        creds = Credentials.from_authorized_user_file(str(token_path), YOUTUBE_SCOPES)
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            flow = InstalledAppFlow.from_client_secrets_file(str(secrets_path), YOUTUBE_SCOPES)
            creds = flow.run_local_server(port=0)
        token_path.write_text(creds.to_json())
    return build("youtube", "v3", credentials=creds)

def find_chronicle_record(video_id: str) -> dict | None:
    if not CHRONICLE_JSONL_PATH.exists():
        return None
    latest_match = None
    with CHRONICLE_JSONL_PATH.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                entry = json.loads(line)
                if entry.get("youtube_video_id") == video_id:
                    latest_match = entry
            except json.JSONDecodeError:
                continue
    return latest_match

def set_video_public(youtube, video_id: str) -> dict:
    list_resp = youtube.videos().list(part="snippet,status", id=video_id).execute()
    items = list_resp.get("items", [])
    if not items:
        raise RuntimeError(f"Video ID '{video_id}' not found on the authorized YouTube channel.")

    video = items[0]
    current_privacy = video["status"].get("privacyStatus")
    if current_privacy == "public":
        print(f"[YouTube] Video '{video_id}' is already public.")
        return video

    update_body = {
        "id": video_id,
        "status": {
            "privacyStatus": "public",
            "selfDeclaredMadeForKids": video["status"].get("selfDeclaredMadeForKids", False),
        },
    }

    updated_video = youtube.videos().update(part="status,snippet", body=update_body).execute()
    new_privacy = updated_video["status"]["privacyStatus"]
    print(f"[YouTube] Updated '{video_id}' privacy: {current_privacy} -> {new_privacy}")
    return updated_video

def announce_public_short(video_id: str, game_name: str, title: str, description: str, tags: list[str]):
    if not DISCORD_PUBLIC_WEBHOOK_URL:
        raise EnvironmentError("DISCORD_PUBLIC_WEBHOOK_URL is not set in .env.")

    shorts_url = f"https://youtube.com/shorts/{video_id}"
    thumbnail_url = f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"
    formatted_tags = ", ".join(f"`#{tag}`" for tag in tags[:8])

    role_prefix = f"<@&{DISCORD_PING_ROLE_ID}> " if DISCORD_PING_ROLE_ID else ""
    allowed_mentions = {"roles": [DISCORD_PING_ROLE_ID]} if DISCORD_PING_ROLE_ID else {"parse": []}

    payload = {
        "username": "XCG Clip Pipeline",
        "content": f"{role_prefix}New **XCentricG** Short live: {shorts_url}",
        "allowed_mentions": allowed_mentions,
        "embeds": [
            {
                "title": title,
                "url": shorts_url,
                "description": description,
                "color": COLOR_PUBLIC,
                "fields": [
                    {"name": "Game", "value": game_name, "inline": True},
                    {"name": "Tags", "value": formatted_tags or "None", "inline": False},
                ],
                "thumbnail": {"url": thumbnail_url},
                "footer": {"text": "XCentricG • Routed to #xcg-shorts (public)"},
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
        ],
    }

    resp = requests.post(DISCORD_PUBLIC_WEBHOOK_URL, json=payload, timeout=15)
    if resp.status_code in (200, 204):
        print(f"[Discord] Public announcement posted to #xcg-shorts for {shorts_url}")
    else:
        raise RuntimeError(f"Discord webhook failed ({resp.status_code}): {resp.text}")

def log_promotion_event(video_id: str, game_name: str, title: str):
    record = {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "event": "short_promoted_public",
        "pipeline": "XCG-Clip-Pipeline",
        "handle": "XCentricG",
        "game": game_name,
        "youtube_video_id": video_id,
        "youtube_url": f"https://youtube.com/shorts/{video_id}",
        "privacy_status": "public",
        "title": title,
    }
    with CHRONICLE_JSONL_PATH.open("a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")
    print(f"[Chronicle] Logged public promotion to {CHRONICLE_JSONL_PATH.name}")

def sync_chronicle_to_drive_safe():
    if not ENABLE_CHRONICLE_DRIVE_SYNC:
        print("[Chronicle Drive] ENABLE_CHRONICLE_DRIVE_SYNC is false; skipping Drive sync.")
        return

    try:
        records = load_telemetry(CHRONICLE_JSONL_PATH)
        markdown_output = build_chronicle_markdown(
            records,
            vessels_count=VESSELS_REGISTERED,
            per_clip_rows=True,
        )
        CHRONICLE_MD_PATH.write_text(markdown_output, encoding="utf-8")
        print(f"[Chronicle] Regenerated {CHRONICLE_MD_PATH.name} ({len(records)} total record(s))")

        sync_markdown_to_drive(
            local_md_path=CHRONICLE_MD_PATH,
            folder_id=CHRONICLE_DRIVE_FOLDER_ID,
            convert_to_gdoc=False,
        )
    except Exception as e:
        print(f"[Warning] Drive sync failed (local JSONL preserved): {e}", file=sys.stderr)

def main():
    parser = argparse.ArgumentParser(
        description="Promote an unlisted XCentricG YouTube Short to public, announce in #xcg-shorts, and sync Chronicle to Drive."
    )
    parser.add_argument("video", help="YouTube Video ID or full Shorts URL from #pipeline-logs")
    parser.add_argument("--game", default=None)
    parser.add_argument("--skip-discord", action="store_true")
    parser.add_argument("--skip-drive", action="store_true")
    args = parser.parse_args()

    video_id = extract_video_id(args.video)
    youtube = get_youtube_service()

    video_resource = set_video_public(youtube, video_id)
    snippet = video_resource.get("snippet", {})

    telemetry = find_chronicle_record(video_id) or {}
    game_name = args.game or telemetry.get("game") or "Gaming"
    title = telemetry.get("title") or snippet.get("title", f"XCentricG Highlight ({video_id})")
    description = telemetry.get("description") or snippet.get("description", "")
    tags = telemetry.get("tags") or snippet.get("tags", [])

    if not args.skip_discord:
        announce_public_short(video_id, game_name, title, description, tags)

    log_promotion_event(video_id, game_name, title)

    if not args.skip_drive:
        sync_chronicle_to_drive_safe()

if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"[Error] {e}", file=sys.stderr)
        sys.exit(1)
```

---

## 6. Windows Silent Background Startup (Task Scheduler)

1. Run once interactively in your terminal to generate `token_drive.json` and `token.json`:
   ```powershell
   python format_chronicle_log.py --drive-sync
   python xcg_clip_pipeline.py
   ```
   *(Press `Ctrl+C` after verifying `[XCG Pipeline] Watching ...` appears.)*

2. Register the silent `pythonw.exe` background task in PowerShell:
   ```powershell
   $Action = New-ScheduledTaskAction `
     -Execute "C:\Path\To\Your\pythonw.exe" `
     -Argument "C:\Path\To\Your\xcg_clip_pipeline.py" `
     -WorkingDirectory "C:\Path\To\Your"

   $Trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME

   $Settings = New-ScheduledTaskSettingsSet `
     -AllowStartIfOnBatteries `
     -DontStopIfGoingOnBatteries `
     -ExecutionTimeLimit (New-TimeSpan -Days 0) `
     -RestartCount 3 `
     -RestartInterval (New-TimeSpan -Minutes 1)

   Register-ScheduledTask `
     -TaskName "XCG-Clip-Pipeline" `
     -Action $Action `
     -Trigger $Trigger `
     -Settings $Settings
   ```

3. Manage the service:
   - Start: `Start-ScheduledTask -TaskName "XCG-Clip-Pipeline"`
   - Tail logs: `Get-Content C:\Path\To\Your\xcg_pipeline.log -Wait -Tail 20`
   - Stop: `Stop-ScheduledTask -TaskName "XCG-Clip-Pipeline"`

---

## 7. Serverless Twitch Go-Live Alert (Cloudflare Worker)

Runs every 2 minutes on Cloudflare's edge runtime using **Workers KV** for alert deduplication.

### `wrangler.jsonc`

```jsonc
{
  "name": "twitch-live-alert",
  "main": "src/index.ts",
  "compatibility_date": "2026-12-01",
  "triggers": {
    "crons": ["*/2 * * * *"]
  },
  "kv_namespaces": [
    {
      "binding": "STREAM_STATE",
      "id": "<YOUR_KV_NAMESPACE_ID>"
    }
  ],
  "vars": {
    "TWITCH_LOGINS": "xcentricg"
  }
}
```

### `src/index.ts`

```typescript
export interface Env {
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
    throw new Error(`Twitch OAuth failed: ${res.status} ${await res.text()}`);
  }

  const data = (await res.json()) as { access_token: string; expires_in: number };
  const ttl = Math.max(60, data.expires_in - 300);
  await env.STREAM_STATE.put(TOKEN_KV_KEY, data.access_token, { expirationTtl: ttl });
  return data.access_token;
}

async function sendDiscordAlert(webhookUrl: string, stream: TwitchStream): Promise<void> {
  const thumb =
    stream.thumbnail_url.replace("{width}", "1280").replace("{height}", "720") +
    `?t=${Date.now()}`;

  const payload = {
    embeds: [
      {
        title: `${stream.user_name} is live on Twitch!`,
        url: `https://twitch.tv/${stream.user_login}`,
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
    throw new Error(`Discord webhook failed: ${res.status} ${await res.text()}`);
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
      Authorization: `Bearer ${token}`,
    },
  });

  if (!res.ok) {
    throw new Error(`Twitch Helix error: ${res.status} ${await res.text()}`);
  }

  const { data: liveStreams } = (await res.json()) as { data: TwitchStream[] };
  const liveByLogin = new Map(liveStreams.map((s) => [s.user_login.toLowerCase(), s]));

  for (const login of logins) {
    const stateKey = `stream:${login}:last_id`;
    const stream = liveByLogin.get(login);

    if (!stream) {
      await env.STREAM_STATE.delete(stateKey);
      continue;
    }

    const lastStreamId = await env.STREAM_STATE.get(stateKey);
    if (lastStreamId === stream.id) continue;

    await sendDiscordAlert(env.DISCORD_WEBHOOK_URL, stream);
    await env.STREAM_STATE.put(stateKey, stream.id);
    console.log(`Alert sent for ${login} (stream ${stream.id})`);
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
} satisfies ExportedHandler<Env>;
```

### Deploy Commands

```bash
npx wrangler secret put TWITCH_CLIENT_ID
npx wrangler secret put TWITCH_CLIENT_SECRET
npx wrangler secret put DISCORD_WEBHOOK_URL
npx wrangler deploy
```

---

## 8. Discord Server Structure & Onboarding

| Category | Channel | Access | Purpose |
| :--- | :--- | :--- | :--- |
| **HUB** | `#welcome-and-links` | Read-only | Rules, official links, server guide |
| **HUB** | `#announcements` | Read-only | Stream schedules & milestones |
| **AUTOMATED FEEDS** | `#live-now` | Read-only (Bots) | Cloudflare Worker Twitch Go-Live alerts |
| **AUTOMATED FEEDS** | `#xcg-shorts` | Read-only (Bots) | Public YouTube Shorts embeds + `@Clip Drops` ping |
| **AUTOMATED FEEDS** | `#medal-clips` | Read-only (Bots) | MedalBot auto-shared clips |
| **COMMUNITY** | `#general` | Read / Write | Main chat & stream discussion |
| **COMMUNITY** | `#clips-and-media` | Read / Write | Member-shared clips & screenshots |
| **COMMUNITY** | `#looking-for-group` | Read / Write | Squad matchmaking (`@Rocket League`, `@Marvel Rivals`) |
| **VOICE** | `Lobby` / `Squad 1 (4-Cap)` / `Stream / Recording` | Scoped | Drop-in, ranked squad, locked broadcast room |
| **OPS (PRIVATE)** | `#pipeline-logs` | Admin / Bots | Staging feed for `unlisted` / `private` Shorts |
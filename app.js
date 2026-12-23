// === 1. PASTE YOUR YOUTUBE DATA API v3 KEY HERE ===
const API_KEY = "AIzaSyAtiMP9I_tsoWFVMqlGIeS9GrqdjQm0s7g";
let selectedDuration = "medium"; // "medium" (4-20 min) or "long" (20+ min)

// === 2. YOUR FILTER RULES (Edit freely!) ===
// At least one of these words must appear in the video title/description
const REQUIRED_KEYWORDS = [
  "christian", "bible", "scripture", "sermon", "gospel",
  "jesus", "christ", "prayer", "worship", "pastor", "teacher", "theology"
];

// Videos containing any of these words are automatically blocked
const BLOCKED_KEYWORDS = [
  "nsfw", "explicit", "sexy", "sex", "dating", "bikini",
  "prank", "drama", "gossip", "roast", "reaction", "shorts"
];

// (Optional) Add trusted Channel IDs here to lock searches strictly to them
const APPROVED_CHANNEL_IDS = [
  // Example: "UC_x5XG1OV2P6uZZ5FSM9Ttw"
];

const resultsEl = document.getElementById("results");
const statusEl = document.getElementById("statusMsg");
const searchInput = document.getElementById("searchInput");
const searchBtn = document.getElementById("searchBtn");
const playerContainer = document.getElementById("playerContainer");
const ytPlayer = document.getElementById("ytPlayer");
const nowPlayingTitle = document.getElementById("nowPlayingTitle");
const closePlayerBtn = document.getElementById("closePlayerBtn");

function passesFilter(item) {
  const title = (item.snippet.title || "").toLowerCase();
  const desc = (item.snippet.description || "").toLowerCase();
  const channelId = item.snippet.channelId;
  const combined = `${title} ${desc}`;

  // If you added approved channels, only allow those channels
  if (APPROVED_CHANNEL_IDS.length > 0 && !APPROVED_CHANNEL_IDS.includes(channelId)) {
    return false;
  }

  // Block any unwanted keywords
  if (BLOCKED_KEYWORDS.some((word) => combined.includes(word))) {
    return false;
  }

  // Require at least one Christian/Bible keyword OR a saved teacher/church/channel
  const savedTerms = getSavedTeachers()
    .flatMap((t) => [t.name, t.church])
    .filter(Boolean)
    .map((w) => w.toLowerCase());

  const matchesRequired = REQUIRED_KEYWORDS.some((word) => combined.includes(word));
  const matchesSaved = savedTerms.some((term) => combined.includes(term));

  if (!matchesRequired && !matchesSaved) {
    return false;
  }

  return true;
}

function matchesChosenContent(item) {
  const title = (item.snippet.title || "").toLowerCase();
  const desc = (item.snippet.description || "").toLowerCase();
  const channel = (item.snippet.channelTitle || "").toLowerCase();
  const combined = `${title} ${desc} ${channel}`;

  const savedTerms = getSavedTeachers()
    .flatMap((t) => [t.name, t.church])
    .filter(Boolean)
    .map((w) => w.toLowerCase().trim())
    .filter((w) => w.length > 1);

  return savedTerms.some((term) => combined.includes(term));
}

async function fetchYouTubeSearch(query, maxResults = 10) {
  const url =
    `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video` +
    `&maxResults=${maxResults}&safeSearch=strict&videoDuration=${selectedDuration}` +
    `&videoEmbeddable=true&order=relevance` +
    `&q=${encodeURIComponent(query)}&key=${API_KEY}`;

  const res = await fetch(url);
  return await res.json();
}

async function runSearch(rawQuery) {
  if (API_KEY === "YOUR_API_KEY_HERE") {
    statusEl.textContent = "Please paste your YouTube Data API key at the top of app.js.";
    return;
  }

  const cleanTopic = (rawQuery || "").trim();
  const savedList = getSavedTeachers();
  statusEl.textContent = "Searching Chosen Content first...";
  resultsEl.innerHTML = "";

  try {
    const chosenResults = [];
    const generalResults = [];
    const seen = new Set();

    // 1. Query EACH Chosen Content item individually so YouTube doesn't choke on "|"
    if (savedList.length > 0 && cleanTopic) {
 const chosenPromises = savedList.slice(0, 1).map((t) => {
        const personOrChannel = t.church ? `${t.name} ${t.church}` : t.name;
        return fetchYouTubeSearch(`${personOrChannel} ${cleanTopic}`, 5);
      });

      const chosenResponses = await Promise.all(chosenPromises);
      chosenResponses.forEach((data) => {
        (data.items || []).forEach((item) => {
          const vid = item.id && item.id.videoId;
          if (!vid || seen.has(vid)) return;
          if (passesFilter(item)) {
            seen.add(vid);
            chosenResults.push(item);
          }
        });
      });
    }

    // 2. General Christian/Bible search for the topic
    const generalQuery = `${cleanTopic} Christian Bible`.trim();
    const generalData = await fetchYouTubeSearch(generalQuery, 20);

    if (generalData.error && chosenResults.length === 0) {
      statusEl.textContent = `API Error: ${generalData.error.message}`;
      return;
    }

    (generalData.items || []).forEach((item) => {
      const vid = item.id && item.id.videoId;
      if (!vid || seen.has(vid)) return;
      if (passesFilter(item)) {
        seen.add(vid);
        // If a general result happens to match a Chosen Content item, promote it to the top
        if (matchesChosenContent(item)) {
          chosenResults.push(item);
        } else {
          generalResults.push(item);
        }
      }
    });

    // Combine: ALL Chosen Content first, then general topic results
    const combined = [...chosenResults, ...generalResults];

    if (combined.length === 0) {
      statusEl.textContent = "No videos matched your strict filter rules. Try another topic.";
      return;
    }

    statusEl.textContent =
      chosenResults.length > 0
        ? `Showing ${combined.length} videos (${chosenResults.length} from Chosen Content first)`
        : `Showing ${combined.length} filtered videos`;

    combined.forEach((item, index) => {
      const videoId = item.id.videoId;
      const title = item.snippet.title;
      const channel = item.snippet.channelTitle;
      const thumb = item.snippet.thumbnails.medium.url;
      const isChosen = index < chosenResults.length;

      const card = document.createElement("div");
      card.className = isChosen ? "card chosen-priority" : "card";
      card.innerHTML = `
        <img src="${thumb}" alt="" />
        <div class="card-body">
          ${isChosen ? `<span class="chosen-tag">★ Chosen Content</span>` : ""}
          <p class="card-title">${title}</p>
          <p class="card-channel">${channel}</p>
        </div>
      `;
      card.addEventListener("click", () => openVideo(videoId, title, channel, thumb));
      resultsEl.appendChild(card);
    });
  } catch (err) {
    statusEl.textContent = `Network Error: ${err.message}`;
  }
}

function openVideo(videoId, title, channel = "", thumb = "") {
  if (isOverLimit()) {
    document.getElementById("limitOverlay").classList.remove("hidden");
    return;
  }
  document.getElementById("limitOverlay").classList.add("hidden");
  currentVideo = { videoId, title, channel, thumb };
  addToHistory(currentVideo);
  updateFavoriteButton();
  trackTopic(title);

  ytPlayer.src =
    `https://www.youtube-nocookie.com/embed/${videoId}` +
    `?rel=0&modestbranding=1&playsinline=1&autoplay=1`;
  nowPlayingTitle.textContent = title;
  playerContainer.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
  startWatchTimer();
}

if (closePlayerBtn) {
  closePlayerBtn.addEventListener("click", () => {
    stopWatchTimer();
    ytPlayer.src = "";
    playerContainer.classList.add("hidden");
  });
}

if (searchBtn) {
  searchBtn.addEventListener("click", () => runSearch(searchInput.value));
}

if (searchInput) {
  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") runSearch(searchInput.value);
  });
}

document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    const q = chip.getAttribute("data-query");
    if (!q) return;
    searchInput.value = q;
    runSearch(q);
  });
});

// === 3. PURPOSE-BUILT SUGGESTIONS ALGORITHM ===
const SEED_TOPICS = [
  "verse by verse Bible study",
  "expository sermon Scripture",
  "Psalms devotional reading",
  "Gospel of John teaching",
  "Christian grace and mercy sermon",
  "Ephesians Bible study",
  "prayer and Scripture meditation",
  "Old Testament theology teaching"
];

const STUDY_KEYWORDS = [
  "romans", "psalm", "psalms", "john", "matthew", "mark", "luke",
  "genesis", "exodus", "ephesians", "galatians", "corinthians",
  "hebrews", "james", "peter", "proverbs", "isaiah", "prayer",
  "grace", "mercy", "salvation", "faith", "gospel", "theology",
  "sermon", "devotional", "scripture", "worship"
];

function getInterestMap() {
  try {
    return JSON.parse(localStorage.getItem("yt_study_interests") || "{}");
  } catch {
    return {};
  }
}

function trackTopic(text) {
  const lower = (text || "").toLowerCase();
  const interests = getInterestMap();
  let updated = false;

  STUDY_KEYWORDS.forEach((word) => {
    if (lower.includes(word)) {
      interests[word] = (interests[word] || 0) + 1;
      updated = true;
    }
  });

  if (updated) {
    localStorage.setItem("yt_study_interests", JSON.stringify(interests));
  }
}

const FEED_CACHE_KEY = "yt_cached_suggested_feed";
let lastSeedIndex = -1;

function pickNextSeedTopic() {
  let idx = Math.floor(Math.random() * SEED_TOPICS.length);
  if (SEED_TOPICS.length > 1 && idx === lastSeedIndex) {
    idx = (idx + 1) % SEED_TOPICS.length;
  }
  lastSeedIndex = idx;
  return SEED_TOPICS[idx];
}

function pickSuggestedQuery() {
  return pickNextSeedTopic();
}

function renderFeedCards(items, chosenCount, statusMessage) {
  resultsEl.innerHTML = "";
  if (statusEl) statusEl.textContent = statusMessage;

  items.forEach((item, index) => {
    const videoId = item.id.videoId;
    const title = item.snippet.title;
    const channel = item.snippet.channelTitle;
    const thumb = item.snippet.thumbnails.medium.url;
    const isChosen = index < chosenCount;

    const card = document.createElement("div");
    card.className = isChosen ? "card chosen-priority" : "card";
    card.innerHTML = `
      <img src="${thumb}" alt="" />
      <div class="card-body">
        ${isChosen ? `<span class="chosen-tag">★ Chosen Content</span>` : ""}
        <p class="card-title">${title}</p>
        <p class="card-channel">${channel}</p>
      </div>
    `;
    card.addEventListener("click", () => openVideo(videoId, title, channel, thumb));
    resultsEl.appendChild(card);
  });
}

function loadCachedFeed() {
  try {
    const raw = localStorage.getItem(FEED_CACHE_KEY);
    if (!raw) return false;
    const cached = JSON.parse(raw);
    if (!cached || !Array.isArray(cached.items) || cached.items.length === 0) return false;

    const msg = `Showing ${cached.items.length} saved videos (${cached.chosenCount} from Chosen Content first • Topic: "${cached.topic}")`;
    renderFeedCards(cached.items, cached.chosenCount, msg);
    if (searchInput) searchInput.placeholder = `Suggested: ${cached.topic}`;
    return true;
  } catch {
    return false;
  }
}

async function loadSuggestedFeed() {
  if (API_KEY === "YOUR_API_KEY_HERE") {
    statusEl.textContent = "Please paste your YouTube Data API key at the top of app.js.";
    return;
  }

  const savedList = getSavedTeachers();
  const seedTopic = pickNextSeedTopic();
  const TOTAL_LIMIT = 20;

  statusEl.textContent = `Loading fresh suggestions (${seedTopic})...`;
  resultsEl.innerHTML = "";
  if (searchInput) searchInput.placeholder = `Suggested: ${seedTopic}`;

  try {
    const chosenResults = [];
    const generalResults = [];
    const seen = new Set();

    // 1. Pull 1 random Chosen Content entry first (keeps quota usage low)
    if (savedList.length > 0) {
      const entry = savedList[Math.floor(Math.random() * savedList.length)];
      const base = entry.church ? `${entry.name} ${entry.church}` : entry.name;
      const chosenData = await fetchYouTubeSearch(`${base} ${seedTopic}`, 5);

      (chosenData.items || []).forEach((item) => {
        const vid = item.id && item.id.videoId;
        if (!vid || seen.has(vid)) return;
        if (passesFilter(item)) {
          seen.add(vid);
          chosenResults.push(item);
        }
      });
    }

    // 2. Pull fresh SEED_TOPICS content second to fill up to 20
    const seedData = await fetchYouTubeSearch(`${seedTopic} Christian Bible`, 25);

    if (seedData.error && chosenResults.length === 0) {
      statusEl.textContent = `API Error: ${seedData.error.message}`;
      return;
    }

    (seedData.items || []).forEach((item) => {
      const vid = item.id && item.id.videoId;
      if (!vid || seen.has(vid)) return;
      if (passesFilter(item)) {
        seen.add(vid);
        if (matchesChosenContent(item)) {
          chosenResults.push(item);
        } else {
          generalResults.push(item);
        }
      }
    });

    const final20 = [...chosenResults, ...generalResults].slice(0, TOTAL_LIMIT);

    if (final20.length === 0) {
      statusEl.textContent = "No videos matched your filter rules. Try clicking New Suggestions again.";
      return;
    }

    const shownChosenCount = Math.min(chosenResults.length, TOTAL_LIMIT);

    // Save to localStorage cache so refreshes cost 0 API units
    localStorage.setItem(
      FEED_CACHE_KEY,
      JSON.stringify({
        items: final20,
        chosenCount: shownChosenCount,
        topic: seedTopic,
        savedAt: Date.now()
      })
    );

    const msg = `Showing ${final20.length} videos (${shownChosenCount} from Chosen Content first • Topic: "${seedTopic}")`;
    renderFeedCards(final20, shownChosenCount, msg);
  } catch (err) {
    statusEl.textContent = `Network Error: ${err.message}`;
  }
}

// === 4. DURATION TOGGLE (4-20 min vs 20+ min) ===
document.querySelectorAll(".dur-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".dur-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    selectedDuration = btn.getAttribute("data-duration");

    const currentQuery = searchInput.value.trim();
    if (currentQuery) {
      runSearch(currentQuery);
    } else {
      loadSuggestedFeed();
    }
  });
});

// === 5. PASTE & CHECK YOUTUBE URL ===
function extractVideoId(url) {
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  return match ? match[1] : null;
}

async function checkAndPlayUrl() {
  const urlInput = document.getElementById("urlInput");
  const rawUrl = urlInput ? urlInput.value.trim() : "";
  const videoId = extractVideoId(rawUrl);

  if (!videoId) {
    statusEl.style.color = "#f87171";
    statusEl.textContent = "That doesn't look like a valid YouTube video URL.";
    return;
  }

  if (rawUrl.includes("/shorts/")) {
    statusEl.style.color = "#f87171";
    statusEl.textContent = "This video does not meet strict guidelines.";
    return;
  }

  statusEl.style.color = "#94a3b8";
  statusEl.textContent = "Checking video against your guidelines...";

  const url =
    `https://www.googleapis.com/youtube/v3/videos?part=snippet` +
    `&id=${videoId}&key=${API_KEY}`;

  try {
    const res = await fetch(url);
    const data = await res.json();

    if (data.error) {
      statusEl.style.color = "#f87171";
      statusEl.textContent = `API Error: ${data.error.message}`;
      return;
    }

    if (!data.items || data.items.length === 0) {
      statusEl.style.color = "#f87171";
      statusEl.textContent = "Video not found or is private.";
      return;
    }

    const videoItem = data.items[0];
    if (passesFilter(videoItem)) {
      statusEl.style.color = "#4ade80";
      statusEl.textContent = "Approved! Playing video.";
      const thumb = videoItem.snippet.thumbnails?.medium?.url || "";
      openVideo(videoId, videoItem.snippet.title, videoItem.snippet.channelTitle || "", thumb);
    } else {
      statusEl.style.color = "#f87171";
      statusEl.textContent = "This video does not meet strict guidelines.";
    }
  } catch (err) {
    statusEl.style.color = "#f87171";
    statusEl.textContent = `Network Error: ${err.message}`;
  }
}

const checkUrlBtn = document.getElementById("checkUrlBtn");
if (checkUrlBtn) {
  checkUrlBtn.addEventListener("click", checkAndPlayUrl);
}

// === 6. CHOSEN CONTENT (PASTORS, TEACHERS, CHURCHES & CHANNELS) ===
const TEACHERS_STORAGE_KEY = "yt_saved_teachers";

const DEFAULT_TEACHERS = [
  { name: "Craig Roters", church: "Calvary Oro Valley", type: "Pastor / Teacher" },
  { name: "Morgan Roters", church: "Calvary Oro Valley", type: "Pastor / Teacher" },
  { name: "Charles Spurgeon", church: "", type: "Pastor / Teacher" },
  { name: "C.S. Lewis", church: "", type: "Pastor / Teacher" },
  { name: "Genesis Apologetics", church: "", type: "Channel" }
];

function getSavedTeachers() {
  try {
    const raw = localStorage.getItem(TEACHERS_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(TEACHERS_STORAGE_KEY, JSON.stringify(DEFAULT_TEACHERS));
      return DEFAULT_TEACHERS;
    }
    return JSON.parse(raw);
  } catch {
    return DEFAULT_TEACHERS;
  }
}

// Convert a YouTube Channel ID (UC...) into its Uploads Playlist ID (UU...)
function toUploadsPlaylistId(channelId) {
  const clean = (channelId || "").trim();
  if (clean.startsWith("UC") && clean.length >= 20) {
    return "UU" + clean.slice(2);
  }
  return null;
}

// Fetch latest videos from a channel's Uploads playlist (costs ONLY 1 quota unit!)
async function fetchChannelUploads(channelId, maxResults = 20) {
  const uploadsId = toUploadsPlaylistId(channelId);
  if (!uploadsId) return [];

  const url =
    `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet` +
    `&playlistId=${uploadsId}&maxResults=${maxResults}&key=${API_KEY}`;

  try {
    const res = await fetch(url);
    const data = await res.json();
    if (data.error || !data.items) return [];

    return data.items
      .filter((item) => item.snippet && item.snippet.resourceId?.videoId)
      .map((item) => ({
        id: { videoId: item.snippet.resourceId.videoId },
        snippet: {
          title: item.snippet.title,
          description: item.snippet.description || "",
          channelTitle: item.snippet.videoOwnerChannelTitle || item.snippet.channelTitle || "",
          channelId: item.snippet.videoOwnerChannelId || channelId,
          thumbnails: item.snippet.thumbnails
        }
      }));
  } catch {
    return [];
  }
}
// Fetch a channel's latest 15 videos via free YouTube RSS (0 API quota units!)
async function fetchChannelRSS(channelId) {
  const cleanId = (channelId || "").trim();
  if (!cleanId.startsWith("UC")) return [];

  const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${cleanId}`;
  const proxyUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`;

  try {
    const res = await fetch(proxyUrl);
    const data = await res.json();
    if (data.status !== "ok" || !data.items) return [];

    return data.items
      .map((item) => {
        const videoId = extractVideoId(item.link || item.guid || "");
        return {
          id: { videoId },
          snippet: {
            title: item.title || "",
            description: item.description || "",
            channelTitle: data.feed?.title || "",
            channelId: cleanId,
            thumbnails: {
              medium: { url: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` }
            }
          }
        };
      })
      .filter((v) => v.id.videoId);
  } catch {
    return [];
  }
}

async function runSavedSearch(entry) {
  if (entry.channelId && toUploadsPlaylistId(entry.channelId)) {
    statusEl.textContent = `Loading latest videos from ${entry.name}...`;

    // 1. Try 0-quota RSS first
    let uploads = await fetchChannelRSS(entry.channelId);
    let sourceLabel = "0 API units used (RSS)";

    // 2. Fallback to 1-unit playlistItems if RSS returned nothing
    if (uploads.length === 0) {
      uploads = await fetchChannelUploads(entry.channelId, 20);
      sourceLabel = "1 API unit used";
    }

    const filtered = uploads.filter(passesFilter);
    if (filtered.length > 0) {
      renderFeedCards(
        filtered,
        filtered.length,
        `Showing ${filtered.length} latest videos from ${entry.name} (${sourceLabel})`
      );
      return;
    }
  }

  const q = entry.church ? `${entry.name} ${entry.church}` : entry.name;
  if (searchInput) searchInput.value = q;
  runSearch(q);
}


function removeSavedEntry(index) {
  const updated = getSavedTeachers().filter((_, i) => i !== index);
  saveTeachers(updated);
  renderSavedTeachers();
}

function addTeacherEntry() {
  const typeInput = document.getElementById("teacherTypeInput");
  const nameInput = document.getElementById("teacherNameInput");
  const churchInput = document.getElementById("teacherChurchInput");
  const channelIdInput = document.getElementById("teacherChannelIdInput");

  const type = typeInput ? typeInput.value : "Pastor / Teacher";
  const name = nameInput ? nameInput.value.trim() : "";
  const church = churchInput ? churchInput.value.trim() : "";
  const channelId = channelIdInput ? channelIdInput.value.trim() : "";

  if (!name) return;

  const list = getSavedTeachers();
  list.push({ name, church, type, channelId });
  saveTeachers(list);

  if (nameInput) nameInput.value = "";
  if (churchInput) churchInput.value = "";
  if (channelIdInput) channelIdInput.value = "";
  renderSavedTeachers();
}

function renderSavedTeachers() {
  const directoryGrid = document.getElementById("directoryGrid");
  const directoryCount = document.getElementById("directoryCount");

  const list = getSavedTeachers();
  if (directoryCount) directoryCount.textContent = list.length;

  if (!directoryGrid) return;
  directoryGrid.innerHTML = "";

  if (list.length === 0) {
    directoryGrid.innerHTML = `<p style="color:#94a3b8; margin:0;">No saved churches, pastors, or channels yet. Add one above!</p>`;
    return;
  }

  list.forEach((entry, index) => {
    const row = document.createElement("div");
    row.className = "directory-card";

    const info = document.createElement("div");
    info.className = "directory-info";

    const badge = document.createElement("span");
    badge.className = "directory-badge";
    badge.textContent = entry.type || "Pastor / Teacher";

    const nameEl = document.createElement("span");
    nameEl.className = "directory-name";
    nameEl.textContent = entry.name;

    info.appendChild(badge);
    info.appendChild(nameEl);

    if (entry.church) {
      const churchEl = document.createElement("span");
      churchEl.className = "directory-church";
      churchEl.textContent = `— ${entry.church}`;
      info.appendChild(churchEl);
    }
    if (entry.channelId) {
      const idBadge = document.createElement("span");
      idBadge.className = "directory-church";
      idBadge.textContent = " (✓ Channel ID)";
      idBadge.style.color = "#4ade80";
      info.appendChild(idBadge);
    }

    const actions = document.createElement("div");
    actions.className = "directory-actions";

    const searchActionBtn = document.createElement("button");
    searchActionBtn.type = "button";
    searchActionBtn.textContent = "Search";
    searchActionBtn.addEventListener("click", () => {
      runSavedSearch(entry);
      switchView("homeView");
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "dir-delete-btn";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", () => removeSavedEntry(index));

    actions.appendChild(searchActionBtn);
    actions.appendChild(deleteBtn);

    row.appendChild(info);
    row.appendChild(actions);
    directoryGrid.appendChild(row);
  });
}

const addTeacherBtn = document.getElementById("addTeacherBtn");
if (addTeacherBtn) {
  addTeacherBtn.onclick = addTeacherEntry;
}

const nameInputEl = document.getElementById("teacherNameInput");
if (nameInputEl) {
  nameInputEl.onkeydown = (e) => {
    if (e.key === "Enter") addTeacherEntry();
  };
}

const churchInputEl = document.getElementById("teacherChurchInput");
if (churchInputEl) {
  churchInputEl.onkeydown = (e) => {
    if (e.key === "Enter") addTeacherEntry();
  };
}

// === 7. SIDEBAR NAVIGATION, FAVORITES, HISTORY, LIMITATIONS & TRACKING ===
const FAVORITES_KEY = "yt_favorites";
const HISTORY_KEY = "yt_history";
const LIMIT_KEY = "yt_daily_limit_minutes";
const WATCH_LOG_KEY = "yt_watch_log_seconds";

let currentVideo = null;
let watchInterval = null;

function formatDuration(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  return `${mins}m ${secs}s`;
}

function getDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function switchView(viewId) {
  document.querySelectorAll(".view-section").forEach((sec) => {
    sec.classList.toggle("hidden", sec.id !== viewId);
  });
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-view") === viewId);
  });
  const sidebar = document.getElementById("sidebar");
  if (sidebar) sidebar.classList.remove("open");

  if (viewId === "favoritesView") renderFavorites();
  if (viewId === "historyView") renderHistory();
  if (viewId === "trackingView") renderTracking();
  if (viewId === "chosenView") renderSavedTeachers();
}

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.getAttribute("data-view")));
});

const menuToggleBtn = document.getElementById("menuToggleBtn");
const closeSidebarBtn = document.getElementById("closeSidebarBtn");
if (menuToggleBtn) {
  menuToggleBtn.addEventListener("click", () => {
    document.getElementById("sidebar").classList.add("open");
  });
}
if (closeSidebarBtn) {
  closeSidebarBtn.addEventListener("click", () => {
    document.getElementById("sidebar").classList.remove("open");
  });
}
const goToLimitsBtn = document.getElementById("goToLimitsBtn");
if (goToLimitsBtn) {
  goToLimitsBtn.addEventListener("click", () => switchView("limitsView"));
}

// --- Favorites ---
function getFavorites() {
  return loadJSON(FAVORITES_KEY, []);
}

function isFavorited(videoId) {
  return getFavorites().some((v) => v.videoId === videoId);
}

function toggleFavorite(video) {
  if (!video || !video.videoId) return;
  const list = getFavorites();
  const exists = list.some((v) => v.videoId === video.videoId);
  const updated = exists
    ? list.filter((v) => v.videoId !== video.videoId)
    : [{ ...video, savedAt: Date.now() }, ...list];
  saveJSON(FAVORITES_KEY, updated);
  updateFavoriteButton();
  renderFavorites();
}

function updateFavoriteButton() {
  const btn = document.getElementById("favoriteCurrentBtn");
  if (!btn || !currentVideo) return;
  btn.textContent = isFavorited(currentVideo.videoId)
    ? "★ Saved in Favorites"
    : "☆ Save to Favorites";
}

const favCurrentBtn = document.getElementById("favoriteCurrentBtn");
if (favCurrentBtn) {
  favCurrentBtn.addEventListener("click", () => toggleFavorite(currentVideo));
}

function renderVideoList(containerId, list, isFavList) {
  const grid = document.getElementById(containerId);
  if (!grid) return;
  grid.innerHTML = "";

  if (list.length === 0) {
    grid.innerHTML = `<p style="color:#94a3b8;">Nothing here yet.</p>`;
    return;
  }

  list.forEach((v) => {
    const thumb = v.thumb || `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`;
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <img src="${thumb}" alt="" />
      <div class="card-body">
        <p class="card-title">${v.title}</p>
        <p class="card-channel">${v.channel || ""}</p>
      </div>
      <div class="card-actions">
        <button type="button" class="play-btn">Watch</button>
        <button type="button" class="fav-btn">${isFavList ? "Remove" : (isFavorited(v.videoId) ? "★ Saved" : "☆ Favorite")}</button>
      </div>
    `;
    card.querySelector(".play-btn").addEventListener("click", () =>
      openVideo(v.videoId, v.title, v.channel, thumb)
    );
    card.querySelector(".fav-btn").addEventListener("click", () => {
      toggleFavorite(v);
      if (!isFavList) renderHistory();
    });
    grid.appendChild(card);
  });
}

function renderFavorites() {
  renderVideoList("favoritesGrid", getFavorites(), true);
}

// --- Recently Viewed ---
function addToHistory(video) {
  if (!video || !video.videoId) return;
  const list = loadJSON(HISTORY_KEY, []).filter((v) => v.videoId !== video.videoId);
  list.unshift({ ...video, watchedAt: Date.now() });
  saveJSON(HISTORY_KEY, list.slice(0, 50));
}

function renderHistory() {
  renderVideoList("historyGrid", loadJSON(HISTORY_KEY, []), false);
}

const clearHistoryBtn = document.getElementById("clearHistoryBtn");
if (clearHistoryBtn) {
  clearHistoryBtn.addEventListener("click", () => {
    saveJSON(HISTORY_KEY, []);
    renderHistory();
  });
}

// --- Limitations & Watch Time Tracking ---
function getDailyLimitSeconds() {
  const mins = Number(localStorage.getItem(LIMIT_KEY) || 0);
  return mins > 0 ? mins * 60 : 0;
}

function getWatchLog() {
  return loadJSON(WATCH_LOG_KEY, {});
}

function getTodaySeconds() {
  const log = getWatchLog();
  return log[getDateKey()] || 0;
}

function isOverLimit() {
  const limit = getDailyLimitSeconds();
  return limit > 0 && getTodaySeconds() >= limit;
}

function updateSidebarTimer() {
  const todayEl = document.getElementById("sidebarTodayTime");
  const badgeEl = document.getElementById("sidebarLimitStatus");
  const todaySec = getTodaySeconds();
  const limitSec = getDailyLimitSeconds();

  if (todayEl) todayEl.textContent = formatDuration(todaySec);
  if (badgeEl) {
    if (limitSec === 0) {
      badgeEl.textContent = "No limit set";
      badgeEl.classList.remove("over");
    } else if (todaySec >= limitSec) {
      badgeEl.textContent = `Limit reached (${Math.round(limitSec / 60)}m)`;
      badgeEl.classList.add("over");
    } else {
      const rem = formatDuration(limitSec - todaySec);
      badgeEl.textContent = `${rem} left today`;
      badgeEl.classList.remove("over");
    }
  }
}

function stopWatchTimer() {
  if (watchInterval) {
    clearInterval(watchInterval);
    watchInterval = null;
  }
}

function startWatchTimer() {
  stopWatchTimer();
  watchInterval = setInterval(() => {
    if (playerContainer.classList.contains("hidden")) {
      stopWatchTimer();
      return;
    }
    const log = getWatchLog();
    const todayKey = getDateKey();
    log[todayKey] = (log[todayKey] || 0) + 1;
    saveJSON(WATCH_LOG_KEY, log);
    updateSidebarTimer();

    if (isOverLimit()) {
      stopWatchTimer();
      ytPlayer.src = "";
      playerContainer.classList.add("hidden");
      document.getElementById("limitOverlay").classList.remove("hidden");
    }
  }, 1000);
}

const saveLimitBtn = document.getElementById("saveLimitBtn");
if (saveLimitBtn) {
  const dailyLimitInput = document.getElementById("dailyLimitInput");
  if (dailyLimitInput) {
    dailyLimitInput.value = localStorage.getItem(LIMIT_KEY) || "0";
  }
  saveLimitBtn.addEventListener("click", () => {
    const mins = Math.max(0, parseInt(dailyLimitInput.value || "0", 10));
    localStorage.setItem(LIMIT_KEY, String(mins));
    const msg = document.getElementById("limitSavedMsg");
    if (msg) msg.textContent = mins > 0 ? `Daily limit set to ${mins} minutes.` : "Daily limit removed.";
    if (!isOverLimit()) {
      document.getElementById("limitOverlay").classList.add("hidden");
    }
    updateSidebarTimer();
  });
}

// --- Tracking Reports (Day / Week Sun-Sat / Month 1st-End) ---
function renderTracking() {
  const log = getWatchLog();
  const now = new Date();
  const todayKey = getDateKey(now);
  const todaySec = log[todayKey] || 0;

  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(now.getDate() - now.getDay());

  let weekSec = 0;
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const breakdownEl = document.getElementById("weeklyBreakdown");
  if (breakdownEl) breakdownEl.innerHTML = "";

  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    const key = getDateKey(d);
    const sec = log[key] || 0;
    weekSec += sec;

    if (breakdownEl) {
      const row = document.createElement("div");
      row.className = "breakdown-row";
      row.innerHTML = `<span>${dayNames[i]} (${key})</span><strong>${formatDuration(sec)}</strong>`;
      breakdownEl.appendChild(row);
    }
  }

  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);

  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  let monthSec = 0;
  for (let day = 1; day <= monthEnd.getDate(); day++) {
    const d = new Date(now.getFullYear(), now.getMonth(), day);
    monthSec += log[getDateKey(d)] || 0;
  }

  document.getElementById("statToday").textContent = formatDuration(todaySec);
  document.getElementById("statTodayDate").textContent = todayKey;
  document.getElementById("statWeek").textContent = formatDuration(weekSec);
  document.getElementById("statWeekRange").textContent = `${getDateKey(weekStart)} to ${getDateKey(weekEnd)}`;
  document.getElementById("statMonth").textContent = formatDuration(monthSec);
  document.getElementById("statMonthRange").textContent = `${getDateKey(monthStart)} to ${getDateKey(monthEnd)}`;
}

// --- Initialize on Load ---
window.addEventListener("DOMContentLoaded", () => {
  renderSavedTeachers();
  updateSidebarTimer();

  // Load cached feed first (0 API units); only fetch if nothing is saved yet
  const hadCache = loadCachedFeed();
  if (!hadCache && API_KEY !== "YOUR_API_KEY_HERE") {
    statusEl.textContent = "Click 'New Suggestions' or search a topic to load videos.";
  }
});


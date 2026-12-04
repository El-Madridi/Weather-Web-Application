const WEATHER_KEY = "ee225647c1ec4c5fb2f114041262811";
const PIXABAY_KEY = "58877151-af87aa2e3face9a39c68ae7bc";
const FORECAST_URL = "https://api.weatherapi.com/v1/forecast.json";
const SEARCH_URL = "https://api.weatherapi.com/v1/search.json";
const PIXABAY_URL = "https://pixabay.com/api/";
const COUNTRY_URLS = [
  "https://www.apicountries.com/countries",
  "https://countriesnow.space/api/v0.1/countries/capital",
];
const DEFAULT_CITY = "Alexandria";
const DAY_LABELS = { 0: "Today", 1: "Tomorrow", 2: "Day After" };
const PHOTO_CACHE_MS = 24 * 60 * 60 * 1000;

const searchForm = document.getElementById("searchForm");
const searchInput = document.getElementById("searchInput");
const locationName = document.getElementById("locationName");
const statusMsg = document.getElementById("statusMsg");
const searchHint = document.getElementById("searchHint");
const announcer = document.getElementById("announcer");
const cardsRow = document.getElementById("weatherCards");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");
const cityClock = document.getElementById("cityClock");
const suggestions = document.getElementById("suggestions");
const menuBtn = document.getElementById("menuBtn");
const siteLinks = document.getElementById("siteLinks");
const newsLink = document.getElementById("newsLink");
const photosLink = document.getElementById("photosLink");
const camsLink = document.getElementById("camsLink");
const themeBtn = document.getElementById("themeBtn");
const lightScheme = window.matchMedia("(prefers-color-scheme: light)");
const wideScreen = window.matchMedia("(min-width: 768px)");

const state = {
  location: null,
  start: 0,
  days: [],
  photos: [],
};
let requestId = 0;

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

function formatDate(dateStr, options) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString("en-GB", options);
}

function dayLabel(offset) {
  return DAY_LABELS[offset] || formatDate(state.days[offset].date, { weekday: "long" });
}

function setMessage(text) {
  statusMsg.textContent = text;
}

let countriesPromise;

async function fetchCountries(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Countries error ${res.status}`);
  const body = await res.json();
  const list = (Array.isArray(body) ? body : body.data)
    .filter((c) => c.name && c.capital)
    .map(({ name, capital, altSpellings = [] }) => ({
      name,
      capital,
      keys: [name, ...altSpellings].map((n) => n.toLowerCase()).filter((n) => n.length > 2),
    }));
  if (!list.length) throw new Error("Empty country list");
  return list;
}

function loadCountries() {
  countriesPromise ??= (async () => {
    for (const url of COUNTRY_URLS) {
      try {
        return await fetchCountries(url);
      } catch (err) {
        console.warn(url, err);
      }
    }
    countriesPromise = undefined;
    return [];
  })();
  return countriesPromise;
}

async function findCountry(text) {
  const key = text.toLowerCase();
  const countries = await loadCountries();
  return countries.find((c) => c.name.toLowerCase() === key) || countries.find((c) => c.keys.includes(key));
}

async function capitalQuery(country) {
  const list = await weatherApi(SEARCH_URL, { q: country.capital });
  const place = list.find((r) => country.keys.includes(r.country.toLowerCase())) || list[0];
  return place ? `${place.lat},${place.lon}` : country.capital;
}

function isEnglish(text) {
  return !/(?!\p{Script=Latin})\p{L}/u.test(text);
}

function setSearchHint(text) {
  if (searchHint.textContent !== text) searchHint.textContent = text;
  searchInput.setAttribute("aria-invalid", String(Boolean(text)));
}

async function weatherApi(url, params) {
  const qs = new URLSearchParams({ key: WEATHER_KEY, aqi: "no", alerts: "no", ...params });
  let res;
  let data;
  try {
    res = await fetch(`${url}?${qs}`);
    data = await res.json();
  } catch {
    throw new Error("Network problem. Check your connection and try again.");
  }
  if (!res.ok) throw new Error(data.error?.message || "Something went wrong");
  return data;
}

function readCache(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    return saved && Date.now() - saved.time < PHOTO_CACHE_MS ? saved.photos : null;
  } catch {
    return null;
  }
}

function writeCache(key, photos) {
  try {
    localStorage.setItem(key, JSON.stringify({ time: Date.now(), photos }));
  } catch {
  }
}

async function getPhotos(query) {
  if (!PIXABAY_KEY || PIXABAY_KEY.startsWith("PUT_")) return [];
  const cacheKey = `photos:${query.toLowerCase()}`;
  const cached = readCache(cacheKey);
  if (cached) return cached;
  try {
    const qs = new URLSearchParams({
      key: PIXABAY_KEY,
      q: query.slice(0, 100),
      image_type: "photo",
      orientation: "horizontal",
      per_page: 15,
      safesearch: "true",
    });
    const res = await fetch(`${PIXABAY_URL}?${qs}`);
    if (!res.ok) throw new Error(`Pixabay error ${res.status}`);
    const data = await res.json();
    const photos = data.hits.map((p) => ({
      src: p.webformatURL,
      alt: p.tags || query,
      photographer: p.user,
    }));
    writeCache(cacheKey, photos);
    return photos;
  } catch (err) {
    console.warn(err);
    return [];
  }
}

function visibleCount() {
  return wideScreen.matches ? 3 : 1;
}

function visibleOffsets() {
  return Array.from({ length: Math.min(visibleCount(), state.days.length) }, (_, i) => state.start + i);
}

function tickClock() {
  cityClock.textContent = state.location
    ? `Local time: ${new Date().toLocaleTimeString("en-GB", {
        timeZone: state.location.tz_id,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
      })}`
    : "";
}

function updateLinks() {
  const place = state.location
    ? `${state.location.name} ${state.location.country}`
    : `${DEFAULT_CITY} Egypt`;
  const q = encodeURIComponent(place);
  newsLink.href = `https://www.google.com/search?q=${q}&tbm=nws`;
  photosLink.href = `https://www.google.com/search?q=${q}&udm=2`;
  camsLink.href = `https://www.youtube.com/results?search_query=${q}%20live%20camera&sp=EgJAAQ%253D%253D`;
}

async function getWeather(city) {
  const id = ++requestId;
  const typed = city && city.trim() ? city.trim() : DEFAULT_CITY;
  if (!isEnglish(typed)) {
    setSearchHint("Please type the name in English.");
    return;
  }
  setSearchHint("");
  setMessage("Loading…");
  cardsRow.setAttribute("aria-busy", "true");

  try {
    const country = typed === DEFAULT_CITY ? null : await findCountry(typed);
    const q = country ? await capitalQuery(country) : typed;
    if (id !== requestId) return;
    const data = await weatherApi(FORECAST_URL, { q, days: 14 });
    if (id !== requestId) return;
    if (!data.forecast.forecastday.length) throw new Error("No forecast available");

    state.location = data.location;
    state.days = data.forecast.forecastday;
    state.start = 0;
    state.photos = [];
    setMessage("");
    cardsRow.setAttribute("aria-busy", "false");
    render();

    const photos = await getPhotos(`${data.location.name} ${data.location.country}`);
    if (id !== requestId) return;
    state.photos = photos;
    render();
  } catch (err) {
    if (id !== requestId) return;
    state.location = null;
    state.days = [];
    locationName.textContent = "";
    cardsRow.innerHTML = "";
    cardsRow.setAttribute("aria-busy", "false");
    setMessage(err.message);
    updateButtons();
    updateLinks();
    tickClock();
  }
}

function shift(dir) {
  const button = dir > 0 ? nextBtn : prevBtn;
  if (button.getAttribute("aria-disabled") === "true") return;
  state.start += dir;
  render();
  announcer.textContent = `Showing ${visibleOffsets().map(dayLabel).join(", ")}`;
}

function updateButtons() {
  const atEnd = state.start + visibleCount() >= state.days.length;
  prevBtn.setAttribute("aria-disabled", String(state.start <= 0));
  nextBtn.setAttribute("aria-disabled", String(atEnd));
}

function photoFor(offset) {
  const n = state.photos.length;
  return n ? state.photos[((offset % n) + n) % n] : null;
}

function cardHtml(offset) {
  const { date, day } = state.days[offset];
  const { condition, maxtemp_c, mintemp_c } = day;
  const dateFmt = { weekday: "short", day: "numeric", month: "short", year: "numeric" };
  const photo = photoFor(offset);
  const photoHtml = photo
    ? `<img src="${esc(photo.src)}" class="weather-photo" alt="${esc(photo.alt)}"
            title="Photo by ${esc(photo.photographer)} on Pixabay">`
    : "";

  return `
    <li class="day">
      <h3 class="day-title">${esc(dayLabel(offset))}</h3>
      <div class="weather-card${photo ? " has-photo" : ""}">
        ${photoHtml}
        <img src="https:${esc(condition.icon)}" class="weather-icon" alt="">
        <div class="weather-info">
          <p class="condition">${esc(condition.text)}</p>
          <p>High: ${esc(maxtemp_c)}°C</p>
          <p>Low: ${esc(mintemp_c)}°C</p>
        </div>
      </div>
      <p class="day-date"><time datetime="${date}">${formatDate(date, dateFmt)}</time></p>
    </li>`;
}

function render() {
  if (!state.location) return;
  state.start = Math.max(0, Math.min(state.start, state.days.length - visibleCount()));

  const title = `${state.location.name}, ${state.location.country}`;
  if (locationName.textContent !== title) locationName.textContent = title;
  cardsRow.innerHTML = visibleOffsets().map(cardHtml).join("");
  updateButtons();
  updateLinks();
  tickClock();
}

let matches = [];
let activeIndex = -1;
let suggestTimer;
let suggestId = 0;

function closeSuggestions() {
  clearTimeout(suggestTimer);
  suggestId++;
  matches = [];
  activeIndex = -1;
  suggestions.hidden = true;
  suggestions.innerHTML = "";
  searchInput.setAttribute("aria-expanded", "false");
  searchInput.removeAttribute("aria-activedescendant");
}

function showSuggestions(list) {
  matches = list;
  activeIndex = -1;
  suggestions.innerHTML = list
    .map((c, i) => `
      <li id="suggestion-${i}" role="option" aria-selected="false" data-index="${i}">
        ${esc(c.name)}
        <small>${esc(c.note || [c.region, c.country].filter(Boolean).join(", "))}</small>
      </li>`)
    .join("");
  suggestions.hidden = !list.length;
  searchInput.setAttribute("aria-expanded", String(list.length > 0));
  searchInput.removeAttribute("aria-activedescendant");
}

function chooseSuggestion(index) {
  const city = matches[index];
  searchInput.value = `${city.name}, ${city.country}`;
  closeSuggestions();
  getWeather(city.isCapital ? city.country : `${city.lat},${city.lon}`);
}

function capitalSuggestion({ name, capital }) {
  return { name: capital, country: name, note: `Capital of ${name}`, isCapital: true };
}

// a full country name gives its capital only; otherwise matching countries come first, then cities
async function findSuggestions(typed) {
  const exact = await findCountry(typed);
  if (exact) return [capitalSuggestion(exact)];

  const key = typed.toLowerCase();
  const countries = await loadCountries();
  const capitals =
    key.length < 3
      ? []
      : countries.filter((c) => c.name.toLowerCase().startsWith(key)).slice(0, 3).map(capitalSuggestion);

  try {
    const cities = await weatherApi(SEARCH_URL, { q: typed });
    const isNew = (city) => !capitals.some((c) => c.name === city.name && c.country === city.country);
    return [...capitals, ...cities.filter(isNew)];
  } catch (err) {
    console.warn(err);
    return capitals;
  }
}

searchInput.addEventListener("input", () => {
  closeSuggestions();
  const typed = searchInput.value.trim();
  if (!isEnglish(typed)) {
    setSearchHint("Please type the name in English.");
    return;
  }
  setSearchHint("");
  if (typed.length < 2) return;
  const id = suggestId;
  suggestTimer = setTimeout(async () => {
    const list = await findSuggestions(typed);
    if (id === suggestId) showSuggestions(list);
  }, 300);
});

searchInput.addEventListener("keydown", (e) => {
  if (!matches.length) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const step = e.key === "ArrowDown" ? 1 : -1;
    if (activeIndex < 0) activeIndex = step > 0 ? 0 : matches.length - 1;
    else activeIndex = (activeIndex + step + matches.length) % matches.length;
    [...suggestions.children].forEach((li, i) => li.setAttribute("aria-selected", String(i === activeIndex)));
    suggestions.children[activeIndex].scrollIntoView({ block: "nearest" });
    searchInput.setAttribute("aria-activedescendant", `suggestion-${activeIndex}`);
  } else if (e.key === "Enter" && activeIndex >= 0) {
    e.preventDefault();
    chooseSuggestion(activeIndex);
  } else if (e.key === "Escape") {
    e.preventDefault();
    closeSuggestions();
  }
});

suggestions.addEventListener("mousedown", (e) => e.preventDefault());
suggestions.addEventListener("click", (e) => {
  const item = e.target.closest("li");
  if (item) chooseSuggestion(Number(item.dataset.index));
});
searchInput.addEventListener("blur", closeSuggestions);

function setMenu(open) {
  siteLinks.classList.toggle("is-open", open);
  menuBtn.setAttribute("aria-expanded", String(open));
  menuBtn.firstElementChild.className = `fa-solid ${open ? "fa-xmark" : "fa-bars"}`;
}

menuBtn.addEventListener("click", () => setMenu(menuBtn.getAttribute("aria-expanded") !== "true"));
siteLinks.addEventListener("click", (e) => {
  if (e.target.closest("a")) setMenu(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && siteLinks.classList.contains("is-open")) {
    setMenu(false);
    menuBtn.focus();
  }
});

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const light = theme === "light";
  document.querySelector('meta[name="theme-color"]').content = light ? "#0b4f9c" : "#061322";
  themeBtn.setAttribute("aria-label", `Switch to ${light ? "dark" : "light"} mode`);
  themeBtn.firstElementChild.className = `fa-solid ${light ? "fa-moon" : "fa-sun"}`;
}

themeBtn.addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  setTheme(theme);
  try {
    if (theme === (lightScheme.matches ? "light" : "dark")) localStorage.removeItem("theme");
    else localStorage.setItem("theme", theme);
  } catch {
  }
});

lightScheme.addEventListener("change", (e) => {
  try {
    if (localStorage.getItem("theme")) return;
  } catch {
    // storage is blocked: follow the device
  }
  setTheme(e.matches ? "light" : "dark");
});

setTheme(document.documentElement.dataset.theme);

searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  closeSuggestions();
  getWeather(searchInput.value);
});

searchForm.addEventListener("reset", () => {
  setSearchHint("");
  closeSuggestions();
  searchInput.focus();
});
wideScreen.addEventListener("change", () => {
  setMenu(false);
  render();
});

prevBtn.addEventListener("click", () => shift(-1));
nextBtn.addEventListener("click", () => shift(1));

document.getElementById("copyright-year").textContent = new Date().getFullYear();

loadCountries();
setInterval(tickClock, 1000);
getWeather();

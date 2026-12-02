const WEATHER_KEY = "ee225647c1ec4c5fb2f114041262811";
const PIXABAY_KEY = "58877151-af87aa2e3face9a39c68ae7bc";
const FORECAST_URL = "https://api.weatherapi.com/v1/forecast.json";
const HISTORY_URL = "https://api.weatherapi.com/v1/history.json";
const PIXABAY_URL = "https://pixabay.com/api/";
const DEFAULT_CITY = "Alexandria";
const DAY_LABELS = { "-1": "Yesterday", 0: "Today", 1: "Tomorrow", 2: "Day After" };

const searchForm = document.getElementById("searchForm");
const searchInput = document.getElementById("searchInput");
const locationName = document.getElementById("locationName");
const statusMsg = document.getElementById("statusMsg");
const titlesRow = document.getElementById("dayTitles");
const cardsRow = document.getElementById("weatherCards");
const datesRow = document.getElementById("dayDates");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");

const state = {
  query: "",
  location: null,
  baseDate: "",
  start: 0,
  days: new Map(),
  photos: [],
  blocked: { prev: false, next: false },
  busy: false,
};
let requestId = 0;

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function formatDate(dateStr, options) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString("en-GB", options);
}

function dayLabel(offset) {
  return (
    DAY_LABELS[offset] ||
    formatDate(addDays(state.baseDate, offset), { weekday: "long" })
  );
}

function setMessage(text) {
  statusMsg.textContent = text;
}

async function weatherApi(url, params) {
  const qs = new URLSearchParams({ key: WEATHER_KEY, aqi: "no", alerts: "no", ...params });
  const res = await fetch(`${url}?${qs}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || "Something went wrong");
  return data;
}

async function getPhotos(query) {
  if (!PIXABAY_KEY || PIXABAY_KEY.startsWith("PUT_")) return [];
  try {
    const qs = new URLSearchParams({
      key: PIXABAY_KEY,
      q: query,
      image_type: "photo",
      orientation: "horizontal",
      per_page: 15,
      safesearch: "true",
    });
    const res = await fetch(`${PIXABAY_URL}?${qs}`);
    if (!res.ok) throw new Error(`Pixabay error ${res.status}`);
    const data = await res.json();
    return data.hits.map((p) => ({
      src: p.webformatURL,
      alt: p.tags || query,
      photographer: p.user,
    }));
  } catch (err) {
    console.warn(err);
    return [];
  }
}

async function fetchDay(offset) {
  if (state.days.has(offset)) return;
  const date = addDays(state.baseDate, offset);
  const url = offset < 0 ? HISTORY_URL : FORECAST_URL;
  const data = await weatherApi(url, { q: state.query, dt: date });
  state.days.set(offset, data.forecast.forecastday[0]);
}

async function getWeather(city) {
  const id = ++requestId;
  const q = city && city.trim() ? city.trim() : DEFAULT_CITY;
  setMessage("");

  try {
    const data = await weatherApi(FORECAST_URL, { q, days: 3 });
    if (id !== requestId) return;

    const { lat, lon, name, country } = data.location;
    state.query = `${lat},${lon}`;
    state.location = data.location;
    state.baseDate = data.forecast.forecastday[0].date;
    state.start = 0;
    state.photos = [];
    state.blocked = { prev: false, next: false };
    state.days = new Map(data.forecast.forecastday.map((d, i) => [i, d]));
    render();

    const photos = await getPhotos(`${name} ${country}`);
    if (id !== requestId) return;
    state.photos = photos;
    render();
  } catch (err) {
    if (id !== requestId) return;
    state.baseDate = "";
    locationName.textContent = "";
    titlesRow.innerHTML = cardsRow.innerHTML = datesRow.innerHTML = "";
    setMessage(err.message);
    updateButtons();
  }
}

async function shift(dir) {
  if (!state.baseDate || state.busy) return;

  const newStart = state.start + dir;
  const needed = dir > 0 ? newStart + 2 : newStart;
  state.busy = true;
  updateButtons();
  setMessage("");

  try {
    await fetchDay(needed);
    state.start = newStart;
    render();
  } catch (err) {
    state.blocked[dir > 0 ? "next" : "prev"] = true;
    setMessage(`Can't load that day: ${err.message}`);
  } finally {
    state.busy = false;
    updateButtons();
  }
}

function updateButtons() {
  const ready = Boolean(state.baseDate) && !state.busy;
  prevBtn.disabled = !ready || state.blocked.prev;
  nextBtn.disabled = !ready || state.blocked.next;
}

function photoFor(offset) {
  const n = state.photos.length;
  return n ? state.photos[((offset % n) + n) % n] : null;
}

function cardHtml(offset) {
  const day = state.days.get(offset);
  const { condition, maxtemp_c, mintemp_c } = day.day;
  const icon = `https:${condition.icon}`;
  const photo = photoFor(offset);

  const top = photo
    ? `<div class="position-relative">
         <img src="${esc(photo.src)}" class="card-img-top" loading="lazy"
              style="height: 130px; object-fit: cover"
              alt="${esc(photo.alt)}" title="Photo by ${esc(photo.photographer)} on Pixabay">
         <img src="${icon}" alt="${esc(condition.text)}"
              class="position-absolute top-0 end-0 m-2 rounded-circle bg-dark bg-opacity-50"
              style="width: 48px">
       </div>`
    : `<img src="${icon}" class="card-img-top mx-auto" style="width: 64px"
            alt="${esc(condition.text)}">`;

  return `
    <div class="col">
      <div class="card h-100 text-dark text-center overflow-hidden">
        ${top}
        <div class="card-body p-2 p-md-3">
          <h5 class="card-title fs-6">${esc(condition.text)}</h5>
          <p class="card-text small mb-1">High: ${maxtemp_c}°C</p>
          <p class="card-text small mb-0">Low: ${mintemp_c}°C</p>
        </div>
      </div>
    </div>`;
}

function render() {
  const offsets = [state.start, state.start + 1, state.start + 2];
  const dateFmt = { weekday: "short", day: "numeric", month: "short", year: "numeric" };

  locationName.textContent = `${state.location.name}, ${state.location.country}`;

  titlesRow.innerHTML = offsets
    .map((o) => `<div class="col"><h4 class="mb-0">${dayLabel(o)}</h4></div>`)
    .join("");

  cardsRow.innerHTML = offsets.map(cardHtml).join("");

  datesRow.innerHTML = offsets
    .map((o) => `<div class="col"><h5 class="mb-0">${formatDate(addDays(state.baseDate, o), dateFmt)}</h5></div>`)
    .join("");

  updateButtons();
}

searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  getWeather(searchInput.value);
});

searchForm.addEventListener("reset", () => getWeather());

prevBtn.addEventListener("click", () => shift(-1));
nextBtn.addEventListener("click", () => shift(1));

document.getElementById("copyright-year").textContent = new Date().getFullYear();

getWeather();

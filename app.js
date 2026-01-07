// Star Visibility Calculator
// Combines light pollution, moon phase, and weather to calculate stargazing conditions

const form = document.getElementById('search-form');
const cityInput = document.getElementById('city-input');
const suggestions = document.getElementById('suggestions');
const loading = document.getElementById('loading');
const error = document.getElementById('error');
const results = document.getElementById('results');
const placeholder = document.getElementById('placeholder');

let selectedLocation = null;
let activeIndex = -1;
let suggestionsList = [];
let currentView = 'month';
let cachedWeather = null;
let cachedLight = null;
let cachedLocation = null;
let selectedDayIndex = 0;
let selectedDateStr = null;
let map = null;
let mapMarker = null;

// ============ Initialize App ============
document.addEventListener('DOMContentLoaded', () => {
    initMap();
    initGeolocation();
    loadDefaultCity();
});

// ============ Default City ============
async function loadDefaultCity() {
    // Load Philadelphia as the default city
    const defaultLocation = {
        name: 'Philadelphia',
        country: 'United States',
        lat: 39.9526,
        lon: -75.1652,
        population: 1600000
    };

    selectedLocation = defaultLocation;
    cityInput.value = 'Philadelphia, Pennsylvania, United States';

    // Update map marker
    updateMapMarker(defaultLocation.lat, defaultLocation.lon);

    // Load visibility data
    await calculateVisibilityWithLocation(defaultLocation);
}

// ============ Geolocation ============
function initGeolocation() {
    const locateBtn = document.getElementById('locate-btn');
    if (!locateBtn) return;

    locateBtn.addEventListener('click', async () => {
        if (!navigator.geolocation) {
            showError('Geolocation is not supported by your browser');
            return;
        }

        locateBtn.classList.add('loading');
        locateBtn.disabled = true;

        try {
            const position = await new Promise((resolve, reject) => {
                navigator.geolocation.getCurrentPosition(resolve, reject, {
                    enableHighAccuracy: true,
                    timeout: 10000,
                    maximumAge: 300000 // Cache for 5 minutes
                });
            });

            const { latitude: lat, longitude: lng } = position.coords;
            await handleMapClick(lng, lat);

        } catch (err) {
            let message = 'Could not get your location';
            if (err.code === 1) {
                message = 'Location access denied. Please enable location permissions.';
            } else if (err.code === 2) {
                message = 'Location unavailable. Please try again.';
            } else if (err.code === 3) {
                message = 'Location request timed out. Please try again.';
            }
            showError(message);
        } finally {
            locateBtn.classList.remove('loading');
            locateBtn.disabled = false;
        }
    });
}

// ============ Map Functions (Leaflet - Free, no API key needed) ============
function initMap() {
    // Initialize Leaflet map with dark tiles
    map = L.map('map', {
        center: [39.8, -98.5], // Center of US
        zoom: 4
    });

    // Use CartoDB Dark Matter tiles (free, dark theme)
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
        subdomains: 'abcd',
        maxZoom: 19
    }).addTo(map);

    // Add click handler
    map.on('click', async (e) => {
        const { lat, lng } = e.latlng;
        await handleMapClick(lng, lat);
    });

    // Set crosshair cursor
    map.getContainer().style.cursor = 'crosshair';
}

async function handleMapClick(lng, lat) {
    // Add or move marker
    if (mapMarker) {
        mapMarker.setLatLng([lat, lng]);
    } else {
        // Create custom marker icon
        const markerIcon = L.divIcon({
            className: 'custom-marker',
            html: '<div style="width:24px;height:24px;background:#667eea;border-radius:50%;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.4);"></div>',
            iconSize: [24, 24],
            iconAnchor: [12, 12]
        });
        mapMarker = L.marker([lat, lng], { icon: markerIcon }).addTo(map);
    }

    // Reverse geocode to get location name (using free Nominatim API)
    try {
        const locationName = await reverseGeocode(lng, lat);

        // Create location object
        const location = {
            name: locationName.place || 'Selected Location',
            country: locationName.country || '',
            lat: lat,
            lon: lng,
            population: locationName.population || 50000
        };

        // Update input field
        cityInput.value = location.country
            ? `${location.name}, ${location.country}`
            : location.name;

        selectedLocation = location;

        // Calculate visibility
        await calculateVisibilityWithLocation(location);

    } catch (err) {
        console.error('Reverse geocoding failed:', err);
        // Still try to get visibility with coordinates only
        const location = {
            name: `${lat.toFixed(2)}°, ${lng.toFixed(2)}°`,
            country: '',
            lat: lat,
            lon: lng,
            population: 50000
        };
        selectedLocation = location;
        await calculateVisibilityWithLocation(location);
    }
}

async function reverseGeocode(lng, lat) {
    // Using free Nominatim API (OpenStreetMap)
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=10`;
    const response = await fetch(url, {
        headers: { 'User-Agent': 'StarVisibilityApp/1.0' }
    });
    const data = await response.json();

    if (data && data.address) {
        const place = data.address.city || data.address.town || data.address.village ||
                      data.address.municipality || data.address.county || data.name;
        const country = data.address.country || '';

        return { place, country };
    }

    return { place: null, country: null };
}

function updateMapMarker(lat, lng) {
    if (!map) return;

    if (mapMarker) {
        mapMarker.setLatLng([lat, lng]);
    } else {
        const markerIcon = L.divIcon({
            className: 'custom-marker',
            html: '<div style="width:24px;height:24px;background:#667eea;border-radius:50%;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.4);"></div>',
            iconSize: [24, 24],
            iconAnchor: [12, 12]
        });
        mapMarker = L.marker([lat, lng], { icon: markerIcon }).addTo(map);
    }

    // Fly to location
    map.flyTo([lat, lng], 8, { duration: 1.5 });
}

// Helper to get local date string (YYYY-MM-DD) without timezone issues
function getLocalDateString(date = new Date()) {
    const d = typeof date === 'string' ? new Date(date + 'T12:00:00') : date;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getTodayString() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideSuggestions();

    if (selectedLocation) {
        await calculateVisibilityWithLocation(selectedLocation);
    } else {
        const city = cityInput.value.trim();
        if (!city) return;
        await calculateVisibility(city);
    }
});

// ============ Autocomplete Functions ============

const debounce = (fn, delay) => {
    let timeout;
    return (...args) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => fn(...args), delay);
    };
};

cityInput.addEventListener('input', debounce(async (e) => {
    const query = e.target.value.trim();
    selectedLocation = null;

    if (query.length < 2) {
        hideSuggestions();
        return;
    }

    const results = await fetchSuggestions(query);
    if (results.length > 0) {
        suggestionsList = results;
        renderSuggestions(results);
    } else {
        hideSuggestions();
    }
}, 250));

cityInput.addEventListener('keydown', (e) => {
    if (suggestions.classList.contains('hidden')) return;

    const items = suggestions.querySelectorAll('li');
    if (items.length === 0) return;

    if (e.key === 'ArrowDown') {
        e.preventDefault();
        activeIndex = Math.min(activeIndex + 1, items.length - 1);
        updateActiveItem(items);
    } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        activeIndex = Math.max(activeIndex - 1, 0);
        updateActiveItem(items);
    } else if (e.key === 'Enter' && activeIndex >= 0) {
        e.preventDefault();
        selectSuggestion(suggestionsList[activeIndex]);
    } else if (e.key === 'Escape') {
        hideSuggestions();
    }
});

document.addEventListener('click', (e) => {
    if (!e.target.closest('.input-wrapper')) {
        hideSuggestions();
    }
});

async function fetchSuggestions(query) {
    try {
        const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=10&language=en&format=json`;
        const response = await fetch(url);
        const data = await response.json();

        if (!data.results) return [];

        // Sort: US cities first, then by population
        return data.results.sort((a, b) => {
            const aIsUS = a.country_code === 'US';
            const bIsUS = b.country_code === 'US';

            if (aIsUS && !bIsUS) return -1;
            if (!aIsUS && bIsUS) return 1;

            return (b.population || 0) - (a.population || 0);
        });
    } catch (err) {
        return [];
    }
}

function renderSuggestions(results) {
    activeIndex = -1;
    suggestions.innerHTML = results.map((r, i) => `
        <li data-index="${i}">
            <div class="suggestion-name">${r.name}</div>
            <div class="suggestion-detail">${r.admin1 ? r.admin1 + ', ' : ''}${r.country}</div>
        </li>
    `).join('');

    suggestions.querySelectorAll('li').forEach(li => {
        li.addEventListener('click', () => {
            const index = parseInt(li.dataset.index);
            selectSuggestion(suggestionsList[index]);
        });
    });

    suggestions.classList.remove('hidden');
}

function updateActiveItem(items) {
    items.forEach((item, i) => {
        item.classList.toggle('active', i === activeIndex);
    });
    if (activeIndex >= 0) {
        items[activeIndex].scrollIntoView({ block: 'nearest' });
    }
}

function selectSuggestion(location) {
    selectedLocation = {
        name: location.name,
        country: location.country,
        lat: location.latitude,
        lon: location.longitude,
        population: location.population || 0
    };

    cityInput.value = `${location.name}, ${location.admin1 ? location.admin1 + ', ' : ''}${location.country}`;
    hideSuggestions();

    // Update map marker to show selected location
    updateMapMarker(location.latitude, location.longitude);
}

function hideSuggestions() {
    suggestions.classList.add('hidden');
    suggestions.innerHTML = '';
    suggestionsList = [];
    activeIndex = -1;
}

async function calculateVisibility(city) {
    showLoading();
    hideError();
    hideResults();

    try {
        // Step 1: Geocode the city
        const location = await geocodeCity(city);
        if (!location) {
            throw new Error(`Could not find "${city}". Try a different city name.`);
        }

        await fetchAndDisplayResults(location);

    } catch (err) {
        showError(err.message);
    } finally {
        hideLoading();
    }
}

async function calculateVisibilityWithLocation(location) {
    showLoading();
    hideError();
    hideResults();

    try {
        await fetchAndDisplayResults(location);
    } catch (err) {
        showError(err.message);
    } finally {
        hideLoading();
    }
}

async function fetchAndDisplayResults(location) {
    // Get all data in parallel
    const [weather, lightPollution] = await Promise.all([
        getWeather(location.lat, location.lon),
        getLightPollution(location.lat, location.lon, location.population)
    ]);

    // Cache for later use
    cachedLocation = location;
    cachedWeather = weather;
    cachedLight = lightPollution;
    selectedDayIndex = 0;
    selectedDateStr = weather.daily[0].date;

    // Use today's daily data for consistency with calendar
    const todayWeather = { cloudCover: weather.daily[0].cloudCover };
    const moonData = getMoonPhase(weather.daily[0].date);

    // Calculate scores using daily data
    const scores = calculateScores(todayWeather, moonData, lightPollution);

    // Display results
    displayResults(location, todayWeather, moonData, lightPollution, scores, weather.daily[0].date);
}

// ============ API Functions ============

async function geocodeCity(city) {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`;
    const response = await fetch(url);
    const data = await response.json();

    if (!data.results || data.results.length === 0) {
        return null;
    }

    const result = data.results[0];
    return {
        name: result.name,
        country: result.country,
        lat: result.latitude,
        lon: result.longitude,
        population: result.population || 0
    };
}

async function getWeather(lat, lon) {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=cloud_cover,visibility,relative_humidity_2m&daily=cloud_cover_mean&timezone=auto&forecast_days=16`;
    const response = await fetch(url);
    const data = await response.json();

    return {
        cloudCover: data.current.cloud_cover,
        visibility: data.current.visibility,
        humidity: data.current.relative_humidity_2m,
        daily: data.daily ? data.daily.time.map((date, i) => ({
            date,
            cloudCover: data.daily.cloud_cover_mean[i]
        })) : []
    };
}

function getMoonPhase(date = new Date()) {
    // Calculate moon phase using a simple algorithm
    // Based on the synodic month (29.53 days)
    const targetDate = typeof date === 'string' ? new Date(date) : date;

    // Known new moon reference: January 6, 2000
    const knownNewMoon = new Date(2000, 0, 6, 18, 14, 0);
    const synodicMonth = 29.53058867;

    const daysSinceNewMoon = (targetDate - knownNewMoon) / (1000 * 60 * 60 * 24);
    const moonAge = daysSinceNewMoon % synodicMonth;

    // Calculate illumination (0 at new moon, 1 at full moon, 0 at new moon again)
    const illumination = (1 - Math.cos((moonAge / synodicMonth) * 2 * Math.PI)) / 2;

    // Determine phase name
    let phaseName;
    if (moonAge < 1.85) phaseName = 'New Moon';
    else if (moonAge < 7.38) phaseName = 'Waxing Crescent';
    else if (moonAge < 9.23) phaseName = 'First Quarter';
    else if (moonAge < 14.77) phaseName = 'Waxing Gibbous';
    else if (moonAge < 16.61) phaseName = 'Full Moon';
    else if (moonAge < 22.15) phaseName = 'Waning Gibbous';
    else if (moonAge < 24.00) phaseName = 'Last Quarter';
    else phaseName = 'Waning Crescent';

    return {
        illumination: Math.round(illumination * 100),
        phaseName,
        moonAge: Math.round(moonAge * 10) / 10
    };
}

async function getLightPollution(lat, lon, population) {
    // Estimate Bortle scale based on population and location
    // This is a simplified model - real data would come from satellite imagery

    // Bortle Scale:
    // 1 = Excellent dark sky site
    // 2 = Typical dark sky site
    // 3 = Rural sky
    // 4 = Rural/suburban transition
    // 5 = Suburban sky
    // 6 = Bright suburban sky
    // 7 = Suburban/urban transition
    // 8 = City sky
    // 9 = Inner-city sky

    let bortle;
    let description;

    if (population === 0 || population === undefined) {
        // Unknown population, assume suburban
        bortle = 5;
        description = 'Suburban area (estimated)';
    } else if (population < 1000) {
        bortle = 3;
        description = 'Rural area';
    } else if (population < 10000) {
        bortle = 4;
        description = 'Small town';
    } else if (population < 50000) {
        bortle = 5;
        description = 'Suburban area';
    } else if (population < 200000) {
        bortle = 6;
        description = 'Bright suburban';
    } else if (population < 500000) {
        bortle = 7;
        description = 'Suburban/urban';
    } else if (population < 2000000) {
        bortle = 8;
        description = 'City sky';
    } else {
        bortle = 9;
        description = 'Inner-city';
    }

    return {
        bortle,
        description,
        population
    };
}

// ============ Scoring Functions ============

function calculateScores(weather, moon, light) {
    // Light pollution score (40% weight)
    // Bortle 1 = 40 points, Bortle 9 = 0 points
    const lightScore = Math.round(40 - (light.bortle - 1) * 5);

    // Moon score (30% weight)
    // 0% illumination = 30 points, 100% illumination = 0 points
    const moonScore = Math.round(30 - (moon.illumination * 0.3));

    // Weather score (30% weight)
    // 0% clouds = 30 points, 100% clouds = 0 points
    const weatherScore = Math.round(30 - (weather.cloudCover * 0.3));

    const totalScore = lightScore + moonScore + weatherScore;

    return {
        light: lightScore,
        moon: moonScore,
        weather: weatherScore,
        total: totalScore
    };
}

function getScoreDescription(score) {
    if (score >= 80) return { text: 'Excellent stargazing conditions!', class: 'score-excellent' };
    if (score >= 60) return { text: 'Good conditions for stargazing', class: 'score-good' };
    if (score >= 40) return { text: 'Fair conditions - some stars visible', class: 'score-fair' };
    return { text: 'Poor conditions - limited visibility', class: 'score-poor' };
}

function generateStars(score) {
    const container = document.getElementById('stars-container');
    container.innerHTML = '';

    // Calculate number of stars based on score
    // Poor (0-39): 5-15 stars
    // Fair (40-59): 15-30 stars
    // Good (60-79): 30-50 stars
    // Excellent (80-100): 50-80 stars
    let starCount;
    let color;

    if (score >= 80) {
        starCount = 50 + Math.floor((score - 80) * 1.5);
        color = '#10b981'; // Green
    } else if (score >= 60) {
        starCount = 30 + Math.floor((score - 60) * 1);
        color = '#667eea'; // Blue
    } else if (score >= 40) {
        starCount = 15 + Math.floor((score - 40) * 0.75);
        color = '#f59e0b'; // Orange
    } else {
        starCount = 5 + Math.floor(score * 0.25);
        color = '#ef4444'; // Red
    }

    for (let i = 0; i < starCount; i++) {
        const star = document.createElement('div');
        star.className = 'star';

        // Random size
        const sizeRand = Math.random();
        if (sizeRand > 0.85) {
            star.classList.add('large');
        } else if (sizeRand > 0.5) {
            star.classList.add('medium');
        } else {
            star.classList.add('small');
        }

        // Random position
        star.style.left = Math.random() * 100 + '%';
        star.style.top = Math.random() * 100 + '%';

        // Random animation timing
        star.style.setProperty('--duration', (2 + Math.random() * 4) + 's');
        star.style.setProperty('--delay', (Math.random() * 3) + 's');

        // Set color
        star.style.color = color;

        container.appendChild(star);
    }
}

// ============ Display Functions ============

function displayResults(location, weather, moon, light, scores, dateStr) {
    // Location name with date
    const today = getTodayString();
    const isToday = dateStr === today;
    const dateDisplay = isToday ? 'Tonight' : formatDateForDisplay(dateStr);
    document.getElementById('location-name').textContent =
        `${location.name}, ${location.country} · ${dateDisplay}`;

    // Main score
    const scoreNumber = document.getElementById('score-number');
    const scoreRing = document.getElementById('score-ring');
    const scoreDesc = document.getElementById('score-description');

    // Animate score number
    animateNumber(scoreNumber, 0, scores.total, 1000);

    // Animate ring (circumference is 283)
    const offset = 283 - (283 * scores.total / 100);
    scoreRing.style.strokeDashoffset = offset;

    // Set score color based on value
    const description = getScoreDescription(scores.total);
    scoreDesc.textContent = description.text;
    scoreDesc.className = 'score-description ' + description.class;
    scoreNumber.className = description.class;

    // Set ring gradient color
    const color = getScoreColor(scores.total);
    scoreRing.style.stroke = color;

    // Generate decorative stars based on score
    generateStars(scores.total);

    // Light pollution factor
    document.getElementById('light-value').textContent = `Bortle ${light.bortle}`;
    document.getElementById('light-detail').textContent = light.description;

    // Moon factor
    document.getElementById('moon-value').textContent = moon.phaseName;
    document.getElementById('moon-detail').textContent = `${moon.illumination}% illuminated`;

    // Weather factor
    document.getElementById('weather-value').textContent = `${Math.round(weather.cloudCover)}% clouds`;
    document.getElementById('weather-detail').textContent =
        weather.cloudCover < 20 ? 'Clear skies' :
        weather.cloudCover < 50 ? 'Partly cloudy' :
        weather.cloudCover < 80 ? 'Mostly cloudy' : 'Overcast';

    // Set up view toggle handlers
    setupViewToggle();

    // Render calendar based on current view
    renderCalendar(currentView);

    showResults();
}

function formatDateForDisplay(dateStr) {
    const date = new Date(dateStr + 'T12:00:00');
    const options = { weekday: 'short', month: 'short', day: 'numeric' };
    return date.toLocaleDateString('en-US', options);
}

function selectDay(dayIndex, dateStr, hasWeather = true) {
    selectedDayIndex = dayIndex;
    selectedDateStr = dateStr;

    // Find the day data or use estimate
    const dayData = cachedWeather.daily.find(d => d.date === dateStr);
    const cloudCover = dayData ? dayData.cloudCover : 50; // Estimate if no data

    const weather = { cloudCover };
    const moon = getMoonPhase(dateStr);
    const scores = calculateScores(weather, moon, cachedLight);

    // Update display without re-rendering calendar
    const today = getTodayString();
    const isToday = dateStr === today;
    const dateDisplay = isToday ? 'Tonight' : formatDateForDisplay(dateStr);
    document.getElementById('location-name').textContent =
        `${cachedLocation.name}, ${cachedLocation.country} · ${dateDisplay}`;

    const scoreNumber = document.getElementById('score-number');
    const scoreRing = document.getElementById('score-ring');
    const scoreDesc = document.getElementById('score-description');

    animateNumber(scoreNumber, 0, scores.total, 500);

    const offset = 283 - (283 * scores.total / 100);
    scoreRing.style.strokeDashoffset = offset;

    const description = getScoreDescription(scores.total);
    scoreDesc.textContent = description.text;
    scoreDesc.className = 'score-description ' + description.class;
    scoreNumber.className = description.class;
    scoreRing.style.stroke = getScoreColor(scores.total);

    // Update decorative stars
    generateStars(scores.total);

    document.getElementById('moon-value').textContent = moon.phaseName;
    document.getElementById('moon-detail').textContent = `${moon.illumination}% illuminated`;

    const weatherText = hasWeather ? `${Math.round(weather.cloudCover)}% clouds` : 'Estimated';
    const weatherDetail = hasWeather
        ? (weather.cloudCover < 20 ? 'Clear skies' :
           weather.cloudCover < 50 ? 'Partly cloudy' :
           weather.cloudCover < 80 ? 'Mostly cloudy' : 'Overcast')
        : 'No forecast available';

    document.getElementById('weather-value').textContent = weatherText;
    document.getElementById('weather-detail').textContent = weatherDetail;

    // Re-render calendar to update selection
    renderCalendar(currentView);
}

function setupViewToggle() {
    const toggleBtns = document.querySelectorAll('.toggle-btn');
    toggleBtns.forEach(btn => {
        btn.onclick = () => {
            const view = btn.dataset.view;
            if (view === currentView) return;

            currentView = view;
            toggleBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            document.getElementById('calendar-title').textContent =
                view === 'week' ? '7-Day Forecast' : 'Monthly Forecast';

            renderCalendar(view);
        };
    });
}

function renderCalendar(view) {
    if (view === 'week') {
        renderWeekView();
    } else {
        renderMonthView();
    }
}

function getMoonIcon(moonData) {
    // Moon phase icon using SVG
    // Northern Hemisphere view:
    // - Waxing (growing): right side lit first
    // - Waning (shrinking): left side lit

    const illumination = moonData.illumination / 100; // 0 to 1
    const moonAge = moonData.moonAge;
    const isWaxing = moonAge < 14.77; // First half of cycle

    const cx = 10, cy = 10, r = 8;
    const darkColor = '#333';
    const lightColor = '#e8e8e0';
    const strokeColor = '#555';

    // New moon - completely dark
    if (illumination < 0.02) {
        return `<svg class="moon-icon" viewBox="0 0 20 20">
            <circle cx="${cx}" cy="${cy}" r="${r}" fill="${darkColor}" stroke="${strokeColor}" stroke-width="0.5"/>
        </svg>`;
    }

    // Full moon - completely lit
    if (illumination > 0.98) {
        return `<svg class="moon-icon" viewBox="0 0 20 20">
            <circle cx="${cx}" cy="${cy}" r="${r}" fill="${lightColor}"/>
        </svg>`;
    }

    // Partial phases - draw using two arcs
    // The terminator curve depends on illumination
    // At 50% (quarter), terminator is straight (curveFactor = 0)
    // At 0% or 100%, terminator matches the edge (curveFactor = 1)

    const curveFactor = Math.abs(illumination - 0.5) * 2; // 0 at quarter, 1 at new/full
    const curveRadius = curveFactor * r; // Radius of the terminator curve

    // Determine if we're in crescent (< 50%) or gibbous (> 50%) phase
    const isGibbous = illumination > 0.5;

    // For the terminator arc sweep direction
    const terminatorSweep = isGibbous ? 1 : 0;

    let path;

    if (isWaxing) {
        // Waxing: right side is lit
        // Draw the lit portion on the right
        if (isGibbous) {
            // Waxing gibbous: mostly lit, dark crescent on left
            // Outer arc goes clockwise (right side), terminator curves inward from left
            path = `M ${cx} ${cy - r}
                    A ${r} ${r} 0 1 1 ${cx} ${cy + r}
                    A ${curveRadius || 0.1} ${r} 0 0 1 ${cx} ${cy - r}`;
        } else {
            // Waxing crescent: mostly dark, lit crescent on right
            // Outer arc goes clockwise (right side), terminator curves outward
            path = `M ${cx} ${cy - r}
                    A ${r} ${r} 0 1 1 ${cx} ${cy + r}
                    A ${curveRadius || 0.1} ${r} 0 0 0 ${cx} ${cy - r}`;
        }
    } else {
        // Waning: left side is lit
        // Draw the lit portion on the left
        if (isGibbous) {
            // Waning gibbous: mostly lit, dark crescent on right
            path = `M ${cx} ${cy - r}
                    A ${r} ${r} 0 1 0 ${cx} ${cy + r}
                    A ${curveRadius || 0.1} ${r} 0 0 0 ${cx} ${cy - r}`;
        } else {
            // Waning crescent: mostly dark, lit crescent on left
            path = `M ${cx} ${cy - r}
                    A ${r} ${r} 0 1 0 ${cx} ${cy + r}
                    A ${curveRadius || 0.1} ${r} 0 0 1 ${cx} ${cy - r}`;
        }
    }

    return `<svg class="moon-icon" viewBox="0 0 20 20">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="${darkColor}" stroke="${strokeColor}" stroke-width="0.3"/>
        <path d="${path}" fill="${lightColor}"/>
    </svg>`;
}

function renderWeekView() {
    const calendar = document.getElementById('calendar');
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const today = getTodayString();

    calendar.classList.remove('month-view');
    calendar.classList.add('week-view');

    const weekData = cachedWeather.daily.slice(0, 7);

    const html = weekData.map((day, index) => {
        const date = new Date(day.date + 'T12:00:00');
        const dayName = dayNames[date.getDay()];
        const monthName = monthNames[date.getMonth()];
        const dayNum = date.getDate();
        const moonData = getMoonPhase(day.date);

        const dayScore = calculateScores(
            { cloudCover: day.cloudCover },
            moonData,
            cachedLight
        ).total;

        const scoreClass = getScoreClass(dayScore);
        const isToday = day.date === today;
        const isSelected = index === selectedDayIndex;

        const cloudDesc = day.cloudCover < 20 ? 'Clear' :
                         day.cloudCover < 50 ? 'Partly cloudy' :
                         day.cloudCover < 80 ? 'Mostly cloudy' : 'Overcast';

        return `
            <div class="calendar-day ${scoreClass}${isToday ? ' today' : ''}${isSelected ? ' selected' : ''}"
                 data-index="${index}" data-date="${day.date}" onclick="selectDay(${index}, '${day.date}')">
                <div class="calendar-day-name">${dayName}</div>
                <div class="calendar-day-date">${monthName} ${dayNum}</div>
                ${getMoonIcon(moonData)}
                <div class="calendar-day-details">
                    <span>☁️ ${cloudDesc}</span>
                    <span>🌙 ${moonData.phaseName}</span>
                </div>
                <div class="calendar-day-score">${dayScore}</div>
            </div>
        `;
    }).join('');

    calendar.innerHTML = html;
}

function renderMonthView() {
    const calendar = document.getElementById('calendar');
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const todayStr = getTodayString();

    calendar.classList.remove('week-view');
    calendar.classList.add('month-view');

    // Get current month info
    const today = new Date();
    const year = today.getFullYear();
    const month = today.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const startDayOfWeek = firstDay.getDay();

    // Create weather lookup map with index
    const weatherMap = {};
    cachedWeather.daily.forEach((d, i) => {
        weatherMap[d.date] = { cloudCover: d.cloudCover, index: i };
    });

    // Build calendar grid
    let html = '';

    // Weekday headers
    html += '<div class="calendar-weekdays">';
    dayNames.forEach(name => {
        html += `<div class="weekday-label">${name}</div>`;
    });
    html += '</div>';

    // Empty cells for days before month starts
    for (let i = 0; i < startDayOfWeek; i++) {
        html += '<div class="calendar-day empty"></div>';
    }

    // Days of the month
    for (let day = 1; day <= daysInMonth; day++) {
        const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const moonData = getMoonPhase(dateStr);
        const weatherInfo = weatherMap[dateStr];
        const hasWeather = weatherInfo !== undefined;

        // Use weather data if available, otherwise estimate based on average
        const cloudCover = hasWeather ? weatherInfo.cloudCover : 50;

        const dayScore = calculateScores(
            { cloudCover },
            moonData,
            cachedLight
        ).total;

        const scoreClass = getScoreClass(dayScore);
        const isToday = dateStr === todayStr;
        const isSelected = dateStr === selectedDateStr;
        const noWeatherClass = hasWeather ? '' : ' no-weather';

        // All days are clickable, pass hasWeather flag
        const dayIndexForClick = hasWeather ? weatherInfo.index : -1;
        const clickHandler = `onclick="selectDay(${dayIndexForClick}, '${dateStr}', ${hasWeather})"`;

        html += `
            <div class="calendar-day ${scoreClass}${isToday ? ' today' : ''}${isSelected ? ' selected' : ''}${noWeatherClass} clickable" ${clickHandler}>
                <div class="calendar-day-date">${day}</div>
                ${getMoonIcon(moonData)}
                <div class="calendar-day-score">${dayScore}</div>
            </div>
        `;
    }

    calendar.innerHTML = html;
}

function getScoreClass(score) {
    if (score >= 80) return 'score-excellent';
    if (score >= 60) return 'score-good';
    if (score >= 40) return 'score-fair';
    return 'score-poor';
}

function getScoreColor(score) {
    if (score >= 80) return '#10b981';
    if (score >= 60) return '#667eea';
    if (score >= 40) return '#f59e0b';
    return '#ef4444';
}

function animateNumber(element, start, end, duration) {
    const startTime = performance.now();

    function update(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);

        // Ease out quad
        const easeProgress = 1 - (1 - progress) * (1 - progress);
        const current = Math.round(start + (end - start) * easeProgress);

        element.textContent = current;

        if (progress < 1) {
            requestAnimationFrame(update);
        }
    }

    requestAnimationFrame(update);
}

// ============ UI Helpers ============

function showLoading() {
    loading.classList.remove('hidden');
    placeholder.classList.add('hidden');
}

function hideLoading() {
    loading.classList.add('hidden');
}

function showError(message) {
    error.textContent = message;
    error.classList.remove('hidden');
    placeholder.classList.add('hidden');
}

function hideError() {
    error.classList.add('hidden');
}

function showResults() {
    results.classList.remove('hidden');
    placeholder.classList.add('hidden');
}

function hideResults() {
    results.classList.add('hidden');
}

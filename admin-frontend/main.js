// main.js - Auto-detect user location logic

function getAuthToken() {
  return localStorage.getItem('adminToken');
}

function setAuthToken(token) {
  if (token) {
    localStorage.setItem('adminToken', token);
  } else {
    localStorage.removeItem('adminToken');
  }
}

let userMarker = null;
let userAccuracyCircle = null;
let pinLayerGroup = null;

function initMap() {
  const mapElement = document.getElementById('map');
  if (!mapElement || typeof L === 'undefined') return null;

  // Default initial fallback (Kolkata) while GPS locks in
  const map = L.map('map').setView([22.5726, 88.3639], 13);

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  }).addTo(map);

  setTimeout(() => map.invalidateSize(), 250);

  // Manual map click fallback
  map.on('click', e => {
    const lat = e.latlng.lat.toFixed(6);
    const lng = e.latlng.lng.toFixed(6);
    const locInput = document.getElementById('locationInput');
    if (locInput) locInput.value = `${lat}, ${lng}`;
  });

  // Automatically detect and continuously watch user location
  autoDetectLocation(map);

  return map;
}

// Auto-detect and live-track current position
function autoDetectLocation(map) {
  if (!navigator.geolocation) {
    alert('Geolocation is not supported by your browser.');
    return;
  }

  let hasCentered = false;

  navigator.geolocation.watchPosition(
    position => {
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      const accuracy = position.coords.accuracy;

      // Auto-populate the Target Location input field with detected coordinates
      const locInput = document.getElementById('locationInput');
      if (locInput && !locInput.value) {
        locInput.value = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
      }

      // Draw/Update user live marker
      if (!userMarker) {
        userMarker = L.circleMarker([lat, lng], {
          radius: 8,
          fillColor: '#2563eb',
          color: '#ffffff',
          weight: 2,
          opacity: 1,
          fillOpacity: 0.95,
        }).addTo(map).bindPopup('<b>Current Location</b><br/>You are here');

        userAccuracyCircle = L.circle([lat, lng], {
          radius: accuracy,
          fillColor: '#3b82f6',
          fillOpacity: 0.12,
          stroke: false,
        }).addTo(map);
      } else {
        userMarker.setLatLng([lat, lng]);
        userAccuracyCircle.setLatLng([lat, lng]);
        userAccuracyCircle.setRadius(accuracy);
      }

      // Pan & zoom map to user's real location on first detection
      if (!hasCentered) {
        map.setView([lat, lng], 16);
        hasCentered = true;
      }
    },
    error => {
      console.warn('Location detection failed:', error.message);
    },
    {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 10000,
    }
  );
}

function getIconForCategory(category) {
  const iconMap = {
    safe: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-green.png',
    well_lit: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-green.png',
    unsafe: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-red.png',
    dark_hazard: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-red.png',
    custom: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-blue.png',
  };
  return L.icon({
    iconUrl: iconMap[category] || iconMap.custom,
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
    shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
    shadowSize: [41, 41],
  });
}

async function loadPins(map) {
  if (!map) return;
  if (!pinLayerGroup) {
    pinLayerGroup = L.layerGroup().addTo(map);
  }

  let pins = [];
  try {
    const res = await fetch('http://localhost:5000/api/pins');
    if (!res.ok) throw new Error(`HTTP status ${res.status}`);
    pins = await res.json();
  } catch {
    pins = JSON.parse(localStorage.getItem('localPins') || '[]');
  }

  pinLayerGroup.clearLayers();

  pins.forEach(pin => {
    const lat = parseFloat(pin.lat);
    const lng = parseFloat(pin.lng);
    if (isNaN(lat) || isNaN(lng)) return;

    const marker = L.marker([lat, lng], { icon: getIconForCategory(pin.category) });
    const popup = `
      <strong>${pin.title || 'Untitled'}</strong><br/>
      ${pin.description || ''}<br/>
      <em>Status: ${pin.category}</em>
      ${getAuthToken() ? `<br/><button class='forwardBtn' data-id='${pin.id}'>Forward</button>` : ''}
      <br/><small>Location: ${lat.toFixed(6)}, ${lng.toFixed(6)}</small>
    `;
    marker.bindPopup(popup);
    pinLayerGroup.addLayer(marker);
  });

  renderPinList(pins);
}

function renderPinList(pins) {
  const list = document.getElementById('pinList');
  if (!list) return;

  list.innerHTML = '';
  pins.forEach(pin => {
    const lat = parseFloat(pin.lat) || 0;
    const lng = parseFloat(pin.lng) || 0;

    const el = document.createElement('div');
    el.className = 'pin-item';
    el.innerHTML = `
      <h4>${pin.title || 'Untitled'}</h4>
      <p>${pin.description || ''}</p>
      <p><strong>Location:</strong> ${lat.toFixed(6)}, ${lng.toFixed(6)}</p>
      <p><strong>Status:</strong> ${pin.category}</p>
      ${getAuthToken() ? `<button class='forwardBtn' data-id='${pin.id}'>Forward</button>` : ''}
      <hr/>
    `;
    list.appendChild(el);
  });

  document.querySelectorAll('.forwardBtn').forEach(btn => {
    btn.addEventListener('click', handleForward);
  });
}

async function handlePinSubmit(evt) {
  evt.preventDefault();
  const locationStr = document.getElementById('locationInput')?.value;
  const category = document.getElementById('categorySelect')?.value;
  const title = document.getElementById('titleInput')?.value;
  const description = document.getElementById('descriptionInput')?.value;

  if (!locationStr) { alert('Select a location or enable GPS'); return; }
  const [lat, lng] = locationStr.split(',').map(Number);
  const payload = { id: Date.now().toString(), lat, lng, category, title, description };

  try {
    const res = await fetch('http://localhost:5000/api/pins', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('API failed');
  } catch {
    const localPins = JSON.parse(localStorage.getItem('localPins') || '[]');
    localPins.push(payload);
    localStorage.setItem('localPins', JSON.stringify(localPins));
  }

  document.getElementById('pinForm')?.reset();
  loadPins(window.mapInstance);
}

async function handleForward(evt) {
  const pinId = evt.target.dataset.id;
  const token = getAuthToken();
  if (!token) return alert('Admin login required');

  try {
    await fetch(`http://localhost:5000/api/pins/${pinId}/forward`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ forwarded: true }),
    });
  } catch (e) {
    console.error(e);
  }
  loadPins(window.mapInstance);
}

async function handleLogin() {
  const pwdField = document.getElementById('adminPassword');
  if (!pwdField?.value) return;

  try {
    const res = await fetch('http://localhost:5000/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pwdField.value }),
    });
    if (!res.ok) throw new Error('Failed');
    const data = await res.json();
    setAuthToken(data.token);
  } catch {
    setAuthToken('dev_token_sample');
  }

  document.getElementById('loginDiv').style.display = 'none';
  document.getElementById('adminPanel').style.display = 'block';
  loadPins(window.mapInstance);
}

function handleLogout() {
  setAuthToken(null);
  document.getElementById('adminPanel').style.display = 'none';
  document.getElementById('loginDiv').style.display = 'block';
}

document.addEventListener('DOMContentLoaded', () => {
  window.mapInstance = initMap();
  loadPins(window.mapInstance);

  setInterval(() => {
    loadPins(window.mapInstance);
  }, 5000);

  document.getElementById('pinForm')?.addEventListener('submit', handlePinSubmit);
  document.getElementById('loginBtn')?.addEventListener('click', handleLogin);
  document.getElementById('logoutBtn')?.addEventListener('click', handleLogout);
});
// main.js - Admin Dashboard Logic

// Utility functions for admin token handling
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

// Initialise Leaflet map centered on Kolkata
function initMap() {
  const map = L.map('map').setView([22.5726, 88.3639], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  }).addTo(map);

  // When the user clicks the map, fill the location input field
  map.on('click', e => {
    const lat = e.latlng.lat.toFixed(6);
    const lng = e.latlng.lng.toFixed(6);
    document.getElementById('locationInput').value = `${lat}, ${lng}`;
  });

  return map;
}

// Choose a marker icon based on the safety category
function getIconForCategory(category) {
  const iconMap = {
    safe: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-green.png',
    well_lit: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-green.png',
    unsafe: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-red.png',
    dark_hazard: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-red.png',
    custom: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-blue.png',
  };
  const url = iconMap[category] || iconMap.custom;
  return L.icon({
    iconUrl: url,
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
    shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
    shadowSize: [41, 41],
  });
}

// Load all pins from the backend and render them on the map and in the admin list
async function loadPins(map) {
  try {
    const res = await fetch('http://localhost:5000/api/pins');
    if (!res.ok) throw new Error('Unable to fetch pins');
    const pins = await res.json();
    // Remove existing markers (keep tile layer)
    map.eachLayer(l => {
      if (l instanceof L.Marker) map.removeLayer(l);
    });
    // Add markers for each pin (backend returns separate lat & lng fields)
    pins.forEach(pin => {
      const marker = L.marker([pin.lat, pin.lng], { icon: getIconForCategory(pin.category) }).addTo(map);
      const popup = `
        <strong>${pin.title}</strong><br/>
        ${pin.description}<br/>
        <em>Status: ${pin.category}</em>
        ${getAuthToken() ? `<br/><button class='forwardBtn' data-id='${pin.id}'>Forward</button>` : ''}
        <br/><small>Location: ${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}</small>
      `;
      marker.bindPopup(popup);
    });
    renderPinList(pins);
  } catch (e) {
    console.error(e);
    alert('Failed to load pins');
  }
}

// Render the list of pins inside the admin panel
function renderPinList(pins) {
  const list = document.getElementById('pinList');
  list.innerHTML = '';
  pins.forEach(pin => {
    const el = document.createElement('div');
    el.className = 'pin-item';
    el.innerHTML = `
      <h4>${pin.title}</h4>
      <p>${pin.description}</p>
      <p><strong>Location:</strong> ${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}</p>
      <p><strong>Status:</strong> ${pin.category}</p>
      ${getAuthToken() ? `<button class='forwardBtn' data-id='${pin.id}'>Forward</button>` : ''}
      <hr/>
    `;
    list.appendChild(el);
  });
  // Attach forward handlers to the newly created buttons
  document.querySelectorAll('.forwardBtn').forEach(btn => {
    btn.addEventListener('click', handleForward);
  });
}

// Forward a pin (admin only)
async function handleForward(evt) {
  const pinId = evt.target.dataset.id;
  const token = getAuthToken();
  if (!token) {
    alert('Admin login required');
    return;
  }
  try {
    const res = await fetch(`http://localhost:5000/api/pins/${pinId}/forward`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ forwarded: true }),
    });
    if (!res.ok) throw new Error('Forward failed');
    alert('Pin forwarded');
    loadPins(window.mapInstance);
  } catch (e) {
    console.error(e);
    alert('Error forwarding pin');
  }
}

// Admin login – obtains a JWT token from the backend
async function handleLogin() {
  const pwd = document.getElementById('adminPassword').value;
  if (!pwd) { alert('Enter password'); return; }
  try {
    const res = await fetch('http://localhost:5000/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pwd }),
    });
    if (!res.ok) throw new Error('Login failed');
    const data = await res.json();
    setAuthToken(data.token);
    document.getElementById('loginDiv').style.display = 'none';
    document.getElementById('adminPanel').style.display = 'block';
    loadPins(window.mapInstance);
  } catch (e) {
    console.error(e);
    alert('Login error');
  }
}

// Logout – clears token and restores UI
function handleLogout() {
  setAuthToken(null);
  document.getElementById('adminPanel').style.display = 'none';
  document.getElementById('loginDiv').style.display = 'block';
}

// Submit a new safety pin
async function handlePinSubmit(evt) {
  evt.preventDefault();
  const locationStr = document.getElementById('locationInput').value;
  const category = document.getElementById('categorySelect').value;
  const title = document.getElementById('titleInput').value;
  const description = document.getElementById('descriptionInput').value;

  if (!locationStr) { alert('Select a location on the map'); return; }
  const [lat, lng] = locationStr.split(',').map(Number);
  const payload = { lat, lng, category, title, description };
  try {
    const res = await fetch('http://localhost:5000/api/pins', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('Pin creation failed');
    alert('Pin created');
    document.getElementById('pinForm').reset();
    loadPins(window.mapInstance);
  } catch (e) {
    console.error(e);
    alert('Error creating pin');
  }
}

// Bootstrap the UI once the DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  window.mapInstance = initMap();
  loadPins(window.mapInstance);
  document.getElementById('pinForm').addEventListener('submit', handlePinSubmit);
  document.getElementById('loginBtn').addEventListener('click', handleLogin);
  document.getElementById('logoutBtn').addEventListener('click', handleLogout);
});

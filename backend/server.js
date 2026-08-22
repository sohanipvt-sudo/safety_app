const express = require('express');
const cors = require('cors');
require('dotenv').config();
const pool = require('./db');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Set your Admin Secret key
const ADMIN_SECRET = process.env.ADMIN_SECRET || 'admin123';

// Admin Login Endpoint
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  if (password === ADMIN_SECRET) {
    return res.json({ success: true, token: 'authenticated-admin-token' });
  }
  return res.status(401).json({ error: 'Unauthorized: Invalid Admin Password' });
});

// Middleware to protect admin routes
const requireAdmin = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (authHeader === 'Bearer authenticated-admin-token') {
    return next();
  }
  return res.status(403).json({ error: 'Access Denied: Admin privileges required.' });
};

// PUBLIC: Anyone can view safe/unsafe pins
app.get('/api/pins', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT p.id, p.latitude AS lat, p.longitude AS lng, p.category, p.title, 
              p.description, p.action_status AS "actionStatus", p.created_at
       FROM location_pins p
       ORDER BY p.created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching pins:', err);
    res.status(500).json({ error: 'Database error fetching pins' });
  }
});

// PUBLIC: Anyone can submit a safety/hazard pin
app.post('/api/pins', async (req, res) => {
  const { lat, lng, category, title, description } = req.body;

  if (!lat || !lng || !category || !title) {
    return res.status(400).json({ error: 'Missing coordinates, title, or category' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO location_pins (latitude, longitude, category, title, description)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, latitude AS lat, longitude AS lng, category, title, description, action_status AS "actionStatus"`,
      [lat, lng, category, title, description || '']
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('Error inserting pin:', err);
    res.status(500).json({ error: 'Database error saving pin' });
  }
});

// PROTECTED (Admin Only): View full logs and forward to police / authorities
app.patch('/api/pins/:id/forward', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const { actionStatus } = req.body;

  try {
    const result = await pool.query(
      `UPDATE location_pins 
       SET action_status = $1 
       WHERE id = $2 
       RETURNING id, action_status AS "actionStatus"`,
      [actionStatus || 'forwarded_to_police', id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Pin not found' });
    }

    res.json({ message: 'Status updated and forwarded successfully', pin: result.rows[0] });
  } catch (err) {
    console.error('Error updating pin:', err);
    res.status(500).json({ error: 'Database error updating status' });
  }
});

app.listen(PORT, () => {
  console.log(`Backend server running on http://localhost:${PORT}`);
});
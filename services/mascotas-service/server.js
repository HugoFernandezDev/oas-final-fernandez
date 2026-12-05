'use strict';

const express = require('express');
const { Pool } = require('pg');
const os = require('os');

const PORT = Number(process.env.PORT || 3001);
const APP_VERSION = process.env.APP_VERSION || 'v1.0.0';
const DB_SSL = process.env.DB_SSL === 'true';

const pool = new Pool({
  host: process.env.DB_HOST || 'postgres',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'vetcare_db',
  user: process.env.DB_USER || 'vetcare_admin',
  password: process.env.DB_PASSWORD,
  ssl: DB_SSL ? { rejectUnauthorized: false } : false,
  max: 10,
  connectionTimeoutMillis: 5000,
});

const app = express();
app.use(express.json());

function log(level, message, extra = {}) {
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      level,
      service: 'mascotas-service',
      version: APP_VERSION,
      pod: os.hostname(),
      message,
      ...extra,
    }),
  );
}

async function initSchema() {
  await pool.query('CREATE SCHEMA IF NOT EXISTS mascotas_schema');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS mascotas_schema.mascotas (
      id SERIAL PRIMARY KEY,
      nombre VARCHAR(100) NOT NULL,
      especie VARCHAR(50) NOT NULL,
      raza VARCHAR(80) NOT NULL DEFAULT 'Mestizo',
      edad_anios INTEGER NOT NULL DEFAULT 1 CHECK (edad_anios >= 0),
      propietario VARCHAR(120) NOT NULL,
      telefono VARCHAR(30) NOT NULL DEFAULT '',
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
  `);
  const { rows } = await pool.query('SELECT COUNT(*)::int AS total FROM mascotas_schema.mascotas');
  if (rows[0].total === 0) {
    await pool.query(`
      INSERT INTO mascotas_schema.mascotas (nombre, especie, raza, edad_anios, propietario, telefono) VALUES
        ('Max', 'Perro', 'Golden Retriever', 3, 'Hugo Fernández', '987654321'),
        ('Luna', 'Gato', 'Siamés', 2, 'Ana Félix', '981234567'),
        ('Rocky', 'Perro', 'Bulldog Francés', 4, 'Carlos Mendoza', '976543210');
    `);
    log('INFO', 'seeded_mascotas', { count: 3 });
  }
}

app.get(['/health', '/api/mascotas/health'], (_req, res) => {
  res.status(200).json({ status: 'ok', service: 'mascotas-service', version: APP_VERSION, pod: os.hostname() });
});

app.get(['/ready', '/api/mascotas/ready'], async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({ status: 'ready', service: 'mascotas-service', schema: 'mascotas_schema' });
  } catch (err) {
    res.status(503).json({ status: 'not_ready', error: err.message });
  }
});

app.get('/api/mascotas', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, nombre, especie, raza, edad_anios, propietario, telefono, created_at FROM mascotas_schema.mascotas ORDER BY id DESC',
    );
    res.status(200).json({ service: 'mascotas-service', version: APP_VERSION, pod: os.hostname(), count: rows.length, mascotas: rows });
  } catch (err) {
    log('ERROR', 'list_mascotas_failed', { error: err.message });
    res.status(500).json({ error: 'Error al listar mascotas' });
  }
});

app.get('/api/mascotas/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inválido' });
    const { rows } = await pool.query(
      'SELECT id, nombre, especie, raza, edad_anios, propietario, telefono, created_at FROM mascotas_schema.mascotas WHERE id = $1',
      [id],
    );
    if (rows.length === 0) return res.status(404).json({ error: `Mascota #${id} no encontrada` });
    res.status(200).json({ service: 'mascotas-service', version: APP_VERSION, mascota: rows[0] });
  } catch (err) {
    log('ERROR', 'get_mascota_failed', { error: err.message });
    res.status(500).json({ error: 'Error al consultar mascota' });
  }
});

app.post('/api/mascotas', async (req, res) => {
  try {
    const nombre = String(req.body.nombre || '').trim();
    const especie = String(req.body.especie || '').trim();
    const raza = String(req.body.raza || 'Mestizo').trim();
    const edadAnios = Number(req.body.edad_anios ?? 1);
    const propietario = String(req.body.propietario || '').trim();
    const telefono = String(req.body.telefono || '').trim();

    if (!nombre || !especie || !propietario) {
      return res.status(400).json({ error: 'Los campos nombre, especie y propietario son obligatorios.' });
    }
    const { rows } = await pool.query(
      `INSERT INTO mascotas_schema.mascotas (nombre, especie, raza, edad_anios, propietario, telefono)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, nombre, especie, raza, edad_anios, propietario, telefono, created_at`,
      [nombre, especie, raza, Number.isFinite(edadAnios) ? Math.max(0, Math.floor(edadAnios)) : 1, propietario, telefono],
    );
    log('INFO', 'mascota_created', { id: rows[0].id, nombre });
    res.status(201).json({ service: 'mascotas-service', version: APP_VERSION, mascota: rows[0] });
  } catch (err) {
    log('ERROR', 'create_mascota_failed', { error: err.message });
    res.status(500).json({ error: 'Error al registrar mascota' });
  }
});

async function start() {
  for (let i = 1; i <= 15; i++) {
    try {
      await initSchema();
      break;
    } catch (err) {
      log('WARN', 'db_retry', { attempt: i, error: err.message });
      if (i === 15) process.exit(1);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  const server = app.listen(PORT, '0.0.0.0', () => log('INFO', 'started', { port: PORT }));
  const shutdown = () => server.close(async () => { await pool.end(); process.exit(0); });
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start();

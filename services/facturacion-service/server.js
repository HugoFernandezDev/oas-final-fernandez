'use strict';

const express = require('express');
const { Pool } = require('pg');
const os = require('os');

const PORT = Number(process.env.PORT || 3003);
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
      service: 'facturacion-service',
      version: APP_VERSION,
      pod: os.hostname(),
      message,
      ...extra,
    }),
  );
}

async function initSchema() {
  await pool.query('CREATE SCHEMA IF NOT EXISTS facturacion_schema');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS facturacion_schema.boletas (
      id SERIAL PRIMARY KEY,
      codigo VARCHAR(30) NOT NULL UNIQUE,
      cita_id INTEGER NOT NULL,
      propietario VARCHAR(120) NOT NULL,
      concepto VARCHAR(180) NOT NULL,
      monto NUMERIC(10, 2) NOT NULL CHECK (monto >= 0),
      estado_pago VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
      metodo_pago VARCHAR(40),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
  `);
}

app.get(['/health', '/api/facturacion/health'], (_req, res) => {
  res.status(200).json({ status: 'ok', service: 'facturacion-service', version: APP_VERSION, pod: os.hostname() });
});

app.get(['/ready', '/api/facturacion/ready'], async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({ status: 'ready', service: 'facturacion-service', schema: 'facturacion_schema' });
  } catch (err) {
    res.status(503).json({ status: 'not_ready', error: err.message });
  }
});

app.get('/api/facturacion/boletas', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, codigo, cita_id, propietario, concepto, monto::float AS monto, estado_pago, metodo_pago, created_at
       FROM facturacion_schema.boletas ORDER BY id DESC`,
    );
    res.status(200).json({ service: 'facturacion-service', version: APP_VERSION, pod: os.hostname(), count: rows.length, boletas: rows });
  } catch (err) {
    log('ERROR', 'list_boletas_failed', { error: err.message });
    res.status(500).json({ error: 'Error al listar boletas' });
  }
});

app.post('/api/facturacion/boletas', async (req, res) => {
  try {
    const citaId = Number(req.body.cita_id);
    const propietario = String(req.body.propietario || '').trim();
    const concepto = String(req.body.concepto || '').trim();
    const monto = Number(req.body.monto);

    if (!Number.isInteger(citaId) || citaId <= 0 || !propietario || !concepto || !Number.isFinite(monto) || monto < 0) {
      return res.status(400).json({ error: 'Datos inválidos para emitir boleta.' });
    }
    const codigo = `BOL-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
    const { rows } = await pool.query(
      `INSERT INTO facturacion_schema.boletas (codigo, cita_id, propietario, concepto, monto, estado_pago)
       VALUES ($1, $2, $3, $4, $5, 'PENDIENTE')
       RETURNING id, codigo, cita_id, propietario, concepto, monto::float AS monto, estado_pago, metodo_pago, created_at`,
      [codigo, citaId, propietario, concepto, monto],
    );
    log('INFO', 'boleta_created', { id: rows[0].id, codigo, cita_id: citaId });
    res.status(201).json({ service: 'facturacion-service', version: APP_VERSION, boleta: rows[0] });
  } catch (err) {
    log('ERROR', 'create_boleta_failed', { error: err.message });
    res.status(500).json({ error: 'Error al emitir boleta' });
  }
});

// CU-03: pago simulado de boleta
app.patch('/api/facturacion/boletas/:id/pagar', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const metodoPago = String(req.body.metodo_pago || 'Yape').trim();
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inválido' });

    const { rows } = await pool.query(
      `UPDATE facturacion_schema.boletas
       SET estado_pago = 'PAGADO', metodo_pago = $2
       WHERE id = $1
       RETURNING id, codigo, cita_id, propietario, concepto, monto::float AS monto, estado_pago, metodo_pago, created_at`,
      [id, metodoPago],
    );
    if (rows.length === 0) return res.status(404).json({ error: `Boleta #${id} no encontrada` });
    log('INFO', 'boleta_paid', { id, metodo_pago: metodoPago });
    res.status(200).json({ service: 'facturacion-service', version: APP_VERSION, boleta: rows[0] });
  } catch (err) {
    log('ERROR', 'pay_boleta_failed', { error: err.message });
    res.status(500).json({ error: 'Error al registrar pago' });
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

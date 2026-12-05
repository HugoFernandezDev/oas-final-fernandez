'use strict';

const express = require('express');
const { Pool } = require('pg');
const crypto = require('crypto');
const os = require('os');

const PORT = Number(process.env.PORT || 3002);
const APP_VERSION = process.env.APP_VERSION || 'v1.0.0';
const DB_SSL = process.env.DB_SSL === 'true';
const MASCOTAS_SERVICE_URL = (process.env.MASCOTAS_SERVICE_URL || 'http://mascotas-service').replace(/\/$/, '');
const FACTURACION_SERVICE_URL = (process.env.FACTURACION_SERVICE_URL || 'http://facturacion-service').replace(/\/$/, '');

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
      service: 'citas-service',
      version: APP_VERSION,
      pod: os.hostname(),
      message,
      ...extra,
    }),
  );
}

async function initSchema() {
  await pool.query('CREATE SCHEMA IF NOT EXISTS citas_schema');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS citas_schema.citas (
      id SERIAL PRIMARY KEY,
      mascota_id INTEGER NOT NULL,
      mascota_nombre VARCHAR(100) NOT NULL,
      propietario VARCHAR(120) NOT NULL,
      motivo VARCHAR(160) NOT NULL,
      veterinario VARCHAR(100) NOT NULL DEFAULT 'Dra. Valeria Quispe',
      fecha_cita VARCHAR(30) NOT NULL,
      costo_estimado NUMERIC(10, 2) NOT NULL DEFAULT 60.00,
      estado VARCHAR(30) NOT NULL DEFAULT 'PROGRAMADA',
      boleta_id INTEGER,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
  `);
}

app.get(['/health', '/api/citas/health'], (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'citas-service',
    sede: 'VetCare Sur - San Vicente de Canete (CI/CD OIDC)',
    version: APP_VERSION,
    pod: os.hostname(),
    upstreams: { mascotas: MASCOTAS_SERVICE_URL, facturacion: FACTURACION_SERVICE_URL },
  });
});

app.get(['/ready', '/api/citas/ready'], async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({ status: 'ready', service: 'citas-service', schema: 'citas_schema' });
  } catch (err) {
    res.status(503).json({ status: 'not_ready', error: err.message });
  }
});

// Endpoint controlado para demostrar la alarma CloudWatch de errores 5XX del ALB -> SNS (Fase 6)
app.get('/api/citas/error-test', (_req, res) => {
  log('ERROR', 'simulated_500_for_cloudwatch_alarm');
  res.status(500).json({
    error: 'Error HTTP 500 simulado para verificación de alarma CloudWatch + SNS',
    service: 'citas-service',
    version: APP_VERSION,
  });
});

app.get('/api/citas', async (req, res) => {
  try {
    if (req.query.work === '1') {
      crypto.pbkdf2Sync('vetcare-hpa-load', 'ap10-salt', 12000, 32, 'sha256');
    }
    const { rows } = await pool.query(
      `SELECT id, mascota_id, mascota_nombre, propietario, motivo, veterinario, fecha_cita,
              costo_estimado::float AS costo_estimado, estado, boleta_id, created_at
       FROM citas_schema.citas ORDER BY id DESC`,
    );
    res.status(200).json({ service: 'citas-service', version: APP_VERSION, pod: os.hostname(), count: rows.length, citas: rows });
  } catch (err) {
    log('ERROR', 'list_citas_failed', { error: err.message });
    res.status(500).json({ error: 'Error al listar citas' });
  }
});

// CU-02 (Multi-microservicio): valida mascota en mascotas-service -> crea cita -> emite boleta en facturacion-service
app.post('/api/citas', async (req, res) => {
  try {
    const mascotaId = Number(req.body.mascota_id);
    const motivo = String(req.body.motivo || '').trim();
    const veterinario = String(req.body.veterinario || 'Dra. Valeria Quispe').trim();
    const fechaCita = String(req.body.fecha_cita || new Date().toISOString().slice(0, 10)).trim();
    const costoEstimado = Number(req.body.costo_estimado ?? 65.0);

    if (!Number.isInteger(mascotaId) || mascotaId <= 0 || !motivo) {
      return res.status(400).json({ error: 'Los campos mascota_id (entero positivo) y motivo son obligatorios.' });
    }

    // 1) Comunicación interna vía Service de Kubernetes hacia mascotas-service
    const mascotaResp = await fetch(`${MASCOTAS_SERVICE_URL}/api/mascotas/${mascotaId}`);
    if (mascotaResp.status === 404) {
      return res.status(404).json({ error: `La mascota #${mascotaId} no existe en mascotas-service.` });
    }
    if (!mascotaResp.ok) {
      return res.status(502).json({ error: 'Error al consultar mascotas-service.' });
    }
    const mascotaData = await mascotaResp.json();
    const mascota = mascotaData.mascota;

    // 2) Persistir cita en el esquema propio citas_schema
    const insertRes = await pool.query(
      `INSERT INTO citas_schema.citas (mascota_id, mascota_nombre, propietario, motivo, veterinario, fecha_cita, costo_estimado, estado)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'PROGRAMADA')
       RETURNING id, mascota_id, mascota_nombre, propietario, motivo, veterinario, fecha_cita, costo_estimado::float AS costo_estimado, estado, boleta_id, created_at`,
      [mascotaId, mascota.nombre, mascota.propietario, motivo, veterinario, fechaCita, Number.isFinite(costoEstimado) ? costoEstimado : 65.0],
    );
    const cita = insertRes.rows[0];

    // 3) Comunicación interna vía Service de Kubernetes hacia facturacion-service
    let boleta = null;
    try {
      const billResp = await fetch(`${FACTURACION_SERVICE_URL}/api/facturacion/boletas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cita_id: cita.id,
          propietario: mascota.propietario,
          concepto: `${motivo} (${mascota.nombre})`,
          monto: cita.costo_estimado,
        }),
      });
      if (billResp.ok) {
        const billJson = await billResp.json();
        boleta = billJson.boleta;
        await pool.query('UPDATE citas_schema.citas SET boleta_id = $1 WHERE id = $2', [boleta.id, cita.id]);
        cita.boleta_id = boleta.id;
      }
    } catch (billErr) {
      log('WARN', 'facturacion_call_failed', { error: billErr.message, cita_id: cita.id });
    }

    log('INFO', 'cita_created_interservice', { cita_id: cita.id, mascota_id: mascotaId, boleta_id: cita.boleta_id });
    return res.status(201).json({
      service: 'citas-service',
      version: APP_VERSION,
      pod: os.hostname(),
      cita,
      boleta,
    });
  } catch (err) {
    log('ERROR', 'create_cita_failed', { error: err.message });
    return res.status(500).json({ error: 'Error al agendar cita veterinaria' });
  }
});

// CU-04: completar cita médica
app.patch('/api/citas/:id/completar', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inválido' });
    const { rows } = await pool.query(
      `UPDATE citas_schema.citas SET estado = 'COMPLETADA'
       WHERE id = $1
       RETURNING id, mascota_id, mascota_nombre, propietario, motivo, veterinario, fecha_cita, costo_estimado::float AS costo_estimado, estado, boleta_id`,
      [id],
    );
    if (rows.length === 0) return res.status(404).json({ error: `Cita #${id} no encontrada` });
    log('INFO', 'cita_completed', { cita_id: id });
    res.status(200).json({ service: 'citas-service', version: APP_VERSION, cita: rows[0] });
  } catch (err) {
    log('ERROR', 'complete_cita_failed', { error: err.message });
    res.status(500).json({ error: 'Error al completar cita' });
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

# Caso de Negocio — VetCare Sur (Clínica Veterinaria Cloud)

**Estudiante:** Hugo Adrián Fernández Audante  
**Curso:** OAS – Orquestadores y Automatización de Software (`S13 · AP10`)  
**Negocio único registrado en Classroom:** `VetCare Sur`

---

## 1. Problema y Usuarios

**VetCare Sur** es una clínica veterinaria en crecimiento en la provincia de Cañete que atiende consultas generales, campañas de vacunación, cirugías ambulatorias y grooming. Actualmente registra fichas de mascotas en hojas de cálculo locales, agenda citas por WhatsApp y emite comprobantes manualmente en caja. Durante campañas de vacunación y fines de semana, la recepción colapsa, se producen cruces de horarios, se pierde el historial de mascotas atendidas y no existe trazabilidad entre las citas programadas y las boletas pagadas.

El sistema atiende a **tres perfiles de usuarios**:
1. **Recepcionistas:** registran nuevas mascotas y propietarios, agendan citas médicas y cobran las boletas generadas.
2. **Médicos veterinarios:** consultan las citas programadas del día y marcan cada atención como completada.
3. **Administradores de clínica:** supervisan disponibilidad, métricas de rendimiento, alertas operativas y costos cloud.

**Qué necesita resolver:** disponer de una plataforma web centralizada en AWS, accesible desde un único dominio HTTPS (`CloudFront`), con microservicios desacoplados que escalen automáticamente ante picos de demanda en citas (`HPA`), datos persistentes en una base de datos relacional privada (`Amazon RDS PostgreSQL`), gestión segura de credenciales (`AWS Secrets Manager`) y entregas automatizadas sin cortes (`GitHub Actions + OIDC`).

---

## 2. Casos de Uso (5 demostrables de punta a punta)

| ID | Caso de uso | Flujo y microservicios involucrados |
|---|---|---|
| **CU-01** | Registrar y listar mascotas | Frontend → CloudFront → ALB → `mascotas-service` (`POST /api/mascotas`, `GET /api/mascotas`) → RDS (`mascotas_schema`). |
| **CU-02** | Agendar cita médica con boleta automática *(multi-microservicio)* | Frontend → CloudFront → ALB → `citas-service` (`POST /api/citas`) → valida mascota vía Service K8s en `mascotas-service` (`GET /api/mascotas/:id`) → guarda en `citas_schema` → emite boleta vía Service K8s en `facturacion-service` (`POST /api/facturacion/boletas`). |
| **CU-03** | Consultar y registrar pago simulado de boleta | Frontend → CloudFront → ALB → `facturacion-service` (`GET /api/facturacion/boletas`, `PATCH /api/facturacion/boletas/:id/pagar`) → RDS (`facturacion_schema`). |
| **CU-04** | Marcar cita médica como completada | Frontend → CloudFront → ALB → `citas-service` (`PATCH /api/citas/:id/completar`) → RDS (`citas_schema`). |
| **CU-05** | Verificación de salud y versión desplegada por CI/CD | Frontend/CLI → `GET /api/mascotas/health`, `GET /api/citas/health`, `GET /api/facturacion/health` mostrando la versión actualizada automáticamente por GitHub Actions. |

---

## 3. Tabla de Microservicios

| Microservicio | Responsabilidad única | Endpoints REST | Esquema / Tablas propias (RDS) |
|---|---|---|---|
| **`mascotas-service`** | Ciclo de vida de mascotas y propietarios (catálogo clínico) | `GET /api/mascotas`, `GET /api/mascotas/:id`, `POST /api/mascotas`, `GET /api/mascotas/health`, `GET /api/mascotas/ready` | `mascotas_schema.mascotas` |
| **`citas-service`** *(con HPA 2→6)* | Agenda de consultas médicas y orquestación de reserva | `GET /api/citas`, `POST /api/citas`, `PATCH /api/citas/:id/completar`, `GET /api/citas/error-test`, `GET /api/citas/health`, `GET /api/citas/ready` | `citas_schema.citas` |
| **`facturacion-service`** | Emisión de boletas veterinarias y registro de pagos simulados | `GET /api/facturacion/boletas`, `POST /api/facturacion/boletas`, `PATCH /api/facturacion/boletas/:id/pagar`, `GET /api/facturacion/health`, `GET /api/facturacion/ready` | `facturacion_schema.boletas` |

> **Regla de aislamiento de datos:** ningún microservicio lee ni escribe tablas de otro esquema; toda colaboración ocurre mediante llamadas REST internas a través de los `Service` (`ClusterIP`) de Kubernetes (`http://mascotas-service` y `http://facturacion-service`).

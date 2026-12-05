# Registro de Créditos y Estimación de Costos AWS — VetCare Sur (`S13 · AP10`)

**Cuenta AWS:** `958710458108` (`Free Plan` — créditos activos verificados en Billing: `$120.00 USD`: `$100.00` AWS Free Tier + `$20.00` Explore AWS)  
**Región:** `us-east-2` (Ohio)  
**Etiquetas obligatorias:** `Proyecto=AP10`, `Alumno=fernandez-hugo`

---

## 1. Registro de Sesiones en AWS

| Sesión | Fecha | Actividad realizada | Horas encendido | Créditos inicio (USD) | Créditos fin (USD) | Consumo estimado (USD) |
|---|---|---|---:|---:|---:|---:|
| AP7 (previa) | 2026-12-03 | Despliegue y validación completa AP7 + `terraform destroy` (`0` huérfanos) | ~2.5 h | `$100.00` | `$120.00`* | `~$1.10` (pendiente corte 24 h) |
| AP10 — Sesión 1 | 2026-12-04 (19:54–21:51) | Despliegue Terraform (92 recursos: VPC, EKS, RDS, S3/CF, Secrets, SNS), pruebas E2E, HPA (`k6`), CI/CD OIDC, alarma SNS, video y `terraform destroy` (`92 destroyed`, `0` huérfanos) | ~1.95 h | `$120.00` | `$120.00`* | `~$0.80` |

> *Nota de Billing AWS:* El 2026-12-04 la cuenta recibió `$20.00` adicionales por la actividad *Explore AWS: Launch an instance using EC2* (total `$120.00` disponibles); AWS Billing actualiza los importes utilizados con un desfase aproximado de 24 horas. Todos los microservicios se desarrollaron y probaron primero en local con `docker compose` (`$0 USD`) antes de levantar AWS. Al finalizar la grabación del video se ejecuta `scripts/destroy-all.ps1` para dejar `$0/h` de consumo.

---

## 2. Estimación Mensual 24/7 (AWS Pricing Calculator · `us-east-2` · 730 h/mes)

| Servicio AWS | Configuración desplegada en AP10 | Costo mensual estimado (USD) |
|---|---|---:|
| Amazon EKS Control Plane | 1 clúster estándar (`$0.10/h × 730 h`) | `$73.00` |
| Amazon EC2 Worker Nodes | 2 × `c7i-flex.large` On-Demand (~`$0.085/h × 2 × 730 h`) | `$124.10` |
| Amazon RDS PostgreSQL | 1 × `db.t4g.micro` Single-AZ (`$0.016/h × 730 h`) + 20 GB `gp3` (`$2.30`) | `$13.98` |
| Single NAT Gateway | 1 NAT GW (`$0.045/h × 730 h`) + ~5 GB procesados | `$33.08` |
| Application Load Balancer (ALB) | 1 ALB (`$0.0225/h × 730 h`) + ~1 LCU | `$22.27` |
| Amazon S3 + CloudFront (OAC) | Bucket estático + estado Terraform (<1 GB) + capa gratuita CloudFront | `$0.50` |
| AWS Secrets Manager | 1 secreto (`vetcare/db-credentials`, `$0.40/mes`) | `$0.40` |
| Amazon ECR (3 repos) + CloudWatch Alarms + SNS | <2 GB imágenes + 2 alarmas estándar (`$0.10 c/u`) + correos SNS | `$1.20` |
| **Total estimado 24/7 (sin descuentos Free Tier)** | **~$8.95/día (~$1.10–$1.50 por sesión de 3–4 h)** | **`$268.53 / mes`** |

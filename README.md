# VetCare Sur — Arquitectura Cloud en AWS (`S13 · AP10`)

Plataforma de clínica veterinaria basada en **3 microservicios Docker no root** en **Amazon EKS**, base de datos **Amazon RDS PostgreSQL privada**, frontend estático en **S3 privado + CloudFront (OAC)** bajo un solo dominio HTTPS, secretos gestionados en **AWS Secrets Manager (External Secrets Operator + IRSA)**, escalado automático **HPA**, **alarmas CloudWatch → SNS** y despliegue continuo **GitHub Actions + OIDC**.

- **Estudiante:** Hugo Adrián Fernández Audante (`hugo.fernandez@vallegrande.edu.pe`)
- **Curso:** OAS – Orquestadores y Automatización de Software (`S13 · AP10`)
- **Negocio único:** `VetCare Sur` (Clínica Veterinaria)
- **Región AWS:** `us-east-2` (Ohio — definida por política SCP de cuenta Free Plan) · **Clúster EKS:** `vetcare-eks-fernandez` (Kubernetes `1.35`)
- **Etiquetas:** `Proyecto=AP10`, `Alumno=fernandez-hugo`
- **Video de sustentación (6–8 min, en vivo en AWS):** [Ver video en Google Drive](https://drive.google.com/file/d/1GFW5dnL9wyWhXOFdQmvKAn4wsgDrjjbY/view?usp=sharing)
- **Informe final PDF (≤ 15 páginas):** [`docs/informe.pdf`](docs/informe.pdf) · **Diagrama:** [`docs/arquitectura.png`](docs/arquitectura.png) / [`docs/arquitectura.drawio`](docs/arquitectura.drawio)

---

## Resumen de resultados verificados en vivo

| Verificación | Resultado comprobado |
|---|---|
| **Local (`docker compose`)** | 5 contenedores saludables (`postgres:16`, 3 microservicios no-root `uid=1001`, `nginx-unprivileged`), `CU-01` a `CU-04` OK (`$0 USD`) |
| **IaC Terraform (Backend S3 + `use_lockfile = true`)** | 92 recursos desplegados en `us-east-2` (`VPC`, `EKS 1.35`, `RDS PostgreSQL 16.13` privado, `S3 + CloudFront OAC`, `Secrets Manager`, `ECR`, `SNS`, `CloudWatch`, `Budget $10`, `OIDC`) |
| **Seguridad de datos y red** | RDS `PubliclyAccessible: False` + `StorageEncrypted: True`, 3 esquemas aislados, S3 directo `HTTP 403 AccessDenied`, `ExternalSecret: SecretSynced` vía IRSA |
| **CI/CD GitHub Actions (OIDC)** | Sin llaves estáticas; `AmazonEKSEditPolicy` limitado a `vetcare-prod`; cambio visible `commit 3d3bb0a` (`v1.1-3d3bb0a` + campo `sede`) desplegado en 46 s |
| **Escalado HPA (`k6`, 3m 30s, 60 VUs)** | **24,219 peticiones**, **0.00% errores**, **p95 = 193.87 ms**, escalado completo **`2 → 4 → 6 → 4 → 2` pods** |
| **Observabilidad (CloudWatch → SNS)** | 3 alarmas activas; `vetcare-eks-fernandez-alb-5xx-errors` provocada (`8 >= 3` HTTP 500) → transición real `OK → ALARM` y correo SNS recibido |
| **Limpieza (`terraform destroy`)** | Destrucción completa verificada con **`0` recursos huérfanos** (`0` EKS, `0` ALB, `0` NAT GW, `0` RDS/snapshots, `0` EBS, `0` CloudFront) |

---

## Estructura del repositorio

```text
oas-final-fernandez/
├── services/
│   ├── mascotas-service/       # API Mascotas (esquema mascotas_schema) + Dockerfile multi-stage no root
│   ├── citas-service/          # API Citas + HPA + llamadas a mascotas y facturación + Dockerfile
│   └── facturacion-service/    # API Boletas/Pagos (esquema facturacion_schema) + Dockerfile
├── frontend/                   # SPA estática desplegada en S3 privado + CloudFront OAC
├── docker-compose.yml          # Ejecución y validación 100% local ($0 USD)
├── infra/                      # 100% Terraform con estado remoto en S3 (use_lockfile = true)
│   └── bootstrap/              # Bucket S3 versionado y cifrado para estado remoto
├── k8s/                        # Manifiestos Kubernetes (ExternalSecret, Deployments, Ingress ALB, HPA)
├── .github/workflows/          # Pipeline CI/CD OIDC hacia ECR + EKS (sin llaves fijas)
├── load-test/                  # Prueba de carga k6 para HPA (citas-service)
├── scripts/                    # Scripts PowerShell reproducibles (deploy-all.ps1 / destroy-all.ps1)
└── docs/
    ├── caso.md                 # Problema, usuarios, 5 casos de uso y tabla de microservicios
    ├── costos.md               # Registro de créditos y estimación mensual 24/7
    ├── arquitectura.drawio     # Archivo editable draw.io con iconos oficiales AWS
    ├── arquitectura.png        # Diagrama de arquitectura exportado
    ├── adr/                    # 3 Registros de Decisión de Arquitectura (ADR)
    └── informe.pdf             # Informe final (<= 15 páginas)
```

---

## 1. Desarrollo y prueba local sin costo (`Docker Compose`)

```powershell
docker compose up --build -d
docker compose ps
# Abrir http://localhost:8090 y probar CU-01 a CU-04
docker compose down -v
```

---

## 2. Despliegue completo en AWS (100 % Terraform + EKS)

> **Seguridad:** Nunca subas `.tfstate`, `terraform.tfvars` ni contraseñas al repositorio. Las credenciales de RDS se generan con `random_password`, se guardan en **AWS Secrets Manager** y se sincronizan a EKS con **External Secrets Operator + IRSA**.

```powershell
# Despliegue automatizado completo (Bootstrap S3 backend -> Terraform -> ECR -> Helm -> K8s -> CloudFront -> Alarmas SNS)
.\scripts\deploy-all.ps1 -AlertEmail "tu-correo@ejemplo.com"
```

---

## 3. Destrucción total y verificación de consola vacía (Obligatorio)

```powershell
.\scripts\destroy-all.ps1
```

Elimina primero el `Ingress` (ALB) y el namespace `vetcare-prod`, desinstala Helm, ejecuta `terraform destroy -auto-approve` y verifica `0` EKS, `0` ALB, `0` NAT Gateways, `0` instancias/snapshots RDS, `0` volúmenes EBS y `0` distribuciones CloudFront activas.

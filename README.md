# VetCare Sur — Arquitectura Cloud en AWS (`S13 · AP10`)

Plataforma de clínica veterinaria basada en **3 microservicios Docker no root** en **Amazon EKS**, base de datos **Amazon RDS PostgreSQL privada**, frontend estático en **S3 privado + CloudFront (OAC)** bajo un solo dominio HTTPS, secretos gestionados en **AWS Secrets Manager (External Secrets Operator + IRSA)**, escalado automático **HPA**, **alarmas CloudWatch → SNS** y despliegue continuo **GitHub Actions + OIDC**.

- **Estudiante:** Hugo Adrián Fernández Audante
- **Curso:** OAS – Orquestadores y Automatización de Software (`S13 · AP10`)
- **Negocio único:** `VetCare Sur` (Clínica Veterinaria)
- **Región AWS:** `us-east-2` · **Clúster EKS:** `vetcare-eks-fernandez`
- **Etiquetas:** `Proyecto=AP10`, `Alumno=fernandez-hugo`
- **Video de sustentación (6–8 min):** `[Agregar enlace al video en YouTube no listado / Google Drive]`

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

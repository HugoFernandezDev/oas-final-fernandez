# ADR-002: Base de Datos Relacional en Amazon RDS PostgreSQL con Esquemas Aislados

- **Estado:** Aceptado
- **Fecha:** 2026-12-04
- **Autor:** Hugo Adrián Fernández Audante

## Contexto
Los tres microservicios de VetCare Sur manipulan datos estructurados y transaccionales (mascotas, citas médicas y boletas con montos y estados de pago). La arquitectura requiere persistencia administrada en Amazon RDS en subredes privadas, respetando el principio de propiedad de datos por microservicio sin exceder el presupuesto de créditos del plan gratuito.

## Opciones evaluadas
1. **Tres instancias RDS separadas** (una por microservicio): aislamiento físico total, pero triplica el costo mensual (~$42 USD/mes) y el tiempo de aprovisionamiento.
2. **PostgreSQL dentro de EKS como StatefulSet:** ahorra costo de RDS, pero incumple el requisito de base de datos gestionada en Amazon RDS y añade carga operativa de respaldos y parches.
3. **Una instancia Amazon RDS PostgreSQL 16 (`db.t4g.micro`, Single-AZ, privada) con esquemas lógicos independientes por microservicio** (`mascotas_schema`, `citas_schema`, `facturacion_schema`).

## Decisión
Se eligió la **Opción 3**: una sola instancia **Amazon RDS PostgreSQL 16 (`db.t4g.micro`, 20 GB `gp3` cifrado, `Publicly accessible: No`)** desplegada en las subredes privadas de la VPC, con Security Group permitiendo puerto `5432` exclusivamente desde los nodos de EKS. Cada microservicio inicializa y accede únicamente a su propio esquema (`mascotas_schema`, `citas_schema`, `facturacion_schema`) y obtiene sus credenciales desde **AWS Secrets Manager** mediante **External Secrets Operator (IRSA)**.

## Consecuencias
- **Positivas:** cero exposición a Internet, respaldos y parches gestionados por AWS, separación lógica estricta de tablas por servicio (sin consultas cross-schema) y rotación centralizada de contraseñas en Secrets Manager.
- **Negativas:** Single-AZ no ofrece failover automático multi-zona y los tres esquemas comparten CPU/IOPS de la instancia `db.t4g.micro` (monitoreado con alarma CloudWatch de CPU > 70 %).

## Impacto en costo
`db.t4g.micro` + 20 GB `gp3` Single-AZ cuesta aproximadamente `$13.98/mes` 24/7 (`~$0.02/h`), frente a `$42/mes` con tres instancias o `$28/mes` en Multi-AZ, protegiendo los créditos de la cuenta gratuita.

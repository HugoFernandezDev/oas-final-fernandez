# ADR-003: Exposición Unificada con S3 + CloudFront (OAC) y CI/CD con OIDC

- **Estado:** Aceptado
- **Fecha:** 2026-12-04
- **Autor:** Hugo Adrián Fernández Audante

## Contexto
VetCare Sur requiere servir su frontend estático de forma segura y económica, enrutar todas las llamadas `/api/*` hacia los microservicios en EKS bajo un mismo dominio sin problemas de CORS, y automatizar entregas continuas desde GitHub sin almacenar llaves estáticas de AWS.

## Opciones evaluadas
1. **Servir el frontend como pod Nginx dentro de EKS detrás del ALB:** consume pods y CPU en el clúster para archivos estáticos y obliga a re-construir imágenes Docker para cambios de interfaz.
2. **S3 con sitio web público + llamadas CORS al ALB:** expone el bucket públicamente (mala práctica de seguridad) y genera problemas de mixed-content/CORS entre HTTPS y HTTP.
3. **Bucket S3 privado con CloudFront (Origin Access Control – OAC) + comportamiento `/api/*` apuntando al ALB + CI/CD con GitHub Actions OIDC.**

## Decisión
Se eligió la **Opción 3**:
- **Frontend:** alojado en un bucket S3 100 % privado (`block_public_acls/policy = true`) accesible únicamente por **CloudFront mediante OAC**. CloudFront expone un único dominio HTTPS (`*.cloudfront.net`) que sirve `/` desde S3 y reenvía `/api/*` (sin caché, `CachingDisabled`, `AllViewerExceptHostHeader`) hacia el **ALB Ingress** de EKS.
- **CI/CD:** GitHub Actions utiliza **OIDC (`id-token: write`)** para asumir un rol IAM de mínimo privilegio (`vetcare-eks-fernandez-github-actions`) restringido a `repo:HugoFernandezDev/oas-final-fernandez` en `main` y con `AmazonEKSEditPolicy` acotado al namespace `vetcare-prod`.

## Consecuencias
- **Positivas:** un solo dominio HTTPS sin CORS, menor carga en EKS, entrega global en edge con CloudFront y eliminación total de credenciales estáticas en GitHub Secrets.
- **Negativas:** requiere una segunda pasada rápida de `terraform apply` (o variable `alb_dns_name`) una vez que el AWS Load Balancer Controller aprovisiona el DNS del ALB para conectar el origen `/api/*` en CloudFront.

## Impacto en costo
S3 + CloudFront entran prácticamente completos en la capa gratuita (`<$0.50/mes` para tráfico académico) y OIDC en IAM/GitHub Actions tiene costo `$0.00`.

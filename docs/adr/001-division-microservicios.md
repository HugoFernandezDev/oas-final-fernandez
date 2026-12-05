# ADR-001: División de Microservicios y Fronteras de Dominio en VetCare Sur

- **Estado:** Aceptado
- **Fecha:** 2026-12-04
- **Autor:** Hugo Adrián Fernández Audante

## Contexto
VetCare Sur necesita reemplazar procesos manuales (hojas de cálculo y WhatsApp) por una arquitectura cloud en Amazon EKS capaz de escalar el agendamiento de citas durante campañas de vacunación sin afectar el registro de mascotas ni la facturación. Además, la arquitectura exige responsabilidades claras y comunicación real entre servicios.

## Opciones evaluadas
1. **Monolito único en Node.js:** despliegue simple inicialmente, pero acopla los picos de consultas de agenda con el resto del sistema y no cumple el objetivo de arquitectura de microservicios.
2. **Cinco microservicios granulares** (`usuarios`, `mascotas`, `veterinarios`, `citas`, `pagos`): mayor sobrecarga operativa, más pods y mayor consumo de RAM/CPU en nodos de capa gratuita.
3. **Tres microservicios por subdominio de negocio** (`mascotas-service`, `citas-service`, `facturacion-service`): alinea cada servicio a un contexto acotado (Bounded Context) claro, con escalado independiente para `citas-service`.

## Decisión
Se eligió la **Opción 3** dividiendo la plataforma en tres microservicios independientes con sus propios `Dockerfile` multi-stage no root, `Deployment`, `Service` y repositorios ECR:
- `mascotas-service`: dueño del registro de pacientes y propietarios.
- `citas-service`: dueño de la agenda médica; es el único servicio con `HorizontalPodAutoscaler` (2 a 6 pods) por concentrar los picos de tráfico.
- `facturacion-service`: dueño de boletas y estados de pago simulados.

Al agendar una cita (`POST /api/citas`), `citas-service` consulta a `mascotas-service` y solicita la emisión de boleta a `facturacion-service` a través de DNS interno de Kubernetes (`http://mascotas-service` y `http://facturacion-service`).

## Consecuencias
- **Positivas:** cada microservicio puede construirse, versionarse y desplegarse de forma independiente (ej. pipeline CI/CD sobre `citas-service`), y los picos de tráfico escalan solo las réplicas necesarias.
- **Negativas:** introduce latencia de red interna en `CU-02` y requiere manejo de timeouts/reintentos si `facturacion-service` no responde temporalmente.

## Impacto en costo
Mantener 3 servicios (2 réplicas base cada uno = 6 pods de aplicación + complementos del clúster) requiere suficiente capacidad de ENIs y RAM en los nodos worker; por ello se seleccionaron 2 nodos `c7i-flex.large` (elegibles en capa gratuita, 4 GiB RAM y 29 pods/nodo frente a los 11 pods/nodo de `t3.small`).

variable "aws_region" {
  description = "Región AWS para VetCare Sur"
  type        = string
  default     = "us-east-2"
}

variable "cluster_name" {
  description = "Nombre del clúster Amazon EKS"
  type        = string
  default     = "vetcare-eks-fernandez"
}

variable "cluster_version" {
  description = "Versión de Kubernetes en soporte estándar vigente"
  type        = string
  default     = "1.35"
}

variable "student_tag" {
  description = "Etiqueta obligatoria Alumno=<apellido-nombre>"
  type        = string
  default     = "fernandez-hugo"
}

variable "vpc_cidr" {
  description = "Bloque CIDR de la VPC"
  type        = string
  default     = "10.10.0.0/16"
}

variable "availability_zones" {
  description = "Dos zonas de disponibilidad"
  type        = list(string)
  default     = ["us-east-2a", "us-east-2b"]
}

variable "node_instance_type" {
  description = "Tipo de instancia elegible en capa gratuita (t3.small o c7i-flex.large)"
  type        = string
  default     = "c7i-flex.large"

  validation {
    condition     = contains(["t3.small", "c7i-flex.large"], var.node_instance_type)
    error_message = "Solo se permiten nodos t3.small o c7i-flex.large (elegibles en capa gratuita)."
  }
}

variable "node_desired_size" {
  type    = number
  default = 2
}

variable "node_min_size" {
  type    = number
  default = 1
}

variable "node_max_size" {
  type    = number
  default = 3
}

variable "db_instance_class" {
  description = "Clase de instancia RDS elegible en capa gratuita"
  type        = string
  default     = "db.t4g.micro"

  validation {
    condition     = contains(["db.t4g.micro", "db.t3.micro"], var.db_instance_class)
    error_message = "Por regla de costos AP10, RDS debe ser db.t4g.micro o db.t3.micro."
  }
}

variable "db_name" {
  type    = string
  default = "vetcare_db"
}

variable "db_username" {
  type    = string
  default = "vetcare_admin"
}

variable "github_repository" {
  description = "Repositorio GitHub autorizado vía OIDC"
  type        = string
  default     = "HugoFernandezDev/oas-final-fernandez"
}

variable "create_github_oidc_provider" {
  type    = bool
  default = true
}

variable "alb_dns_name" {
  description = "DNS público del ALB creado por el Ingress (se pasa en el segundo apply para conectar /api/* en CloudFront)"
  type        = string
  default     = ""
}

variable "alb_arn_suffix" {
  description = "ARN suffix del ALB (ej. app/k8s-vetcare-.../xxxx) para la alarma CloudWatch de errores 5XX"
  type        = string
  default     = ""
}

variable "alert_email" {
  description = "Correo electrónico para suscripción SNS (alarmas CloudWatch y AWS Budget)"
  type        = string
  default     = ""
}

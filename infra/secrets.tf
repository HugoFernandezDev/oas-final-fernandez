resource "random_password" "db_password" {
  length  = 24
  special = false
}

# Credenciales de BD almacenadas exclusivamente en AWS Secrets Manager (nada en Git ni en código)
resource "aws_secretsmanager_secret" "db_credentials" {
  name                    = "${var.cluster_name}/db-credentials"
  description             = "Credenciales privadas de Amazon RDS PostgreSQL para VetCare Sur"
  recovery_window_in_days = 0
}

resource "aws_secretsmanager_secret_version" "db_credentials" {
  secret_id = aws_secretsmanager_secret.db_credentials.id
  secret_string = jsonencode({
    DB_HOST     = aws_db_instance.postgres.address
    DB_PORT     = tostring(aws_db_instance.postgres.port)
    DB_NAME     = var.db_name
    DB_USER     = var.db_username
    DB_PASSWORD = random_password.db_password.result
  })
}

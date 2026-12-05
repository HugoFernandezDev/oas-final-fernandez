terraform {
  required_version = ">= 1.10.0"

  backend "s3" {
    bucket       = "vetcare-tfstate-958710458108-us-east-2"
    key          = "vetcare-sur/terraform.tfstate"
    region       = "us-east-2"
    encrypt      = true
    use_lockfile = true
  }

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.80"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Proyecto  = "AP10"
      Alumno    = var.student_tag
      ManagedBy = "Terraform"
      Caso      = "VetCare-Sur"
    }
  }
}

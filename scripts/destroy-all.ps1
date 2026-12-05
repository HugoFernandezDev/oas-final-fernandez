param(
  [string]$AwsRegion = "us-east-2"
)
$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $PSScriptRoot
$env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")

Write-Host "1. Eliminando Ingress (libera el ALB antes de terraform destroy)..." -ForegroundColor Yellow
kubectl delete ingress vetcare-ingress -n vetcare-prod --ignore-not-found
Start-Sleep -Seconds 25

Write-Host "2. Eliminando namespace vetcare-prod y releases Helm..." -ForegroundColor Yellow
kubectl delete namespace vetcare-prod --ignore-not-found --wait=true --timeout=180s
helm uninstall external-secrets -n external-secrets
helm uninstall aws-load-balancer-controller -n kube-system
helm uninstall metrics-server -n kube-system

Write-Host "3. Ejecutando terraform destroy del stack principal (EKS, RDS, CloudFront, S3, VPC, Secrets, SNS)..." -ForegroundColor Red
Push-Location "$root\infra"
terraform destroy -auto-approve -no-color "-var=aws_region=$AwsRegion"
Pop-Location

Write-Host "4. Verificando CERO recursos huérfanos en $AwsRegion..." -ForegroundColor Cyan
Write-Host "EKS clusters      : $(aws eks list-clusters --region $AwsRegion --query 'length(clusters)' --output text)"
Write-Host "ALB / NLB         : $(aws elbv2 describe-load-balancers --region $AwsRegion --query 'length(LoadBalancers)' --output text)"
Write-Host "NAT Gateways      : $(aws ec2 describe-nat-gateways --region $AwsRegion --filter 'Name=state,Values=available,pending' --query 'length(NatGateways)' --output text)"
Write-Host "Instancias RDS    : $(aws rds describe-db-instances --region $AwsRegion --query 'length(DBInstances)' --output text)"
Write-Host "Snapshots RDS     : $(aws rds describe-db-snapshots --region $AwsRegion --snapshot-type manual --query 'length(DBSnapshots)' --output text)"
Write-Host "Volúmenes EBS     : $(aws ec2 describe-volumes --region $AwsRegion --filters 'Name=status,Values=available' --query 'length(Volumes)' --output text)"
Write-Host "CloudFront dists  : $(aws cloudfront list-distributions --query 'DistributionList.Quantity' --output text)"
Write-Host "Repositorios ECR  : $(aws ecr describe-repositories --region $AwsRegion --query 'length(repositories)' --output text)"
Write-Host "Limpieza completada." -ForegroundColor Green

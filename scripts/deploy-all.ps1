param(
  [Parameter(Mandatory = $true)]
  [string]$AlertEmail,
  [string]$AwsRegion = "us-east-2",
  [string]$Tag = "v1.0.0"
)
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")

Write-Host "=== 1. Bootstrap S3 Remote State (versionado + cifrado + use_lockfile) ===" -ForegroundColor Cyan
Push-Location "$root\infra\bootstrap"
terraform init -input=false
terraform apply -auto-approve -no-color "-var=aws_region=$AwsRegion"
Pop-Location

Write-Host "=== 2. Terraform Apply Base (VPC, EKS, RDS privado, Secrets Manager, ECR, S3, CloudFront, SNS) ===" -ForegroundColor Cyan
Push-Location "$root\infra"
terraform init -input=false
terraform apply -auto-approve -no-color "-var=aws_region=$AwsRegion" "-var=alert_email=$AlertEmail"
$clusterName = terraform output -raw cluster_name
$vpcId = terraform output -raw vpc_id
$albRoleArn = terraform output -raw alb_controller_role_arn
$esoRoleArn = terraform output -raw external_secrets_role_arn
$feBucket = terraform output -raw frontend_bucket_name
$cfDistId = terraform output -raw cloudfront_distribution_id
$ecrJson = terraform output -json ecr_repository_urls | ConvertFrom-Json
Pop-Location

$ecrMascotas = $ecrJson.'vetcare/mascotas-service'
$ecrCitas = $ecrJson.'vetcare/citas-service'
$ecrFact = $ecrJson.'vetcare/facturacion-service'
$registry = ($ecrCitas -split "/")[0]

Write-Host "=== 3. Construir y subir las 3 imágenes multi-stage no root a ECR ($Tag) ===" -ForegroundColor Cyan
aws ecr get-login-password --region $AwsRegion | docker login --username AWS --password-stdin $registry
docker build -t "${ecrMascotas}:${Tag}" "$root\services\mascotas-service"
docker build -t "${ecrCitas}:${Tag}" "$root\services\citas-service"
docker build -t "${ecrFact}:${Tag}" "$root\services\facturacion-service"
docker push "${ecrMascotas}:${Tag}"
docker push "${ecrCitas}:${Tag}"
docker push "${ecrFact}:${Tag}"

Write-Host "=== 4. Instalar Addons EKS via Helm (metrics-server, ALB Controller, External Secrets Operator) ===" -ForegroundColor Cyan
aws eks update-kubeconfig --region $AwsRegion --name $clusterName
helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/
helm repo add eks https://aws.github.io/eks-charts
helm repo add external-secrets https://charts.external-secrets.io
helm repo update

helm upgrade --install metrics-server metrics-server/metrics-server -n kube-system
helm upgrade --install aws-load-balancer-controller eks/aws-load-balancer-controller -n kube-system `
  --set clusterName=$clusterName --set region=$AwsRegion --set vpcId=$vpcId `
  --set serviceAccount.create=true --set serviceAccount.name=aws-load-balancer-controller `
  --set "serviceAccount.annotations.eks\.amazonaws\.com/role-arn=$albRoleArn"
helm upgrade --install external-secrets external-secrets/external-secrets -n external-secrets --create-namespace

kubectl rollout status deployment/aws-load-balancer-controller -n kube-system --timeout=180s
kubectl rollout status deployment/external-secrets-webhook -n external-secrets --timeout=180s

Write-Host "=== 5. Desplegar namespace vetcare-prod, ExternalSecret, 3 microservicios, Ingress ALB y HPA ===" -ForegroundColor Cyan
$k8s = "$root\k8s"
kubectl apply -f "$k8s\00-namespace.yaml"
(Get-Content "$k8s\01-external-secret.yaml" -Raw).Replace('${ESO_ROLE_ARN}', $esoRoleArn) | kubectl apply -f -
kubectl apply -f "$k8s\02-configmap.yaml"

Write-Host "Esperando sincronización del secreto desde AWS Secrets Manager..."
for ($i=1; $i -le 24; $i++) {
  $st = kubectl get externalsecret vetcare-db-external-secret -n vetcare-prod -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}' 2>$null
  if ($st -eq "True") { Write-Host "ExternalSecret Ready!"; break }
  Start-Sleep -Seconds 5
}

(Get-Content "$k8s\03-mascotas.yaml" -Raw).Replace('${ECR_MASCOTAS_URI}:v1.0.0', "${ecrMascotas}:${Tag}") | kubectl apply -f -
(Get-Content "$k8s\04-facturacion.yaml" -Raw).Replace('${ECR_FACTURACION_URI}:v1.0.0', "${ecrFact}:${Tag}") | kubectl apply -f -
(Get-Content "$k8s\05-citas.yaml" -Raw).Replace('${ECR_CITAS_URI}:v1.0.0', "${ecrCitas}:${Tag}") | kubectl apply -f -
kubectl apply -f "$k8s\06-ingress-alb.yaml"
kubectl apply -f "$k8s\07-hpa-citas.yaml"

kubectl rollout status deployment/mascotas-service -n vetcare-prod --timeout=180s
kubectl rollout status deployment/facturacion-service -n vetcare-prod --timeout=180s
kubectl rollout status deployment/citas-service -n vetcare-prod --timeout=180s

Write-Host "=== 6. Subir Frontend a S3 privado y conectar CloudFront (/api/* -> ALB) + Alarma 5XX ===" -ForegroundColor Cyan
aws s3 cp "$root\frontend\index.html" "s3://$feBucket/index.html" --content-type "text/html; charset=utf-8"

$albDns = ""
for ($i=1; $i -le 30; $i++) {
  $albDns = kubectl get ingress vetcare-ingress -n vetcare-prod -o jsonpath='{.status.loadBalancer.ingress[0].hostname}' 2>$null
  if ($albDns) { break }
  Start-Sleep -Seconds 10
}
$albArn = aws elbv2 describe-load-balancers --region $AwsRegion --query "LoadBalancers[?DNSName=='$albDns'].LoadBalancerArn | [0]" --output text
$albSuffix = ($albArn -split "loadbalancer/")[1]

Push-Location "$root\infra"
terraform apply -auto-approve -no-color "-var=aws_region=$AwsRegion" "-var=alert_email=$AlertEmail" "-var=alb_dns_name=$albDns" "-var=alb_arn_suffix=$albSuffix"
$cfDomain = terraform output -raw cloudfront_domain_name
Pop-Location

aws cloudfront create-invalidation --distribution-id $cfDistId --paths "/*" | Out-Null
Write-Host "=== VETCARE SUR DESPLEGADO EN: https://$cfDomain ===" -ForegroundColor Green

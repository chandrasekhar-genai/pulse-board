# GitHub Actions — Required Secrets

Set these in your GitHub repository under Settings → Secrets and Variables → Actions.

## Azure credentials

| Secret | Description |
|---|---|
| `AZURE_CREDENTIALS` | Service principal JSON: `az ad sp create-for-rbac --role contributor --scopes /subscriptions/<id>` |
| `AZURE_SUBSCRIPTION_ID` | Your Azure subscription ID |
| `AKS_RESOURCE_GROUP` | Resource group containing your AKS clusters |
| `AKS_CLUSTER_NAME_STAGING` | AKS cluster name for staging environment |
| `AKS_CLUSTER_NAME_PROD` | AKS cluster name for production environment |

## Database

| Secret | Description |
|---|---|
| `POSTGRES_PASSWORD_STAGING` | Postgres app password for staging |
| `POSTGRES_PASSWORD_PROD` | Postgres app password for production |

## GitHub Container Registry

No extra secrets needed — the workflow uses `GITHUB_TOKEN` automatically.
Ensure your repository has "Read and write" permissions for packages under
Settings → Actions → General → Workflow permissions.

---

## Create the Azure service principal

```bash
az ad sp create-for-rbac \
  --name "pulseboard-github-actions" \
  --role contributor \
  --scopes /subscriptions/<SUBSCRIPTION_ID>/resourceGroups/<RESOURCE_GROUP> \
  --sdk-auth
```

Paste the entire JSON output as the `AZURE_CREDENTIALS` secret.

---

## One-time cluster setup

```bash
# Apply storage classes
kubectl apply -f k8s/storage/azure-storage-classes.yaml

# Apply namespaces
kubectl apply -f k8s/namespaces/pulseboard-ns.yaml

# (Optional) Install nginx ingress controller
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx \
  --namespace ingress-nginx --create-namespace \
  --set controller.service.annotations."service\.beta\.kubernetes\.io/azure-load-balancer-health-probe-request-path"=/healthz

# (Optional) Install cert-manager for TLS
helm repo add jetstack https://charts.jetstack.io
helm upgrade --install cert-manager jetstack/cert-manager \
  --namespace cert-manager --create-namespace \
  --set installCRDs=true
```

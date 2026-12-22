# Lockout on Kubernetes

Runs the Go backend, PostgreSQL and Redis on a local [kind](https://kind.sigs.k8s.io) cluster.

```bash
kind create cluster --name lockout
docker build -t lockout-backend:local backend
kind load docker-image lockout-backend:local --name lockout
kubectl apply -f deploy/k8s/namespace.yaml
kubectl -n lockout create secret generic lockout-secrets \
  --from-literal=POSTGRES_PASSWORD="$(openssl rand -hex 16)"
kubectl apply -f deploy/k8s/
kubectl -n lockout rollout status deployment/backend
kubectl -n lockout port-forward service/backend 8080:80
curl http://localhost:8080/api/health
```

## Design choices

- **One backend replica.** Match rooms live in process memory. Running more needs that state in Redis first.
- **Readiness and liveness differ.** `/api/ready` fails while PostgreSQL or Redis is unreachable; `/api/health` only says the process is up, so a database outage does not restart the backend in a loop.
- **Graceful shutdown** on SIGTERM, and a non-root, read-only container.

Remove it with `kind delete cluster --name lockout`.

# Booking Service Platform

Full-stack service-booking platform built with NestJS, Prisma ORM, PostgreSQL
16, React, Redux Toolkit, and Tailwind CSS.

## Structure

```txt
root/
├── backend/                  # NestJS REST API
├── frontend/                 # React
└── docs/
    └── 00-overview/
```

## Run

### Full Stack (Docker Compose)

Copy `.env.example` to `.env` and populate distinct `>= 32`-character
`JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` values (for example via
`openssl rand -base64 32`):

```bash
cp .env.example .env
docker compose up -d --build
docker compose ps
```

Seed the 3 test accounts (`CUSTOMER`, `STAFF`, `ADMIN`) after startup (all three
`SEED_*_PASSWORD` variables must be set in `.env` or passed inline):

```bash
SEED_ADMIN_PASSWORD='<admin-pass>' \
SEED_STAFF_PASSWORD='<staff-pass>' \
SEED_CUSTOMER_PASSWORD='<customer-pass>' \
docker compose run --rm seed
```

- Frontend: `http://localhost:8080` (Nginx proxies `/api/` to `backend:3000`)
- Backend health: `http://127.0.0.1:3000/api/v1/health`
- Swagger UI: `http://127.0.0.1:3000/api/docs`

Stop containers:

```bash
docker compose down
```

### Database Only (Local Dev)

Start PostgreSQL 16 only (works without a root `.env`):

```bash
docker compose up -d postgres
```

Run backend (`backend/`):

```bash
cd backend
npm ci --ignore-scripts
npm run prisma:generate
cp .env.example .env
# Populate distinct >= 32-character JWT_ACCESS_SECRET and JWT_REFRESH_SECRET in backend/.env
npx prisma migrate deploy
SEED_ADMIN_PASSWORD='<admin-pass>' \
SEED_STAFF_PASSWORD='<staff-pass>' \
SEED_CUSTOMER_PASSWORD='<customer-pass>' \
npm run prisma:seed
npm run start:dev
```

Run frontend (`frontend/`):

```bash
cd frontend
npm ci --ignore-scripts
npm run dev
```

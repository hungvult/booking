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

Defaults work without a `.env` file. Copy `.env.example` to `.env` if you want
to customize ports or credentials.

```bash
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

Stop containers:

```bash
docker compose down
```

### Database Only (Local Dev)

Start PostgreSQL 16 only:

```bash
docker compose up -d postgres
```

Run backend (`backend/`):

```bash
cd backend
npm ci --ignore-scripts
npm run prisma:generate
printf 'DATABASE_URL=postgresql://booking:booking@127.0.0.1:5432/booking?schema=public\n' > .env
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

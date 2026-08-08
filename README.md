# AI Football Trading Lab

AI 足球交易实验室的 Web 项目基础设施。

## 目录

- `frontend`: Next.js + TypeScript + Tailwind CSS
- `backend`: NestJS + TypeScript
- `database`: Prisma schema 与数据库说明
- `admin`: 后续管理端预留目录
- `docs`: 项目文档

## 本地启动

1. 复制根目录、`frontend` 和 `backend` 中的 `.env.example` 为对应的 `.env`/`.env.local`。
2. 执行 `docker compose up -d` 启动 PostgreSQL 和 Redis。
3. 执行 `npm install` 安装工作区依赖。
4. 执行 `npm run db:generate` 生成 Prisma Client。
5. 分别执行 `npm run dev:frontend` 和 `npm run dev:backend`。


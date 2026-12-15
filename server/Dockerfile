FROM node:22-alpine AS builder
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci
COPY server/tsconfig.json ./
COPY server/src ./src
RUN npm run build

FROM node:22-alpine
WORKDIR /app/server
ENV NODE_ENV=production
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/server/dist ./dist
COPY server/db ./db
COPY index.html logo.png favicon.png /app/public/
COPY assets /app/public/assets
COPY condicoes /app/public/condicoes
COPY conteudos /app/public/conteudos
COPY agendar /app/public/agendar
COPY admin /app/public/admin
COPY teste-whatsapp /app/public/teste-whatsapp
EXPOSE 3001
CMD ["node", "dist/index.js"]

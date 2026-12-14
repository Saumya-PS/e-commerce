# E-Commerce backend (port 5000)
FROM node:20-alpine

WORKDIR /app

# Install dependencies first (Docker caches this step until package files change).
COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

ENV NODE_ENV=production
EXPOSE 5000

CMD ["node", "server.js"]

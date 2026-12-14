# AI Support Service (port 5001)
FROM node:20-alpine

WORKDIR /app

# Install dependencies first (Docker caches this step until package files change).
COPY package*.json ./
RUN npm install --omit=dev

COPY . .

ENV NODE_ENV=production
EXPOSE 5001

CMD ["node", "server.js"]

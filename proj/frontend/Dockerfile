# React frontend: build once, then serve the static files with nginx (port 80 inside, 3000 outside).
FROM node:20-alpine AS build

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY . .

# These addresses are the ones the BROWSER uses, so they must be reachable from your computer.
ARG REACT_APP_API_URL=http://localhost:5000
ARG REACT_APP_SUPPORT_API_URL=http://localhost:5001
ENV REACT_APP_API_URL=$REACT_APP_API_URL
ENV REACT_APP_SUPPORT_API_URL=$REACT_APP_SUPPORT_API_URL

RUN npm run build

FROM nginx:alpine
COPY --from=build /app/build /usr/share/nginx/html
# Makes page refresh work with React Router.
RUN printf 'server { listen 80; location / { root /usr/share/nginx/html; try_files $uri /index.html; } }' > /etc/nginx/conf.d/default.conf
EXPOSE 80

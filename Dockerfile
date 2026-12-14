# Serveur NewsScope (site + /api/gdelt) — utilisable seul ou comme relais GDELT pour Cloudflare Pages.
# Construction : docker build -t newsscope .
# Relais       : docker run -d --restart unless-stopped -p 3000:3000 -e RELAY_TOKEN=... newsscope
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
CMD ["npm", "start"]

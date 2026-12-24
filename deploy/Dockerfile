# Server permainan saja, tanpa browser. Bangun dist/ lebih dulu dengan npm run build.
FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json ./
COPY dist ./dist
COPY assets ./assets
ENV NODE_ENV=production NFC_DATA_DIR=/data NFC_HOST=0.0.0.0
VOLUME /data
EXPOSE 4310
USER node
HEALTHCHECK --interval=20s --timeout=3s CMD node -e "fetch('http://127.0.0.1:4310/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "dist/server/index.js"]

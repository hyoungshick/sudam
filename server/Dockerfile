# Built from the repository root (fly deploy reads fly.toml there). Only the server's own files go in:
# the relay never runs the game, so src/ is not needed.
FROM node:22-alpine
WORKDIR /app
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev
COPY server/app.mjs server/glicko.mjs server/auth.mjs server/db.mjs server/mail.mjs server/pages.mjs server/relay.mjs server/admin.mjs ./
EXPOSE 8080
CMD ["node", "--no-warnings", "app.mjs"]

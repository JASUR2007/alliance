FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
RUN mkdir data && chown node:node data
COPY server.mjs maya.mjs demo-data.mjs postgres.mjs ./
USER node
EXPOSE 3000
CMD ["node", "server.mjs"]

FROM node:22-alpine
WORKDIR /app
RUN mkdir data && chown node:node data
COPY server.mjs .
USER node
EXPOSE 3000
CMD ["node", "server.mjs"]

# O site já vem compilado do Mac; aqui só entram o servidor e o ffmpeg.
FROM public.ecr.aws/docker/library/node:24-alpine
RUN apk add --no-cache ffmpeg tini
WORKDIR /app
ENV NODE_ENV=production PORTA=4300 DADOS=/dados WEB=/app/web/dist NODE_OPTIONS="--max-old-space-size=384 --disable-warning=ExperimentalWarning"
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY servidor ./servidor
COPY web/dist ./web/dist
RUN chmod -R a+rX /app
USER node
EXPOSE 4300
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:4300/healthz || exit 1
ENTRYPOINT ["/sbin/tini","--"]
CMD ["node","servidor/index.js"]

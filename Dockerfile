# Raptor Tribute — dev/build image.
# The image itself is just Node; all project deps live in the
# `node_modules` named volume so the host stays clean.
FROM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e

WORKDIR /workspace

# Dev server defaults; override per-service in docker-compose.yml.
ENV CHOKIDAR_USEPOLLING=1 \
    npm_config_update_notifier=false

EXPOSE 5173

CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
# Raptor Tribute — dev/build image.
# The image itself is just Node; all project deps live in the
# `node_modules` named volume so the host stays clean.
FROM node:26-slim

WORKDIR /workspace

# Dev server defaults; override per-service in docker-compose.yml.
ENV CHOKIDAR_USEPOLLING=1 \
    npm_config_update_notifier=false

EXPOSE 5173

CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
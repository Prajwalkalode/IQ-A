FROM public.ecr.aws/lambda/nodejs:26

WORKDIR ${LAMBDA_TASK_ROOT}

RUN dnf --releasever=latest upgrade --refresh -y && dnf clean all

COPY package.json package-lock.json ./
RUN npm ci --omit=dev \
    && npm cache clean --force \
    && rm -rf "$(npm root -g)/npm" /root/.npm

COPY src ./src
COPY local-server.js ./local-server.js

CMD ["src/handler.handler"]

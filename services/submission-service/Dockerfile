FROM public.ecr.aws/lambda/nodejs:26

WORKDIR ${LAMBDA_TASK_ROOT}

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY local-server.js ./local-server.js

CMD ["src/handler.handler"]

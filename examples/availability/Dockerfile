FROM node:26-alpine
WORKDIR /app
COPY src/availability.ts ./src/
COPY examples/availability/server.ts ./examples/availability/
ENV LISTEN_HOST=0.0.0.0
USER 1000:1000
EXPOSE 8080
CMD ["node", "examples/availability/server.ts"]

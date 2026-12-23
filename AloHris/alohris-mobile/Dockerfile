# Expo runs Metro here. Android itself runs on a host emulator or a device.
FROM node:22-bookworm-slim AS source
ARG APP_SOURCE=alohris-mobile
WORKDIR /workspace/alohris-mobile
COPY packages/shared-types/ /workspace/packages/shared-types/
COPY ${APP_SOURCE}/package.json ${APP_SOURCE}/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY --chown=node:node ${APP_SOURCE}/ ./

FROM source AS metro
ENV EXPO_NO_TELEMETRY=1
RUN chown node:node .
USER node
EXPOSE 8081
CMD ["./node_modules/.bin/expo", "start", "--dev-client", "--lan", "--port", "8081"]

# Optional Linux x86-64 Android SDK, only used by the one-shot debug build.
FROM reactnativecommunity/react-native-android@sha256:dede86a030441cf3ba7ca7a1642257efed7f68cfd8f9ff6078a75e95a5c11d15 AS android
ENV EXPO_NO_TELEMETRY=1 CI=1 GRADLE_USER_HOME=/root/.gradle
WORKDIR /workspace/alohris-mobile
COPY --from=source /workspace/ /workspace/
COPY infra/docker/build-android.sh /usr/local/bin/build-android.sh
ENTRYPOINT ["sh", "/usr/local/bin/build-android.sh"]

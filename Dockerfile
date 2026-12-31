# Build directly from fbjs-full/:
#   docker build -t fbjs-full .

# Stage 1: Extract Maven 3.9 distribution (avoids old OL8 maven RPM / extra JDK)
FROM maven:3.9 AS maven-dist

# Stage 2: Build frontend + pre-compress (gz/br) + encode images (WebP/AVIF)
# Uses Debian (same family as runtime) where webp & libavif-bin are natively packaged
# instead of OL8 where libheif is absent from standard/EPEL repos.
FROM node:22-trixie-slim AS frontend-builder

RUN apt-get update \
    && apt-get install -y --no-install-recommends webp libavif-bin \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --prefer-offline

COPY frontend/index.html frontend/tsconfig.json frontend/vite.config.ts frontend/vitest.config.ts frontend/eslint.config.js ./
COPY frontend/scripts ./scripts
COPY frontend/public ./public
COPY frontend/src ./src

RUN FBJS_REQUIRE_IMAGE_ENCODERS=true npm run build

# Stage 3: GraalVM 25 native image build (reuses optimized frontend/dist from Stage 2)
FROM ghcr.io/graalvm/native-image-community:25i6-25.0.5.1-ol8-20261124 AS native-builder

COPY --from=maven-dist /usr/share/maven /usr/share/maven
ENV MAVEN_HOME=/usr/share/maven
ENV PATH="${MAVEN_HOME}/bin:${PATH}"

WORKDIR /workspace

# Cache Maven dependencies
COPY pom.xml ./
RUN mvn -B -q dependency:go-offline

# Copy optimized frontend bundle and backend sources, then build native binary
COPY --from=frontend-builder /frontend/dist ./frontend/dist
COPY src ./src

RUN mvn -B package -Dpackaging=native-image -DskipTests -Dskip.frontend=true

# Stage 4: Minimal Debian runtime (native glibc ABI compatible with OL8 builder)
FROM debian:trixie-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl zlib1g \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system fbjs \
    && useradd --system --gid fbjs fbjs

WORKDIR /opt/fbjs
COPY --from=native-builder /workspace/target/fbjs-full /opt/fbjs/fbjs-full
RUN chown fbjs:fbjs /opt/fbjs/fbjs-full

USER fbjs

ENV FBJS_PORT=8080 \
    FBJS_LOG_LEVEL=INFO \
    FBJS_EMBEDDED_STATIC_ENABLED=true

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD curl -fsS http://localhost:${FBJS_PORT}/health || exit 1

ENTRYPOINT ["/opt/fbjs/fbjs-full"]

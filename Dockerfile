# Build directly from fbjs-full/:
#   docker build -t fbjs-full .

# Stage 1: Extract Maven 3.9 distribution (avoids old OL8 maven RPM / extra JDK)
FROM maven:3.9 AS maven-dist

# Stage 2: Unified Maven build (Node/Vite frontend + static copy + GraalVM 25 native image)
FROM ghcr.io/graalvm/native-image-community:25i6-25.0.5.1-ol8-20261124 AS native-builder

COPY --from=maven-dist /usr/share/maven /usr/share/maven
ENV MAVEN_HOME=/usr/share/maven
ENV PATH="${MAVEN_HOME}/bin:${PATH}"

WORKDIR /workspace

# Cache Maven dependencies, Node.js toolchain and npm packages
COPY pom.xml ./
COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN mvn -B -q dependency:go-offline \
    && mvn -B frontend:install-node-and-npm@install-node-and-npm frontend:npm@npm-ci

# Copy frontend & backend sources and run unified native build
COPY frontend/index.html frontend/tsconfig.json frontend/vite.config.ts frontend/vitest.config.ts frontend/eslint.config.js ./frontend/
COPY frontend/public ./frontend/public
COPY frontend/src ./frontend/src
COPY src ./src

RUN mvn -B package -Dpackaging=native-image -DskipTests -Dskip.npm.ci=true

# Stage 3: Minimal Debian runtime (native glibc ABI compatible with OL8 builder)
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
